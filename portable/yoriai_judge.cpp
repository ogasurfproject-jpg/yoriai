// yoriai-wasm-judge: one judge call, from the recorded request bytes to the reply's text.
//
// The same C++ is built for WebAssembly and natively. In WebAssembly every arithmetic step has one result, so the text
// does not depend on the CPU, the operating system or the engine. The program also hashes the bits of every logit it
// chose a token from: two runs with the same hash agree on far more than the text.
//
// Native use, for comparison:
//   yoriai-judge MODEL.gguf REQUESTS.jsonl [threads]     one request a line, one result a line
// In WebAssembly a caller uses yj_load, yj_ask and yj_free (portable/judge.mjs in Node.js, the replay page in a browser).
#include "chat.h"
#include "common.h"
#include "ggml-cpu.h"
#include "llama.h"
#include "sampling.h"

#include <nlohmann/json.hpp>

#include <cstdio>
#include <cstring>
#include <fstream>
#include <string>
#include <vector>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define YJ_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
// What the page shows while it waits. Nothing comes back from these calls.
EM_JS(void, yj_on_piece, (const char * s), { if (Module["onPiece"]) Module["onPiece"](UTF8ToString(s)); });
EM_JS(void, yj_on_step, (int n), { if (Module["onStep"]) Module["onStep"](n); });
#else
#define YJ_EXPORT extern "C"
static void yj_on_piece(const char *) {}
static void yj_on_step(int) {}
#endif

using json = nlohmann::ordered_json;

// ---- SHA-256 (FIPS 180-4), so that the hash of the logits needs no library
struct sha256 {
    uint32_t h[8] = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
    uint8_t  buf[64];
    uint64_t n = 0;
    static uint32_t rr(uint32_t x, int k) { return x >> k | x << (32 - k); }
    void block(const uint8_t * p) {
        static const uint32_t K[64] = {
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
            0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
            0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
            0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
            0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
            0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2};
        uint32_t w[64], s[8];
        for (int i = 0; i < 16; i++) w[i] = uint32_t(p[4 * i]) << 24 | uint32_t(p[4 * i + 1]) << 16 | uint32_t(p[4 * i + 2]) << 8 | p[4 * i + 3];
        for (int i = 16; i < 64; i++) w[i] = w[i - 16] + (rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ w[i - 15] >> 3) + w[i - 7] + (rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ w[i - 2] >> 10);
        memcpy(s, h, 32);
        for (int i = 0; i < 64; i++) {
            const uint32_t a = s[7] + (rr(s[4], 6) ^ rr(s[4], 11) ^ rr(s[4], 25)) + ((s[4] & s[5]) ^ (~s[4] & s[6])) + K[i] + w[i];
            const uint32_t b = (rr(s[0], 2) ^ rr(s[0], 13) ^ rr(s[0], 22)) + ((s[0] & s[1]) ^ (s[0] & s[2]) ^ (s[1] & s[2]));
            memmove(s + 1, s, 28);
            s[4] += a;
            s[0] = a + b;
        }
        for (int i = 0; i < 8; i++) h[i] += s[i];
    }
    void add(const void * d, size_t len) {
        const uint8_t * p = (const uint8_t *) d;
        while (len) {
            const size_t at = n % 64, k = std::min(len, 64 - at);
            memcpy(buf + at, p, k);
            n += k; p += k; len -= k;
            if (n % 64 == 0) block(buf);
        }
    }
    std::string hex() {
        const uint64_t bits = n * 8;
        const uint8_t one = 0x80, zero = 0;
        add(&one, 1);
        while (n % 64 != 56) add(&zero, 1);
        uint8_t l[8];
        for (int i = 0; i < 8; i++) l[i] = uint8_t(bits >> (56 - 8 * i));
        add(l, 8);
        char out[65];
        for (int i = 0; i < 8; i++) snprintf(out + 8 * i, 9, "%08x", h[i]);
        return out;
    }
};

static llama_model *             g_model = nullptr;
static llama_context *           g_ctx   = nullptr;
static common_chat_templates_ptr g_tmpl;
static std::string               g_out;
static ggml_threadpool_t         g_pool = nullptr;
static int                       g_steps = 0;

YJ_EXPORT int yj_load(const char * path, int threads, int n_ctx) {
    llama_log_set([](enum ggml_log_level lv, const char * t, void *) { if (lv == GGML_LOG_LEVEL_ERROR) fputs(t, stderr); }, nullptr);
    llama_backend_init();
    auto mp = llama_model_default_params();
    mp.n_gpu_layers = 0;
    mp.load_mode    = LLAMA_LOAD_MODE_NONE;
    g_model = llama_model_load_from_file(path, mp);
    if (!g_model) return 1;
    // the image's settings: -c 4096 -b 2048 -ub 512 -np 1 -fa off
    auto cp = llama_context_default_params();
    cp.n_ctx           = n_ctx;
    cp.n_batch         = 2048;
    cp.n_ubatch        = 512;
    cp.n_seq_max       = 1;
    cp.n_threads       = threads;
    cp.n_threads_batch = threads;
    cp.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_DISABLED;
    cp.no_perf         = true;
    g_ctx = llama_init_from_model(g_model, cp);
    if (!g_ctx) return 2;
    if (threads > 1) {  // one pool for every call, so that no thread is made in the middle of an answer
        auto tp = ggml_threadpool_params_default(threads);
        g_pool  = ggml_threadpool_new(&tp);
        if (!g_pool) return 3;
        llama_attach_threadpool(g_ctx, g_pool, g_pool);
    }
    // called at every step of the graph: only a counter for the page
    llama_set_abort_callback(g_ctx, [](void *) { if (++g_steps % 32 == 0) yj_on_step(g_steps); return false; }, nullptr);
    g_tmpl = common_chat_templates_init(g_model, "");
    return 0;
}

static void put(llama_batch & b, llama_token t, int pos, bool logits) {
    const int i = b.n_tokens++;
    b.token[i] = t;
    b.pos[i] = pos;
    b.n_seq_id[i] = 1;
    b.seq_id[i][0] = 0;
    b.logits[i] = logits;
}

static json ask(const std::string & request) {
    const json body  = json::parse(request);
    const auto vocab = llama_model_get_vocab(g_model);

    common_chat_templates_inputs in;
    in.messages              = common_chat_msgs_parse_oaicompat(common_json::parse(body.at("messages").dump()));
    in.grammar               = body.value("grammar", "");
    in.add_generation_prompt = true;
    in.use_jinja             = true;
    in.reasoning_format      = COMMON_REASONING_FORMAT_NONE;
    if (body.contains("chat_template_kwargs")) {
        for (const auto & kv : body.at("chat_template_kwargs").items()) in.chat_template_kwargs[kv.key()] = kv.value().dump();
        in.enable_thinking = body.at("chat_template_kwargs").value("enable_thinking", true);
    }
    const auto chat   = common_chat_templates_apply(g_tmpl.get(), in);
    const auto prompt = chat.prompt.str();
    const auto toks   = common_tokenize(vocab, prompt, true, true);

    common_params_sampling sp;
    sp.seed    = body.value("seed", 0u);
    sp.top_k   = body.value("top_k", 1);
    sp.top_p   = body.value("top_p", 1.0f);
    sp.min_p   = body.value("min_p", 0.0f);
    sp.temp    = body.value("temperature", 0.0f);
    sp.no_perf = true;
    sp.samplers = {COMMON_SAMPLER_TYPE_TOP_K, COMMON_SAMPLER_TYPE_TEMPERATURE};
    if (!in.grammar.empty()) sp.grammar = {COMMON_GRAMMAR_TYPE_USER, in.grammar};
    common_sampler_ptr smpl(common_sampler_init(g_model, sp));
    if (!smpl) throw std::runtime_error("the grammar was not read");

    g_steps = 0;
    llama_memory_clear(llama_get_memory(g_ctx), true);
    const int cap = body.value("max_tokens", 512), n_vocab = llama_vocab_n_tokens(vocab), n_batch = llama_n_batch(g_ctx);
    if ((int) toks.size() + cap > (int) llama_n_ctx(g_ctx)) throw std::runtime_error("the request does not fit in the context");
    llama_batch batch = llama_batch_init(n_batch, 0, 1);
    int pos = 0;
    for (size_t i = 0; i < toks.size(); i += n_batch) {
        batch.n_tokens = 0;
        for (size_t j = i; j < std::min(toks.size(), i + n_batch); j++) put(batch, toks[j], pos++, j + 1 == toks.size());
        if (llama_decode(g_ctx, batch)) throw std::runtime_error("decode failed");
    }
    sha256      sum;
    std::string text, end = "length";
    int         made = 0;
    json        ids  = json::array();
    while (made < cap) {
        sum.add(llama_get_logits_ith(g_ctx, -1), sizeof(float) * n_vocab);
        const llama_token t = common_sampler_sample(smpl.get(), g_ctx, -1);
        common_sampler_accept(smpl.get(), t, true);
        made++;
        ids.push_back(t);
        if (llama_vocab_is_eog(vocab, t)) { end = "stop"; break; }
        const auto piece = common_token_to_piece(vocab, t, false);
        text += piece;
        yj_on_piece(piece.c_str());
        batch.n_tokens = 0;
        put(batch, t, pos++, true);
        if (llama_decode(g_ctx, batch)) throw std::runtime_error("decode failed");
    }
    llama_batch_free(batch);
    sha256 p;
    p.add(toks.data(), toks.size() * sizeof(llama_token));
    return {{"content", text}, {"finish_reason", end}, {"prompt_tokens", toks.size()}, {"completion_tokens", made},
            {"prompt_tokens_sha256", p.hex()}, {"tokens", ids}, {"logits_sha256", sum.hex()}};
}

YJ_EXPORT const char * yj_ask(const char * request) {
    try {
        g_out = ask(request).dump(-1, ' ', false, json::error_handler_t::replace);
    } catch (const std::exception & e) {
        g_out = json{{"error", e.what()}}.dump(-1, ' ', false, json::error_handler_t::replace);
    }
    return g_out.c_str();
}

YJ_EXPORT void yj_free() {
    if (g_ctx) llama_free(g_ctx);
    if (g_pool) ggml_threadpool_free(g_pool);
    if (g_model) llama_model_free(g_model);
    g_ctx = nullptr; g_pool = nullptr; g_model = nullptr;
    g_tmpl.reset();
}

#ifndef __EMSCRIPTEN__
int main(int argc, char ** argv) {
    if (argc < 3) { fprintf(stderr, "usage: yoriai-judge MODEL.gguf REQUESTS.jsonl [threads]\n"); return 2; }
    if (const int rc = yj_load(argv[1], argc > 3 ? atoi(argv[3]) : 1, 4096)) { fprintf(stderr, "load failed: %d\n", rc); return 1; }
    std::ifstream f(argv[2]);
    for (std::string line; std::getline(f, line);) {
        if (line.empty()) continue;
        puts(yj_ask(line.c_str()));
        fflush(stdout);
    }
    return 0;
}
#endif

// SPDX-License-Identifier: Apache-2.0
// yoriai-trace: the judge of portable/yoriai_judge.cpp, unchanged, with a recorder on the steps of its graph.
//
// One answer is millions of small sums. This program writes down the numbers between them, so that somebody else can take a
// small piece, do that piece again and compare the last bit. It computes nothing of its own: the graph, the order of the
// steps and the numbers are those of the judge, and the fingerprint of the logits must come out the same.
#include "ggml-backend.h"
#include "ggml-cpu.h"
#include "llama.h"

static llama_context * yt_init(llama_model * m, llama_context_params p);
#define llama_init_from_model yt_init
#include "yoriai_judge.cpp"
#undef llama_init_from_model

#include <map>
#include <set>

// addresses are handed over as doubles: above 2 GB a 32-bit address would arrive as a negative number, and a 64-bit one as a BigInt
EM_JS(void, yt_on_value, (int node, double p, double n), { Module["onValue"](node, p, n); });
EM_JS(void, yt_on_input, (double name, double p, double n), { Module["onInput"](UTF8ToString(name), p, n); });
EM_JS(void, yt_on_graph, (double s), { Module["onGraph"](UTF8ToString(s)); });

static double at(const void * p) { return double(uintptr_t(p)); }

static std::vector<uint8_t>           y_want;   // which nodes are written down; empty: only the shape of the graph is
static std::vector<ggml_tensor *>     y_nodes;  // the nodes of the present step, in order
static std::map<ggml_tensor *, int>   y_id;
static std::set<ggml_tensor *>        y_seen;

static bool is_weight(const ggml_tensor * t) { return t->buffer && ggml_backend_buffer_get_usage(t->buffer) == GGML_BACKEND_BUFFER_USAGE_WEIGHTS; }
static bool is_cache(const ggml_tensor * t) { return strncmp(t->name, "cache_", 6) == 0 && t->op == GGML_OP_NONE; }

static json ref(ggml_tensor * t) {
    const auto it = y_id.find(t);
    if (it != y_id.end()) return it->second;
    return std::string(is_weight(t) ? "w:" : is_cache(t) ? "c:" : "i:") + t->name;
}
static json shape(const ggml_tensor * t) { return {{"type", ggml_type_name(t->type)}, {"ne", {t->ne[0], t->ne[1], t->ne[2], t->ne[3]}}, {"nb", {t->nb[0], t->nb[1], t->nb[2], t->nb[3]}}}; }

static void graph_out() {
    json nodes = json::array(), leaves = json::object();
    for (auto * t : y_nodes) {
        json n = shape(t);
        n["op"] = ggml_op_name(t->op);
        n["name"] = t->name;
        json p = json::array();
        for (size_t i = 0; i < GGML_MAX_OP_PARAMS / sizeof(int32_t); i++) p.push_back(t->op_params[i]);
        while (!p.empty() && p.back() == 0) p.erase(p.end() - 1);
        n["params"] = p;
        if (t->op == GGML_OP_SET_ROWS) n["idx"] = ggml_nelements(t->src[1]);
        if (t->view_src) { n["of"] = ref(t->view_src); n["off"] = t->view_offs; }
        n["src"] = json::array();
        for (int i = 0; i < GGML_MAX_SRC; i++) if (t->src[i]) {
            const json r = ref(t->src[i]);
            n["src"].push_back(r);
            if (r.is_string() && !leaves.contains(r.get<std::string>())) leaves[r.get<std::string>()] = shape(t->src[i]);
        } else n["src"].push_back(nullptr);
        while (!n["src"].empty() && n["src"].back().is_null()) n["src"].erase(n["src"].end() - 1);
        nodes.push_back(n);
    }
    const std::string text = json{{"nodes", nodes}, {"leaves", leaves}}.dump();
    yt_on_graph(at(text.c_str()));
}

static bool yt_eval(ggml_tensor * t, bool ask, void *) {
    if (ask) {
        if (!y_want.empty() && y_nodes.size() == y_want.size()) { y_nodes.clear(); y_id.clear(); y_seen.clear(); }
        const int i = (int) y_nodes.size();
        y_nodes.push_back(t);
        y_id[t] = i;
        if (y_want.empty()) return false;
        // the inputs of a step, before anything is written over them
        for (int k = 0; k < GGML_MAX_SRC; k++) {
            auto * s = t->src[k];
            if (s && s->op == GGML_OP_NONE && !is_weight(s) && !is_cache(s) && !y_id.count(s) && y_seen.insert(s).second) yt_on_input(at(s->name), at(s->data), double(ggml_nbytes(s)));
        }
        if (i + 1 == (int) y_want.size()) graph_out();
        return y_want[i] != 0;
    }
    const int i = y_id.at(t);
    if (t->op == GGML_OP_SET_ROWS) {  // the rows just written into the running memory, in the order they were written
        const auto * idx = t->src[1];
        const size_t n = ggml_nelements(idx), len = ggml_row_size(t->type, t->ne[0]);
        std::vector<uint8_t> out(n * len);
        for (size_t k = 0; k < n; k++) memcpy(out.data() + k * len, (const char *) t->data + ((const int64_t *) idx->data)[k] * t->nb[1], len);
        yt_on_value(i, at(out.data()), double(out.size()));
    } else {
        GGML_ASSERT(ggml_is_contiguous(t));
        yt_on_value(i, at(t->data), double(ggml_nbytes(t)));
    }
    return true;
}

static llama_context * yt_init(llama_model * m, llama_context_params p) {
    p.cb_eval = yt_eval;
    return llama_init_from_model(m, p);
}

// The shape of the graph, from n tokens, before anything is written down.
YJ_EXPORT int yt_shape(int n_tokens) {
    y_want.clear(); y_nodes.clear(); y_id.clear(); y_seen.clear();
    llama_memory_clear(llama_get_memory(g_ctx), true);
    llama_batch b = llama_batch_init(n_tokens, 0, 1);
    b.n_tokens = 0;
    for (int i = 0; i < n_tokens; i++) put(b, 1, i, i + 1 == n_tokens);
    const int rc = llama_decode(g_ctx, b);
    llama_batch_free(b);
    if (rc) return -1;
    graph_out();
    const int n = (int) y_nodes.size();
    y_nodes.clear(); y_id.clear();
    return n;
}
// One byte a node: which ones are written down. The caller fills the bytes in.
YJ_EXPORT uint8_t * yt_want(int n) { y_want.assign(n, 0); return y_want.data(); }
// The text of a token, marks included.
YJ_EXPORT const char * yt_text(int token) {
    g_out = common_token_to_piece(llama_model_get_vocab(g_model), token, true);
    return g_out.c_str();
}

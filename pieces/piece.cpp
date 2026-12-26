// SPDX-License-Identifier: Apache-2.0
// yoriai-piece: does one small piece of an answer again.
//
// The caller (pieces.mjs) hands over a short program: tensors with their bytes, and the steps between them. The steps are
// llama.cpp's own (ggml), so a piece gives the bits the whole computation gave. Nothing here knows about models.
#include "ggml-cpu.h"
#include "ggml.h"

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <emscripten.h>

// one tensor: op, type, ne[4], nb[4], params[16], src[4], view_src, view_offs, data
struct yp_tensor { int32_t op, type, ne[4], nb[4], params[16], src[4], view, offs, data; };

static std::vector<uint8_t> g_out;
static std::string          g_str;

static const char * join(int n, const char * (*f)(int)) {
    g_str.clear();
    for (int i = 0; i < n; i++) { if (i) g_str += ','; g_str += f(i) ? f(i) : ""; }
    return g_str.c_str();
}
extern "C" EMSCRIPTEN_KEEPALIVE const char * yp_ops() { return join(GGML_OP_COUNT, [](int i) { return ggml_op_name((ggml_op) i); }); }
extern "C" EMSCRIPTEN_KEEPALIVE const char * yp_types() { return join(GGML_TYPE_COUNT, [](int i) { return ggml_type_name((ggml_type) i); }); }
extern "C" EMSCRIPTEN_KEEPALIVE double yp_row(int type, int n) { return double(ggml_row_size((ggml_type) type, n)); }

// Runs the program and keeps the bytes of the last tensor. Returns their number, or a negative number.
extern "C" EMSCRIPTEN_KEEPALIVE int yp_run(const yp_tensor * p, int n) {
    static bool ready = false;
    if (!ready) { ggml_cpu_init(); ready = true; }
    size_t mem = ggml_graph_overhead() + 4096;
    for (int i = 0; i < n; i++) {
        size_t b = ggml_row_size((ggml_type) p[i].type, p[i].ne[0]);
        for (int k = 1; k < 4; k++) b *= p[i].ne[k];
        mem += ggml_tensor_overhead() + 64 + (p[i].data || p[i].view >= 0 ? 0 : GGML_PAD(b, 64));
    }
    ggml_context * ctx = ggml_init({mem, nullptr, false});
    if (!ctx) return -1;
    std::vector<ggml_tensor *> t(n);
    for (int i = 0; i < n; i++) {
        const auto & q = p[i];
        if (q.view >= 0) {
            t[i] = ggml_view_4d(ctx, t[q.view], q.ne[0], q.ne[1], q.ne[2], q.ne[3], q.nb[1], q.nb[2], q.nb[3], q.offs);
            t[i]->nb[0] = q.nb[0];
            continue;
        }
        ggml_set_no_alloc(ctx, q.data != 0);
        t[i] = ggml_new_tensor_4d(ctx, (ggml_type) q.type, q.ne[0], q.ne[1], q.ne[2], q.ne[3]);
        ggml_set_no_alloc(ctx, false);
        if (q.data) { t[i]->data = (void *) (uintptr_t) (uint32_t) q.data; continue; }
        t[i]->op = (ggml_op) q.op;
        memcpy(t[i]->op_params, q.params, sizeof(q.params));
        for (int k = 0; k < 4; k++) if (q.src[k] >= 0) t[i]->src[k] = t[q.src[k]];
        if (t[i]->op == GGML_OP_SET_ROWS) memset(t[i]->data, 0, ggml_nbytes(t[i]));
    }
    ggml_cgraph * g = ggml_new_graph(ctx);
    ggml_build_forward_expand(g, t[n - 1]);
    ggml_cplan plan = ggml_graph_plan(g, 1, nullptr);
    std::vector<uint8_t> work(plan.work_size + 64);
    plan.work_data = work.data();
    const auto rc = ggml_graph_compute(g, &plan);
    g_out.assign((uint8_t *) t[n - 1]->data, (uint8_t *) t[n - 1]->data + ggml_nbytes(t[n - 1]));
    ggml_free(ctx);
    return rc == GGML_STATUS_SUCCESS ? (int) g_out.size() : -2;
}
extern "C" EMSCRIPTEN_KEEPALIVE const uint8_t * yp_out() { return g_out.data(); }

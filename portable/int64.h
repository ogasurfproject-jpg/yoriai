// For mt64 only. With 64-bit memory Emscripten's stdint.h writes INT64_C(1) as a long, while its int64_t is a long long, and
// one std::max of llama.cpp then does not compile. This says the same number with the matching type.
#include <stdint.h>
#undef INT64_C
#define INT64_C(c) c##LL

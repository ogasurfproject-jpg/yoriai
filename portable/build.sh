#!/usr/bin/env bash
# The WebAssembly modules of the portable judge, from source, byte for byte (linux-64).
#
#   portable/build.sh [st32] [mt32] [mt64]      default: all three. They land in /tmp/yoriai-portable/modules
#   portable/build.sh piece trace trace64       the modules of ../pieces, the same way
#
# Compiler and tools are the files of toolchain.lock, each checked against its SHA-256; llama.cpp is one commit, checked by
# git's object id. Two things are held still that a build does not usually hold still. clang 21 orders some exception
# blocks by the addresses its own data happens to have, so the same file can compile to two different (equivalent) objects:
# setarch -R turns address randomization off. And everything happens in one fixed folder, so that no path differs.
set -euo pipefail
W=/tmp/yoriai-portable
COMMIT=9b4a75c47316f83f3d14ab8ac1189d9f459b7c26
HERE=$(cd "$(dirname "$0")" && pwd)
if [ "${YP_STILL:-}" != 1 ]; then
  exec env -i YP_STILL=1 HOME="$W/home" PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C TZ=UTC \
    ${HTTPS_PROXY:+HTTPS_PROXY="$HTTPS_PROXY"} \
    setarch "$(uname -m)" -R bash -c 'ulimit -s 8192; exec bash "$0" "$@"' "$HERE/build.sh" "$@"
fi
KINDS=("$@"); [ $# -gt 0 ] || KINDS=(st32 mt32 mt64)
mkdir -p "$W/home" "$W/modules"

# ---- the compiler and the tools
get() { curl -fsSL --retry 5 --retry-all-errors -o "$2" "$1"; echo "$3  $2" | sha256sum -c -; }
if [ ! -e "$W/tools/ready" ]; then
  T=$W/tools; mkdir -p "$T"
  get https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.10.0-1.tar.bz2 "$T/mm.tar.bz2" ac4e93e4e20c41525042e7c789efc6a3a615a954dfed52afebe83ddafe4199ad
  tar xjf "$T/mm.tar.bz2" -C "$T" bin/micromamba
  # Emscripten 4.0.9 expects Binaryen 123; conda-forge pairs it with 117, whose wasm-opt refuses its options.
  get https://github.com/WebAssembly/binaryen/releases/download/version_123/binaryen-version_123-x86_64-linux.tar.gz "$T/binaryen.tar.gz" e959f2170af4c20c552e9de3a0253704d6a9d2766e8fdb88e4d6ac4bae9388fe
  mkdir -p "$T/binaryen" && tar xzf "$T/binaryen.tar.gz" -C "$T/binaryen" --strip-components=1
  { echo '@EXPLICIT'; awk '!/^#/ {print $2 "#sha256:" $1}' "$HERE/toolchain.lock"; } > "$T/explicit.txt"
  MAMBA_ROOT_PREFIX="$T/mamba" "$T/bin/micromamba" create -y -q -n em --file "$T/explicit.txt"
  rm -rf "$T/mamba/pkgs" "$T/mm.tar.bz2" "$T/binaryen.tar.gz"
  touch "$T/ready"
fi
export PATH="$W/tools/mamba/envs/em/bin:$PATH" EM_BINARYEN_ROOT="$W/tools/binaryen" EM_CACHE="$W/tools/emcache" CONDA_PREFIX="$W/tools/mamba/envs/em"

# ---- the sources
if [ ! -d "$W/llama.cpp" ]; then
  git init -q "$W/llama.cpp"
  git -C "$W/llama.cpp" fetch -q --depth 1 https://github.com/ggml-org/llama.cpp "$COMMIT"
  git -C "$W/llama.cpp" checkout -q --detach FETCH_HEAD
fi
[ "$(git -C "$W/llama.cpp" rev-parse HEAD)" = "$COMMIT" ] && [ -z "$(git -C "$W/llama.cpp" status --porcelain)" ] || { echo "llama.cpp is not the pinned commit"; exit 1; }
rm -rf "$W/src" && mkdir "$W/src" && cp "$HERE/CMakeLists.txt" "$HERE/yoriai_judge.cpp" "$HERE/int64.h" "$W/src/"
export SOURCE_DATE_EPOCH=1798156800

# ---- one module at a time
for K in "${KINDS[@]}"; do
  C="-O3 -msimd128 -fwasm-exceptions -ffp-contract=off -ffile-prefix-map=$W=/yoriai-portable"
  L="-O3 -fwasm-exceptions --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=node,web,worker -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=5MB"
  L="$L -sFORCE_FILESYSTEM=1 -lnodefs.js -lworkerfs.js -sEXPORTED_RUNTIME_METHODS=ccall,FS,UTF8ToString,stringToNewUTF8"
  M64=OFF; T=yoriai-judge; N=yoriai-judge-$K; SUMS=$HERE/modules.sha256
  case $K in
    trace|trace64|piece) T=yoriai-${K%64}; N=yoriai-$K; SUMS=$HERE/../pieces/modules.sha256; cp "$HERE/../pieces/${K%64}.cpp" "$W/src/yoriai_${K%64}.cpp" ;;&
    trace) L="${L%UTF8ToString*}UTF8ToString,HEAPU8 -sMAXIMUM_MEMORY=4GB" ;;
    trace64) C="$C -sMEMORY64=1 -include $W/src/int64.h"; M64=ON; L="${L%UTF8ToString*}UTF8ToString,HEAPU8 -sMAXIMUM_MEMORY=16GB -sMEMORY64=1" ;;
    piece) L="${L%% -sFORCE_FILESYSTEM*} -sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPU8,HEAP32 -sEXPORTED_FUNCTIONS=_malloc,_free -sMAXIMUM_MEMORY=4GB" ;;
    st32) L="$L -sMAXIMUM_MEMORY=4GB" ;;
    mt32) C="$C -pthread"; L="$L -pthread -sPTHREAD_POOL_SIZE=Module.threads -sMAXIMUM_MEMORY=4GB" ;;
    mt64) C="$C -pthread -sMEMORY64=1 -include $W/src/int64.h"; M64=ON
          L="$L -pthread -sPTHREAD_POOL_SIZE=Module.threads -sMAXIMUM_MEMORY=16GB -sMEMORY64=1" ;;
    *) echo "st32, mt32, mt64, piece, trace or trace64"; exit 2 ;;
  esac
  B=$W/build-$K; rm -rf "$B"
  emcmake cmake -S "$W/src" -B "$B" -G "Unix Makefiles" -DLLAMA_CPP="$W/llama.cpp" -DCMAKE_BUILD_TYPE=Release -DEMSCRIPTEN_SYSTEM_PROCESSOR=wasm \
    -DLLAMA_WASM_MEM64=$M64 -DLLAMA_BUILD_COMMON=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=OFF \
    -DLLAMA_BUILD_SERVER=OFF -DLLAMA_BUILD_HTML=OFF -DLLAMA_OPENSSL=OFF -DGGML_OPENMP=OFF -DGGML_LLAMAFILE=OFF -DBUILD_SHARED_LIBS=OFF \
    -DCMAKE_C_FLAGS="$C" -DCMAKE_CXX_FLAGS="$C" -DCMAKE_EXE_LINKER_FLAGS="$L" > "$W/build-$K.log" 2>&1 || { tail -20 "$W/build-$K.log"; exit 1; }
  cmake --build "$B" --target "$T" -j"$(nproc)" >> "$W/build-$K.log" 2>&1 || { grep -n "error" "$W/build-$K.log" | head; tail -5 "$W/build-$K.log"; exit 1; }
  for x in mjs wasm; do cp "$B/$T.$x" "$W/modules/$N.$x"; done
  sed -i "s/$T\.wasm/$N.wasm/g; s/$T\.mjs/$N.mjs/g" "$W/modules/$N.mjs"
  rm -rf "$B"
  if (cd "$W/modules" && grep "$N\." "$SUMS" | sha256sum -c -); then echo "MODULE_SAME $K"; else (cd "$W/modules" && sha256sum $N.*); echo "MODULE_DIFFERS $K"; fi
done

# SPDX-License-Identifier: Apache-2.0
# YORIAI attested judge image (ATTESTED_JUDGE.md, WITNESS.md section 15). Reproducible by design: base images pinned by digest, Debian
# packages from one snapshot.debian.org date, llama.cpp fetched at one commit and checked, no network after the source
# is in, fixed SOURCE_DATE_EPOCH, file paths mapped out of the binary, and an OCI export with rewritten timestamps.
# The image holds no weights. The enclave fetches them at boot and checks their SHA-256 against policy.json.
#
# Build context: the root of this repository. .github/workflows/enclave-image.yml builds it twice and compares.
#
# Base: node:24-trixie-slim, index digest read from Docker Hub on 2026-12-09T18:09Z (linux/amd64 manifest
# sha256:ab7098609c8cae66ca95e00e2c3b535cf5993d3e0755da2ff62a7c08b1e24183, NODE_VERSION 24.24.0). Both stages use it,
# so llama-server is linked against the same glibc and libstdc++ it runs with.
ARG BASE=node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7

FROM ${BASE} AS build
ARG SOURCE_DATE_EPOCH=1796213028
ARG DEBIAN_SNAPSHOT=20261201T000000Z
ARG LLAMA_COMMIT=9b4a75c47316f83f3d14ab8ac1189d9f459b7c26
ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH} LC_ALL=C TZ=UTC DEBIAN_FRONTEND=noninteractive
# One snapshot date fixes every package version (gcc, cmake, git).
RUN rm -f /etc/apt/sources.list.d/* \
 && echo "deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT} trixie main" > /etc/apt/sources.list \
 && echo "deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/${DEBIAN_SNAPSHOT} trixie-security main" >> /etc/apt/sources.list \
 && apt-get -o Acquire::Retries=5 update \
 && apt-get install -y --no-install-recommends g++ make cmake git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# llama.cpp at one commit; git's object id is the check (the tag b12938 points at it, 2026-12-03).
RUN git init -q /src/llama.cpp && cd /src/llama.cpp \
 && git remote add origin https://github.com/ggml-org/llama.cpp \
 && git fetch -q --depth 1 origin ${LLAMA_COMMIT} \
 && git checkout -q --detach FETCH_HEAD \
 && test "$(git rev-parse HEAD)" = "${LLAMA_COMMIT}"
# CPU flags for Google Cloud C3 (Intel Sapphire Rapids): AVX-512 with VNNI, BF16 and VBMI, fixed at build time
# (GGML_NATIVE=OFF, so the build machine's CPU does not choose them). AMX is left off: ggml's AMX path covers
# Q4_0/Q4_1/Q8_0-type weights, not Q4_K_M, and whether the TDX guest exposes AMX is not checked yet. No OpenMP (ggml's
# own thread pool), no OpenSSL, no web UI, nothing fetched at build time.
WORKDIR /src/llama.cpp
RUN cmake -S . -B build \
      -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
      -DCMAKE_C_FLAGS="-ffile-prefix-map=/src/llama.cpp=. -fno-ident" \
      -DCMAKE_CXX_FLAGS="-ffile-prefix-map=/src/llama.cpp=. -fno-ident" \
      -DCMAKE_EXE_LINKER_FLAGS="-Wl,--build-id=none" \
      -DGGML_NATIVE=OFF -DGGML_CPU_ALL_VARIANTS=OFF -DGGML_BACKEND_DL=OFF \
      -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_BMI2=ON -DGGML_FMA=ON -DGGML_F16C=ON \
      -DGGML_AVX512=ON -DGGML_AVX512_VBMI=ON -DGGML_AVX512_VNNI=ON -DGGML_AVX512_BF16=ON \
      -DGGML_AMX_TILE=OFF -DGGML_AMX_INT8=OFF -DGGML_AMX_BF16=OFF \
      -DGGML_OPENMP=OFF -DGGML_LLAMAFILE=ON -DGGML_CPU_REPACK=ON \
      -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
      -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_CONNECT=OFF \
 && cmake --build build --target llama-server -j 4 \
 && strip --strip-all build/bin/llama-server \
 && mkdir -p /out/bin && cp build/bin/llama-server /out/bin/ && cp LICENSE /out/LICENSE.llama.cpp \
 && sha256sum /out/bin/llama-server > /out/llama-server.sha256

FROM ${BASE}
ARG SOURCE_DATE_EPOCH=1796213028
ENV NODE_ENV=production
# The checkers the enclave uses on itself (js/), the shared skeleton, the fetch program's block reader and the judge,
# laid out as in the repository so the relative imports stay as they are.
COPY --from=build /out/ /app/
COPY js/ /app/js/
COPY enclave/core/ /app/enclave/core/
COPY enclave/fetch/fetch_enclave.mjs /app/enclave/fetch/
COPY enclave/judge/judge_enclave.mjs enclave/judge/main.mjs /app/enclave/judge/
COPY enclave/judge/policy.json /app/policy.json
# The portable judge (portable/README.md): the same llama.cpp as WebAssembly modules, as GitHub's machines built them from
# portable/build.sh. policy.json pins each file by its SHA-256 and the enclave checks that before it starts one.
COPY portable/judge.mjs portable/serve.mjs /app/portable/
COPY portable/modules/ /app/portable/modules/
# The question files and the plan of the runs: in the image, so its digest, which Google's token names, fixes them.
COPY enclave/judge/jobs/ /app/jobs/
COPY enclave/JUDGE_PLAN_1.md enclave/JUDGE_PLAN_2.md enclave/JUDGE_PLAN_3.md enclave/JUDGE_PLAN_4.md /app/
COPY LICENSE /app/LICENSE
# Confidential Space launch policy: the operator may choose only which of the pinned models and which of the image's
# question files, and where the bundle goes; logs leave only on the debug image.
LABEL "tee.launch_policy.allow_env_override"="WEIGHTS_NAME,JOB_NAME,OUT_GCS" \
      "tee.launch_policy.log_redirect"="debugonly" \
      "tee.launch_policy.monitoring_memory_allow"="always" \
      "org.opencontainers.image.source"="https://github.com/ogasurfproject-jpg/yoriai" \
      "org.opencontainers.image.licenses"="Apache-2.0"
# Runs as root, as the attestor image does: whether a non-root user can open the launcher's socket is not checked.
WORKDIR /app
ENTRYPOINT ["node", "/app/enclave/judge/main.mjs"]

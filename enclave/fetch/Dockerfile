# SPDX-License-Identifier: Apache-2.0
# YORIAI enclave fetch image (ENCLAVE_FETCH.md, WITNESS.md section 14). Not built yet.
# Build context: the root of this repository. .github/workflows/enclave-image.yml builds it twice and compares.
# Reproducible by design: the base image pinned by digest, no package installed, no network during the build, the
# time fixed by SOURCE_DATE_EPOCH, and an OCI export with rewritten timestamps.
#
# Base: node:24-trixie-slim, index digest read from Docker Hub on 2026-12-09T18:09Z (the same base as the attested
# judge image, so both run the same Node).
ARG BASE=node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7
FROM ${BASE}
ARG SOURCE_DATE_EPOCH
ENV NODE_ENV=production
# The checkers the enclave uses on itself (js/), the shared skeleton and the fetch program, laid out as in the
# repository so the relative imports stay as they are.
COPY js/ /app/js/
COPY enclave/core/ /app/enclave/core/
COPY enclave/fetch/fetch_enclave.mjs enclave/fetch/main.mjs /app/enclave/fetch/
# The public policy (explorers, the log's origin, key and pinned witnesses) and the Certificate Transparency log list
# baked in. The list is Chrome's (https://www.gstatic.com/ct/log_list/v3/log_list.json, version 99.6,
# log_list_timestamp 2026-12-09T13:40:12Z), fetched 2026-12-09T17:29:34Z, SHA-256
# 946ad696a5d62effd5794ac7a3c8ef2f57644ca1412ba9a9128735c35403f4c7 (enclave/ct/log_list.json; the signature served
# with it is enclave/ct/log_list.sig, not checked yet); the boot record names the list's SHA-256 again.
COPY enclave/fetch/policy.json /app/enclave/fetch/policy.json
COPY enclave/ct/log_list.json /app/enclave/fetch/log_list.json
COPY LICENSE /app/LICENSE
# Confidential Space launch policy: the operator may set nothing; logs leave only on the debug image.
LABEL "tee.launch_policy.log_redirect"="debugonly" \
      "tee.launch_policy.monitoring_memory_allow"="always" \
      "org.opencontainers.image.source"="https://github.com/ogasurfproject-jpg/yoriai" \
      "org.opencontainers.image.licenses"="Apache-2.0" \
      "yoriai.ct_log_list.sha256"="946ad696a5d62effd5794ac7a3c8ef2f57644ca1412ba9a9128735c35403f4c7" \
      "yoriai.ct_log_list.fetched"="2026-12-09T17:29:34Z"
# Confidential Space blocks every inbound port of the VM except those the workload image exposes (image version 230600
# and later), so the port main.mjs listens on is exposed here; vectors/check_enclave_ports.py checks that the two agree.
EXPOSE 8080/tcp
WORKDIR /app
ENTRYPOINT ["node", "/app/enclave/fetch/main.mjs"]

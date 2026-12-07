#!/usr/bin/env bash
# YORIAI lab: a throwaway certificate chain shaped like the one that signs Confidential Space
# tokens (root, intermediate, RSA signing leaf), and an outsider root with its own leaf.
# Nothing here is trusted anywhere: the keys live for one run, in the folder given.
#
#   bash lab/tee-attestor/make_test_pki.sh <out-dir>
set -euo pipefail
out="${1:?usage: make_test_pki.sh <out-dir>}"
mkdir -p "$out"
cd "$out"

ca_ext="$(mktemp)"
leaf_ext="$(mktemp)"
trap 'rm -f "$ca_ext" "$leaf_ext"' EXIT
printf 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n' > "$ca_ext"
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n' > "$leaf_ext"

root () { # name subject
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 2 \
    -keyout "$1.key" -out "$1.pem" -subj "/CN=$2" \
    -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' 2>/dev/null
}
issue () { # name subject issuer extfile
  openssl req -newkey rsa:2048 -nodes -sha256 -keyout "$1.key" -out "$1.csr" -subj "/CN=$2" 2>/dev/null
  openssl x509 -req -sha256 -days 2 -in "$1.csr" -CA "$3.pem" -CAkey "$3.key" -set_serial "0x$(openssl rand -hex 8)" \
    -extfile "$4" -out "$1.pem" 2>/dev/null
  rm -f "$1.csr"
}

root root 'YORIAI lab test root'
issue int 'YORIAI lab test intermediate' root "$ca_ext"
issue leaf 'YORIAI lab test token signer' int "$leaf_ext"
root oroot 'YORIAI lab outsider root'
issue oleaf 'YORIAI lab outsider token signer' oroot "$leaf_ext"

openssl verify -CAfile root.pem -untrusted int.pem leaf.pem >/dev/null
openssl verify -CAfile oroot.pem oleaf.pem >/dev/null
echo "TEST_PKI_OK $out"

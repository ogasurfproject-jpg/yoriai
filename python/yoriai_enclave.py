#!/usr/bin/env python3
"""YORIAI: attestors in an enclave (WITNESS.md, section 13).

A yoriai-witness-v1 record names the attestor that signed it only by the address its signature recovers
to. An attestor run in Google Confidential Space attaches to each claim a token Google signed
(signatures.claimAttestation, kept in the record as "attestation"): which container image runs, on which
hardware, with debugging off, and, among its nonces, the address of the key the attestor signs with. An
image that creates that key inside the enclave at every boot and never lets it out makes every signature
by that address one made inside that image. This module checks such a token for one signer, at the time
Google issued it (its iat), against an enclave entry of witness/attestors.json, with the standard library only: it reads
the certificates' DER itself and checks RSA PKCS#1 v1.5 by integer arithmetic. js/enclave.js is the same
check in JavaScript; the vectors hold both to the same answer.

What it requires of the token (a compact JWS of two JSON objects, RS256):
  - the first certificate of the x5c header signs it, each certificate is issued and signed by the next
    (issuer name equal to the next subject name byte for byte, matching key identifiers, the issuer
    allowed to sign certificates), with RSA PKCS#1 v1.5 over SHA-256, SHA-384 or SHA-512;
  - the chain ends at the entry's root (the last entry is that root, or is issued and signed by it),
    and the root signs itself;
  - an iat from 0 to the end of year 9999; every certificate valid at that time, every issuer a CA, the
    leaf not a CA, every key RSA of 2048 bits or more within OpenSSL's limits;
  - exp present and not before iat, nbf not after it (60 s of skew), iss Google's;
  - the entry's audience, a nonce attestor_public_key:<the signer>, swname CONFIDENTIAL_SPACE, dbgstat
    disabled-since-boot, hwmodel among the entry's hardware, the STABLE support attribute, and an image
    digest the entry lists.

An entry may also name Intel Trust Authority's root (its "ita": root, root_sha256, issuer). A record from it must
then carry Intel's token too ("ita" in the attestation: the token and the certificates Intel serves for its key),
and that token is held to the same claims, at the time Intel issued it: signed with PS384 (RSASSA-PSS, SHA-384,
MGF1 SHA-384, a 48-byte salt) or RS256 by the first certificate, whose SHA-384 the token's kid names; the chain
ends at Intel's root under the same rules; iss is the entry's issuer. Google and Intel then each say, on their
own, where the key was made.
"""

import base64
import hashlib
import json
import math
import re
import sys
import time
from datetime import datetime, timezone
from os.path import dirname as os_path_dirname, join as os_path_join

ISSUER = 'https://confidentialcomputing.googleapis.com'
RECLAIM_AUDIENCE = 'https://reclaimprotocol.org'
HARDWARE = ('GCP_AMD_SEV', 'GCP_AMD_SEV_ES', 'GCP_AMD_SEV_SNP', 'GCP_INTEL_TDX')
CERT_SIGNATURE_ALGORITHMS = {
    '1.2.840.113549.1.1.11': 'sha256',
    '1.2.840.113549.1.1.12': 'sha384',
    '1.2.840.113549.1.1.13': 'sha512',
}
MIN_RSA_BITS = 2048
RSA_ENCRYPTION = '1.2.840.113549.1.1.1'
ITA_ALGS = {'PS384': 'sha384', 'RS256': 'sha256'}
PSS_SALT_LEN = 48  # RFC 7518 section 3.5: as long as the hash, SHA-384's 48 bytes
DIGEST_INFO = {
    'sha256': bytes.fromhex('3031300d060960864801650304020105000420'),
    'sha384': bytes.fromhex('3041300d060960864801650304020205000430'),
    'sha512': bytes.fromhex('3051300d060960864801650304020305000440'),
}
EXT_BASIC_CONSTRAINTS = '2.5.29.19'
EXT_KEY_USAGE = '2.5.29.15'
EXT_SUBJECT_KEY_ID = '2.5.29.14'
EXT_AUTHORITY_KEY_ID = '2.5.29.35'
EXT_PROXY_CERT_INFO = '1.3.6.1.5.5.7.1.14'

B64URL = re.compile(r'[A-Za-z0-9_-]*')
B64 = re.compile(r'[A-Za-z0-9+/]*={0,2}')
ADDRESS = re.compile(r'0x[0-9a-fA-F]{40}')


# ---------- decoding as node does ----------

def node_b64(s, url):
    """Buffer.from(s, 'base64' or 'base64url') for a string already matched against the alphabet:
    padding optional, a lone trailing character ignored."""
    s = s.rstrip('=')
    if len(s) % 4 == 1:
        s = s[:-1]
    s += '=' * (-len(s) % 4)
    return base64.urlsafe_b64decode(s) if url else base64.b64decode(s)


def from_b64url(s):
    if not isinstance(s, str) or not B64URL.fullmatch(s):
        raise ValueError('not base64url')
    return node_b64(s, True)


def _no_constant(name):
    raise ValueError('not JSON: ' + name)


def js_json(text):
    """JSON.parse: every number a double, no NaN or Infinity literals."""
    return json.loads(text, parse_int=float, parse_constant=_no_constant)


def decode_token(token):
    text = token if isinstance(token, str) else bytes(token).decode('utf-8', 'replace')
    parts = text.split('.')
    if len(parts) != 3:
        raise ValueError('not a compact JWS')
    header = js_json(from_b64url(parts[0]).decode('utf-8', 'replace'))
    payload = js_json(from_b64url(parts[1]).decode('utf-8', 'replace'))
    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise ValueError('header or payload is not a JSON object')
    return header, payload, from_b64url(parts[2]), (parts[0] + '.' + parts[1]).encode('ascii')


# ---------- DER ----------

class DERError(ValueError):
    pass


def tlv(b, off):
    """(tag, content start, end, header start). Definite, minimal lengths only."""
    if off + 2 > len(b):
        raise DERError('short')
    tag = b[off]
    if tag & 0x1f == 0x1f:
        raise DERError('high tag number')
    n = b[off + 1]
    start = off + 2
    if n & 0x80:
        k = n & 0x7f
        if k == 0 or k > 4 or start + k > len(b):
            raise DERError('bad length')
        n = int.from_bytes(b[start:start + k], 'big')
        if n < 0x80 or b[start] == 0:
            raise DERError('length not minimal')
        start += k
    end = start + n
    if end > len(b):
        raise DERError('past the end')
    return tag, start, end, off


def kids(b, start, end):
    out = []
    p = start
    while p < end:
        item = tlv(b, p)
        if item[2] > end:
            raise DERError('child past its parent')
        out.append(item)
        p = item[2]
    return out


def oid_text(b):
    if not b or b[-1] & 0x80:
        raise DERError('bad OID')
    out = []
    v = 0
    for x in b:
        v = (v << 7) | (x & 0x7f)
        if not x & 0x80:
            if not out:
                first = 0 if v < 40 else (1 if v < 80 else 2)
                out += [first, v - first * 40]
            else:
                out.append(v)
            v = 0
    return '.'.join(str(x) for x in out)


def der_int(b, item):
    tag, s, e, _ = item
    if tag != 0x02 or s == e:
        raise DERError('not an INTEGER')
    if e - s > 1 and ((b[s] == 0x00 and not b[s + 1] & 0x80) or (b[s] == 0xff and b[s + 1] & 0x80)):
        raise DERError('INTEGER not minimal')
    return int.from_bytes(b[s:e], 'big', signed=True)


def der_time(b, item):
    tag, s, e, _ = item
    text = b[s:e].decode('ascii')
    if tag == 0x17 and re.fullmatch(r'\d{12}Z', text):
        yy = int(text[0:2])
        year = 1900 + yy if yy >= 50 else 2000 + yy
        rest = text[2:12]
    elif tag == 0x18 and re.fullmatch(r'\d{14}Z', text):
        year = int(text[0:4])
        rest = text[4:14]
    else:
        raise DERError('not a UTCTime or GeneralizedTime')
    return datetime(year, int(rest[0:2]), int(rest[2:4]), int(rest[4:6]), int(rest[6:8]), int(rest[8:10]),
                    tzinfo=timezone.utc)


class Cert:
    """The parts of one X.509 certificate this checker needs."""

    def __init__(self, der):
        der = bytes(der)
        tag, s, e, _ = tlv(der, 0)
        if tag != 0x30 or e != len(der):
            raise DERError('not exactly one certificate')
        top = kids(der, s, e)
        if len(top) != 3 or top[0][0] != 0x30 or top[1][0] != 0x30 or top[2][0] != 0x03:
            raise DERError('not a certificate')
        self.der = der
        tbs, alg, sig = top
        self.tbs = der[tbs[3]:tbs[2]]
        alg_kids = kids(der, alg[1], alg[2])
        if not alg_kids or alg_kids[0][0] != 0x06:
            raise DERError('bad signatureAlgorithm')
        self.signature_algorithm = oid_text(der[alg_kids[0][1]:alg_kids[0][2]])
        self.outer_alg = der[alg[3]:alg[2]]
        if sig[2] - sig[1] < 1 or der[sig[1]] != 0:
            raise DERError('bad signature BIT STRING')
        self.signature = der[sig[1] + 1:sig[2]]

        f = kids(der, tbs[1], tbs[2])
        i = 0
        if f and f[0][0] == 0xa0:
            i = 1
        if len(f) < i + 6:
            raise DERError('short tbsCertificate')
        self.serial = der_int(der, f[i])
        inner_alg, issuer, validity, subject, spki = f[i + 1:i + 6]
        if any(x[0] != 0x30 for x in (inner_alg, issuer, validity, subject, spki)):
            raise DERError('bad tbsCertificate')
        self.inner_alg = der[inner_alg[3]:inner_alg[2]]
        self.issuer_name = der[issuer[3]:issuer[2]]
        self.subject_name = der[subject[3]:subject[2]]
        v = kids(der, validity[1], validity[2])
        if len(v) != 2:
            raise DERError('bad validity')
        self.not_before = der_time(der, v[0])
        self.not_after = der_time(der, v[1])

        sp = kids(der, spki[1], spki[2])
        if len(sp) != 2 or sp[0][0] != 0x30 or sp[1][0] != 0x03:
            raise DERError('bad subjectPublicKeyInfo')
        ka = kids(der, sp[0][1], sp[0][2])
        if not ka or ka[0][0] != 0x06:
            raise DERError('bad key algorithm')
        self.key_oid = oid_text(der[ka[0][1]:ka[0][2]])
        self.n = self.e = None
        if self.key_oid == RSA_ENCRYPTION:
            if sp[1][2] - sp[1][1] < 1 or der[sp[1][1]] != 0:
                raise DERError('bad key BIT STRING')
            kb = der[sp[1][1] + 1:sp[1][2]]
            ktag, ks, ke, _ = tlv(kb, 0)
            if ktag != 0x30 or ke != len(kb):
                raise DERError('bad RSA key')
            rk = kids(kb, ks, ke)
            if len(rk) != 2:
                raise DERError('bad RSA key')
            self.n = der_int(kb, rk[0])
            self.e = der_int(kb, rk[1])
            if self.n <= 0 or self.e <= 0:
                raise DERError('bad RSA key')

        self.bc_present = False
        self.bc_ca = False
        self.ku = None
        self.skid = None
        self.akid_keyid = None
        self.akid_serial = None
        self.akid_dirnames = None
        self.proxy = False
        seen = set()
        for x in f[i + 6:]:
            if x[0] != 0xa3:
                continue
            outer = kids(der, x[1], x[2])
            if len(outer) != 1 or outer[0][0] != 0x30:
                raise DERError('bad extensions')
            for ext in kids(der, outer[0][1], outer[0][2]):
                parts = kids(der, ext[1], ext[2])
                if len(parts) not in (2, 3) or parts[0][0] != 0x06 or parts[-1][0] != 0x04:
                    raise DERError('bad extension')
                oid = oid_text(der[parts[0][1]:parts[0][2]])
                if oid in seen:
                    raise DERError('duplicate extension')
                seen.add(oid)
                val = der[parts[-1][1]:parts[-1][2]]
                self._extension(oid, val)

    def _extension(self, oid, val):
        if oid == EXT_BASIC_CONSTRAINTS:
            t, s, e, _ = tlv(val, 0)
            if t != 0x30 or e != len(val):
                raise DERError('bad basicConstraints')
            self.bc_present = True
            c = kids(val, s, e)
            if c and c[0][0] == 0x01:
                if c[0][2] - c[0][1] != 1:
                    raise DERError('bad BOOLEAN')
                self.bc_ca = val[c[0][1]] != 0
        elif oid == EXT_KEY_USAGE:
            t, s, e, _ = tlv(val, 0)
            if t != 0x03 or e != len(val) or e - s < 1:
                raise DERError('bad keyUsage')
            bits = val[s + 1:e]
            self.ku = int.from_bytes((bits + b'\0\0')[:2], 'big')
        elif oid == EXT_SUBJECT_KEY_ID:
            t, s, e, _ = tlv(val, 0)
            if t != 0x04 or e != len(val):
                raise DERError('bad subjectKeyIdentifier')
            self.skid = val[s:e]
        elif oid == EXT_AUTHORITY_KEY_ID:
            t, s, e, _ = tlv(val, 0)
            if t != 0x30 or e != len(val):
                raise DERError('bad authorityKeyIdentifier')
            for k in kids(val, s, e):
                if k[0] == 0x80:
                    self.akid_keyid = val[k[1]:k[2]]
                elif k[0] == 0x82:
                    self.akid_serial = int.from_bytes(val[k[1]:k[2]], 'big', signed=True)
                elif k[0] == 0xa1:
                    self.akid_dirnames = [val[g[1]:g[2]] for g in kids(val, k[1], k[2]) if g[0] == 0xa4]
        elif oid == EXT_PROXY_CERT_INFO:
            self.proxy = True

    # keyUsage bits as OpenSSL numbers them: digitalSignature 0x80, keyCertSign 0x04 of the first byte
    def ku_allows(self, first_byte_bit):
        return self.ku is None or bool((self.ku >> 8) & first_byte_bit)

    @property
    def ca(self):
        """X509_check_ca() == 1, which is what node's x509.ca reports."""
        return self.ku_allows(0x04) and self.bc_present and self.bc_ca

    @property
    def rsa(self):
        return self.key_oid == RSA_ENCRYPTION

    def within(self, now):
        return self.not_before <= now <= self.not_after


def usable_rsa_key(n, e):
    """OpenSSL's limits: a modulus of at most 16384 bits, a public exponent of at most 64 bits once the
    modulus passes 3072 bits, and an odd exponent from 3 up to the modulus."""
    nb = n.bit_length()
    return nb <= 16384 and 3 <= e < n and e & 1 == 1 and not (nb > 3072 and e.bit_length() > 64)


def rsa_pkcs1_verify(n, e, hash_name, message, signature):
    if not usable_rsa_key(n, e):
        return False
    k = (n.bit_length() + 7) // 8
    if len(signature) != k:
        return False
    s = int.from_bytes(signature, 'big')
    if s >= n:
        return False
    em = pow(s, e, n).to_bytes(k, 'big')
    t = DIGEST_INFO[hash_name] + hashlib.new(hash_name, message).digest()
    if k < len(t) + 11:
        return False
    return em == b'\x00\x01' + b'\xff' * (k - len(t) - 3) + b'\x00' + t


def mgf1(seed, length, hash_name):
    out = b''
    counter = 0
    while len(out) < length:
        out += hashlib.new(hash_name, seed + counter.to_bytes(4, 'big')).digest()
        counter += 1
    return out[:length]


def rsa_pss_verify(n, e, hash_name, message, signature, salt_len):
    """RSASSA-PSS-VERIFY of RFC 8017 (section 8.1.2 with EMSA-PSS-VERIFY, 9.1.2), MGF1 with the same hash and a
    salt of exactly salt_len bytes."""
    if not usable_rsa_key(n, e):
        return False
    k = (n.bit_length() + 7) // 8
    if len(signature) != k:
        return False
    s = int.from_bytes(signature, 'big')
    if s >= n:
        return False
    m = pow(s, e, n)
    em_bits = n.bit_length() - 1
    em_len = (em_bits + 7) // 8
    if m.bit_length() > em_bits:
        return False
    em = m.to_bytes(em_len, 'big')
    h_len = hashlib.new(hash_name).digest_size
    if em_len < h_len + salt_len + 2 or em[-1] != 0xbc:
        return False
    db_len = em_len - h_len - 1
    h = em[db_len:db_len + h_len]
    db = bytearray(a ^ b for a, b in zip(em[:db_len], mgf1(h, db_len, hash_name)))
    db[0] &= 0xff >> (8 * em_len - em_bits)
    ps_len = em_len - h_len - salt_len - 2
    if any(db[:ps_len]) or db[ps_len] != 1:
        return False
    salt = bytes(db[db_len - salt_len:]) if salt_len else b''
    return hashlib.new(hash_name, b'\0' * 8 + hashlib.new(hash_name, message).digest() + salt).digest() == h


def issued(child, parent):
    """X509_check_issued(parent, child) == X509_V_OK, with the names compared byte for byte."""
    if child.issuer_name != parent.subject_name:
        return False
    if child.akid_keyid is not None and parent.skid is not None and child.akid_keyid != parent.skid:
        return False
    if child.akid_serial is not None and child.akid_serial != parent.serial:
        return False
    if child.akid_dirnames:
        if child.akid_dirnames[0] != parent.issuer_name:
            return False
    if not parent.rsa or child.signature_algorithm not in CERT_SIGNATURE_ALGORITHMS:
        return False
    if child.proxy:
        return parent.ku_allows(0x80)
    return parent.ku_allows(0x04)


def signed_by(child, parent):
    if child.signature_algorithm not in CERT_SIGNATURE_ALGORITHMS or not parent.rsa:
        return False
    if not issued(child, parent) or child.outer_alg != child.inner_alg:
        return False
    return rsa_pkcs1_verify(parent.n, parent.e, CERT_SIGNATURE_ALGORITHMS[child.signature_algorithm],
                            child.tbs, child.signature)


def rsa_big_enough(c):
    return c.rsa and c.n.bit_length() >= MIN_RSA_BITS and usable_rsa_key(c.n, c.e)


def pem_to_der(pem):
    if isinstance(pem, bytes):
        if b'-----BEGIN CERTIFICATE-----' not in pem:
            return pem
        pem = pem.decode('ascii')
    m = re.search(r'-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----', pem)
    if not m:
        raise ValueError('no certificate in the PEM text')
    return base64.b64decode(''.join(m.group(1).split()), validate=True)


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _utc(now):
    if isinstance(now, datetime):
        return now
    return datetime.fromtimestamp(now, tz=timezone.utc)


def _x5c_chain(x5c, root, now, errors):
    """The certificates of x5c (base64 DER, the signer's first), checked as a chain that ends at root, at time
    now. What fails is appended to errors; returns the certificates, none when x5c cannot be read."""
    if not isinstance(x5c, list) or len(x5c) == 0:
        errors.append('no_x5c')
        return []
    certs = []
    try:
        for b in x5c:
            if not isinstance(b, str) or not B64.fullmatch(b):
                raise ValueError('x5c entry is not base64')
            certs.append(Cert(node_b64(b, False)))
    except Exception:  # noqa: BLE001
        errors.append('x5c_unparsable')
        return []
    for i in range(len(certs) - 1):
        if not signed_by(certs[i], certs[i + 1]):
            errors.append('chain_broken_at_%d' % i)
    last = certs[-1]
    last_is_root = last.der == root.der
    if not last_is_root and not signed_by(last, root):
        errors.append('untrusted_root')
    if not signed_by(root, root):
        errors.append('pinned_root_not_self_signed')
    chain = certs if last_is_root else certs + [root]
    for c in chain:
        if not c.within(now):
            errors.append('certificate_out_of_time')
    for i in range(1, len(certs)):
        if not certs[i].ca:
            errors.append('issuer_not_a_ca_at_%d' % i)
    for c in chain:
        if c.signature_algorithm not in CERT_SIGNATURE_ALGORITHMS:
            errors.append('signature_algorithm_not_allowed')
        if not rsa_big_enough(c):
            errors.append('key_not_rsa_2048')
    if certs[0].ca:
        errors.append('leaf_is_a_ca')
    if not certs[0].rsa:
        errors.append('leaf_key_not_rsa')
    return certs


def _time_errors(payload, now, skew_seconds, errors):
    now_s = math.floor(now.timestamp())
    exp, nbf, iat = payload.get('exp'), payload.get('nbf'), payload.get('iat')
    if not _num(exp):
        errors.append('no_exp')
    elif now_s > exp + skew_seconds:
        errors.append('expired')
    if _num(nbf) and now_s + skew_seconds < nbf:
        errors.append('not_yet_valid')
    if _num(iat) and iat > now_s + skew_seconds:
        errors.append('issued_in_the_future')


def verify_token(token, root_pem, now=None, skew_seconds=60):
    if not root_pem:
        raise ValueError('verify_token needs the pinned root certificate (root_pem)')
    now = _utc(time.time() if now is None else now)
    errors = []
    try:
        header, payload, signature, signing_input = decode_token(token)
    except Exception as e:  # noqa: BLE001 - any failure to decode is one answer
        return {'ok': False, 'errors': ['undecodable'], 'detail': str(e)}
    if header.get('alg') != 'RS256':
        errors.append('alg_not_rs256')
    root = Cert(pem_to_der(root_pem))
    certs = _x5c_chain(header.get('x5c'), root, now, errors)
    if certs:
        leaf = certs[0]
        if not (leaf.rsa and rsa_pkcs1_verify(leaf.n, leaf.e, 'sha256', signing_input, signature)):
            errors.append('bad_signature')
    _time_errors(payload, now, skew_seconds, errors)
    if payload.get('iss') != ISSUER:
        errors.append('wrong_issuer')
    return {'ok': not errors, 'errors': list(dict.fromkeys(errors)), 'header': header, 'payload': payload}


def verify_ita_token(token, x5c, root_pem, now, issuer, skew_seconds=60):
    """Intel Trust Authority's token, at time now: signed (PS384, or RS256) by the first certificate of x5c, the
    certificates Intel serves for its key, which the record keeps beside the token; the token's kid names that
    certificate (its SHA-384 in hex, a dot and alg); the chain ends at the pinned root; times as Google's; iss
    the given issuer."""
    if not root_pem:
        raise ValueError('verify_ita_token needs the pinned root certificate (root_pem)')
    now = _utc(now)
    errors = []
    try:
        header, payload, signature, signing_input = decode_token(token)
    except Exception as e:  # noqa: BLE001
        return {'ok': False, 'errors': ['undecodable'], 'detail': str(e)}
    alg = header.get('alg')
    if not (isinstance(alg, str) and alg in ITA_ALGS):
        errors.append('alg_not_allowed')
    root = Cert(pem_to_der(root_pem))
    certs = _x5c_chain(x5c, root, now, errors)
    if certs:
        leaf = certs[0]
        kid = header.get('kid')
        if not (isinstance(kid, str) and isinstance(alg, str) and kid == hashlib.sha384(leaf.der).hexdigest() + '.' + alg):
            errors.append('kid_does_not_name_the_certificate')
        if alg == 'PS384':
            good = leaf.rsa and rsa_pss_verify(leaf.n, leaf.e, 'sha384', signing_input, signature, PSS_SALT_LEN)
        elif alg == 'RS256':
            good = leaf.rsa and rsa_pkcs1_verify(leaf.n, leaf.e, 'sha256', signing_input, signature)
        else:
            good = False
        if not good:
            errors.append('bad_signature')
    _time_errors(payload, now, skew_seconds, errors)
    if not isinstance(issuer, str) or payload.get('iss') != issuer:
        errors.append('wrong_issuer')
    return {'ok': not errors, 'errors': list(dict.fromkeys(errors)), 'header': header, 'payload': payload}


def _field(o, k):
    return o.get(k) if isinstance(o, dict) else None


def summary(p):
    sub = _field(p, 'submods')
    return {
        'iss': _field(p, 'iss'),
        'aud': _field(p, 'aud'),
        'iat': _field(p, 'iat'),
        'exp': _field(p, 'exp'),
        'eat_nonce': _field(p, 'eat_nonce'),
        'hwmodel': _field(p, 'hwmodel'),
        'swname': _field(p, 'swname'),
        'dbgstat': _field(p, 'dbgstat'),
        'image_digest': _field(_field(sub, 'container'), 'image_digest'),
        'support_attributes': _field(_field(sub, 'confidential_space'), 'support_attributes'),
    }


ATTESTATION_TYPES = ('gcp', 'ita')
ENCLAVE_KIND = 'gcp-confidential-space'
# An attestor whose boot has Intel Trust Authority as its one verifier (the Confidential Space launcher makes one
# verifier client per boot, so such a boot has no token from Google): the entry's root is Intel's, it names the
# issuer, and a record from it carries {"type": "ita", "report": <Intel's token>, "x5c": [...]}.
ITA_ENCLAVE_KIND = 'gcp-confidential-space-ita'
ITA_HARDWARE = ('INTEL_TDX',)  # the hwmodel Intel's tokens give for the same hardware Google's call GCP_INTEL_TDX
SIGNER = re.compile(r'0x[0-9a-f]{40}')


def _claim_errors(s, signer, entry):
    errors = []
    audience = entry['audience'] if isinstance(entry.get('audience'), str) else RECLAIM_AUDIENCE
    auds = s['aud'] if isinstance(s['aud'], list) else [s['aud']]
    if not any(isinstance(a, str) and a == audience for a in auds):
        errors.append('wrong_audience')
    n = s['eat_nonce']
    nonces = n if isinstance(n, list) else ([n] if isinstance(n, str) else [])
    want = 'attestor_public_key:' + signer.lower()
    if not any(isinstance(x, str) and x.lower() == want for x in nonces):
        errors.append('nonce_does_not_name_the_signer')
    if s['swname'] != 'CONFIDENTIAL_SPACE':
        errors.append('not_confidential_space')
    if s['dbgstat'] != 'disabled-since-boot':
        errors.append('debugging_not_disabled')
    hardware = entry['hardware'] if isinstance(entry.get('hardware'), list) else list(HARDWARE)
    if not any(isinstance(s['hwmodel'], str) and s['hwmodel'] == h for h in hardware):
        errors.append('unknown_hardware')
    attrs = s['support_attributes']
    if not isinstance(attrs, list) or not any(isinstance(a, str) and a == 'STABLE' for a in attrs):
        errors.append('not_the_stable_production_image')
    digests = entry['image_digests'] if isinstance(entry.get('image_digests'), list) else []
    if not isinstance(s['image_digest'], str) or s['image_digest'] not in [d for d in digests if isinstance(d, str)]:
        errors.append('image_not_allowed')
    return errors


def check_token(token, signer, entry, at):
    """One token for one signer under one enclave entry, at time `at` (seconds since 1970): {ok, errors,
    claims}, the errors in the order js/enclave.js gives them."""
    v = verify_token(token, entry['root_pem'], now=at)
    s = summary(v.get('payload') or {})
    errors = list(v['errors']) + _claim_errors(s, signer, entry)
    return {'ok': not errors, 'errors': list(dict.fromkeys(errors)), 'claims': s}


def check_ita(ita, signer, entry):
    """Intel Trust Authority's token of a record ({report, x5c}) for its signer, under an entry that names Intel's
    root (entry["ita"]: root_pem, root_sha256, issuer), at the time Intel issued it (its iat): {ok, errors,
    claims}, every error starting ita_."""
    spec = entry.get('ita')
    if not isinstance(spec, dict) or not isinstance(spec.get('root_pem'), str):
        return {'ok': False, 'errors': ['ita_root_unreadable']}
    if ita is None:
        return {'ok': False, 'errors': ['ita_missing']}
    if not isinstance(ita, dict) or not isinstance(ita.get('report'), str) or not isinstance(ita.get('x5c'), list):
        return {'ok': False, 'errors': ['ita_shape']}
    try:
        if isinstance(spec.get('root_sha256'), str) and root_sha256(spec['root_pem']) != spec['root_sha256']:
            return {'ok': False, 'errors': ['ita_root_not_the_pinned_one']}
        at = token_time(ita['report'])
        v = verify_ita_token(ita['report'], ita['x5c'], spec['root_pem'], 0 if at is None else at, spec.get('issuer'))
    except Exception:  # noqa: BLE001 - a root that cannot be read is one answer
        return {'ok': False, 'errors': ['ita_root_unreadable']}
    s = summary(v.get('payload') or {})
    errors = list(v['errors']) + _claim_errors(s, signer, entry) + ([] if at is not None else ['no_iat'])
    return {'ok': not errors, 'errors': ['ita_' + x for x in dict.fromkeys(errors)], 'claims': s}


def root_sha256(root_pem):
    return hashlib.sha256(pem_to_der(root_pem)).hexdigest()


MAX_TIME = 253402300799  # 9999-12-31T23:59:59Z


def token_time(token):
    """The token's iat when it is a number from 0 to MAX_TIME, else None."""
    try:
        iat = decode_token(token)[1].get('iat')
    except Exception:  # noqa: BLE001
        return None
    return iat if _num(iat) and 0 <= iat <= MAX_TIME else None


def check_record_attestation(attestation, signer, enclaves):
    """A record's attestation for its signer: {ok, why, errors}. The token is checked at the time Google
    issued it (iat): the record's own timestampS is the caller's word (section 8), and the key the token names
    never leaves the enclave, so a token that names it shows where every signature by it was made. `enclaves`
    are the entries of witness/attestors.json with the root as PEM text in root_pem."""
    if (not isinstance(attestation, dict) or not isinstance(attestation.get('type'), str)
            or not isinstance(attestation.get('report'), str)):
        return {'ok': False, 'why': 'the attestation is not {type, report}', 'errors': ['attestation_shape']}
    if attestation['type'] not in ATTESTATION_TYPES:
        return {'ok': False, 'why': 'an attestation of type %s, which this checker does not read' % json.dumps(attestation['type']),
                'errors': ['attestation_type']}
    if attestation['type'] == 'ita' and not isinstance(attestation.get('x5c'), list):
        return {'ok': False, 'why': 'an attestation of type "ita" is not {type, report, x5c}', 'errors': ['attestation_shape']}
    if not isinstance(signer, str) or not SIGNER.fullmatch(signer):
        return {'ok': False, 'why': 'no signer to attest', 'errors': ['no_signer']}
    first = None
    if attestation['type'] == 'ita':
        # Intel's token alone: only an entry of the Intel kind admits it, and such an entry admits nothing else.
        for e in enclaves or ():
            if not isinstance(e, dict) or e.get('kind') != ITA_ENCLAVE_KIND or not isinstance(e.get('root_pem'), str):
                continue
            spec = dict(e, ita={'root_pem': e['root_pem'], 'root_sha256': e.get('root_sha256'), 'issuer': e.get('issuer')})
            if not isinstance(e.get('hardware'), list):
                spec['hardware'] = list(ITA_HARDWARE)
            r = check_ita({'report': attestation['report'], 'x5c': attestation['x5c']}, signer, spec)
            if r['ok']:
                c = r['claims']
                return {'ok': True, 'why': 'attested: image %s on %s, debugging %s, by a token Intel Trust Authority issued at %d' % (
                    c['image_digest'], c['hwmodel'], c['dbgstat'], c['iat']), 'errors': []}
            if first is None:
                first = r['errors']
        if first is None:
            return {'ok': False, 'why': 'no enclave is listed to check it against', 'errors': ['no_enclave']}
        return {'ok': False, 'why': 'attestation refused: ' + ', '.join(first), 'errors': first}
    for e in enclaves or ():
        if not isinstance(e, dict) or e.get('kind') != ENCLAVE_KIND or not isinstance(e.get('root_pem'), str):
            continue
        try:
            if isinstance(e.get('root_sha256'), str) and root_sha256(e['root_pem']) != e['root_sha256']:
                r = {'ok': False, 'errors': ['root_not_the_pinned_one']}
            else:
                at = token_time(attestation['report'])
                r = check_token(attestation['report'], signer, e, 0 if at is None else at)
                if at is None:
                    r = {'ok': False, 'errors': list(dict.fromkeys(r['errors'] + ['no_iat'])), 'claims': r['claims']}
        except Exception:  # noqa: BLE001 - a root that cannot be read is one answer
            r = {'ok': False, 'errors': ['root_unreadable']}
        if 'ita' in e:
            ri = check_ita(attestation.get('ita'), signer, e)
            r = dict(r, ok=r['ok'] and ri['ok'], errors=list(dict.fromkeys(r['errors'] + ri['errors'])), ita=ri.get('claims'))
        if r['ok']:
            c = r['claims']
            why = 'attested: image %s on %s, debugging %s, by a token Google issued at %d' % (
                c['image_digest'], c['hwmodel'], c['dbgstat'], c['iat'])
            if r.get('ita') is not None:
                why += ' and one Intel Trust Authority issued at %d' % r['ita']['iat']
            return {'ok': True, 'why': why, 'errors': []}
        if first is None:
            first = r['errors']
    if first is None:
        return {'ok': False, 'why': 'no enclave is listed to check it against', 'errors': ['no_enclave']}
    return {'ok': False, 'why': 'attestation refused: ' + ', '.join(first), 'errors': first}


def load_enclaves(attestors_path):
    """The enclave entries of an attestors file, each with its root certificate read as PEM text (root_pem) from
    the file its "root" names, next to the attestors file, and so for Intel's root when the entry names one
    (its "ita"). A root that is not the certificate root_sha256 names is refused."""
    with open(attestors_path, 'r', encoding='utf-8') as f:
        doc = json.load(f)
    out = []
    for e in doc.get('enclaves', []):
        e = dict(e)
        with open(os_path_join(os_path_dirname(attestors_path), e['root']), 'r', encoding='ascii') as f:
            e['root_pem'] = f.read()
        if root_sha256(e['root_pem']) != e['root_sha256']:
            raise ValueError('%s is not the certificate root_sha256 names' % e['root'])
        if isinstance(e.get('ita'), dict):
            ita = dict(e['ita'])
            with open(os_path_join(os_path_dirname(attestors_path), ita['root']), 'r', encoding='ascii') as f:
                ita['root_pem'] = f.read()
            if root_sha256(ita['root_pem']) != ita['root_sha256']:
                raise ValueError('%s is not the certificate root_sha256 names' % ita['root'])
            e['ita'] = ita
        out.append(e)
    return out


def check_root(data):
    c = Cert(pem_to_der(data))
    return {
        'der_sha256': hashlib.sha256(c.der).hexdigest(),
        'der_sha1': hashlib.sha1(c.der).hexdigest(),
        'self_signed': signed_by(c, c),
        'ca': c.ca,
        'rsa_bits': c.n.bit_length() if c.rsa else None,
        'not_before': c.not_before.isoformat(),
        'not_after': c.not_after.isoformat(),
    }


def main(argv):
    """python3 python/yoriai_enclave.py root FILE: a root certificate's fingerprints and whether it signs itself."""
    if len(argv) == 2 and argv[0] == 'root':
        print(json.dumps(check_root(open(argv[1], 'rb').read()), indent=1))
        return 0
    print(main.__doc__)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

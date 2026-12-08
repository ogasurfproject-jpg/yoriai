#!/usr/bin/env python3
"""YORIAI lab: check a Google Confidential Space attestation token (token_type PKI), and the rule
that ties one to an attestor's signature.

The same checker as cs_token.mjs, written in Python with the standard library only: no OpenSSL, no
cryptography package. It reads the certificates' DER itself and checks RSA PKCS#1 v1.5 signatures
with integer arithmetic. The lab runs both checkers on the same tokens and requires the same answer,
error for error (--vectors).

What it requires of a token, as cs_token.mjs does:
  - a compact JWS whose header and payload are JSON objects, signed RS256 by the first certificate of
    the x5c header (an RSA key);
  - each certificate issued and signed by the next one: issuer name equal to the next subject name
    byte for byte, matching key identifiers, the issuer allowed to sign certificates (keyUsage), an
    RSA PKCS#1 v1.5 signature over SHA-256, SHA-384 or SHA-512;
  - the chain ending at the pinned root (the last x5c entry is the root, or is issued and signed by
    it), the root signed by itself;
  - every certificate within its time, every issuer a CA, the leaf not a CA, every key RSA of 2048
    bits or more;
  - exp present and not past, nbf and iat not in the future (60 s of skew), iss Google's.
And of a claim's attestation: the audience, a nonce naming the address that signed the claim, the
Confidential Space image (swname), debugging off since boot, known confidential hardware, the STABLE
support attribute, and an image digest the caller allows.

  python3 -I cs_token.py --vectors FILE
      run every case in FILE (written by run_lab.mjs) and compare with the JS answers
  python3 -I cs_token.py --root FILE
      check a root certificate (PEM or DER) and print its fingerprints
  python3 -I cs_token.py --token FILE --address 0x... --root FILE --image-digest sha256:... [--now EPOCH]
      check one token
"""

import base64
import hashlib
import json
import math
import re
import sys
import time
from datetime import datetime, timezone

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
    certs = []
    x5c = header.get('x5c')
    if not isinstance(x5c, list) or len(x5c) == 0:
        errors.append('no_x5c')
    else:
        try:
            for b in x5c:
                if not isinstance(b, str) or not B64.fullmatch(b):
                    raise ValueError('x5c entry is not base64')
                certs.append(Cert(node_b64(b, False)))
        except Exception:  # noqa: BLE001
            errors.append('x5c_unparsable')
            certs = []

    if certs:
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
        leaf = certs[0]
        if leaf.ca:
            errors.append('leaf_is_a_ca')
        if not leaf.rsa:
            errors.append('leaf_key_not_rsa')
        good = leaf.rsa and rsa_pkcs1_verify(leaf.n, leaf.e, 'sha256', signing_input, signature)
        if not good:
            errors.append('bad_signature')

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
    if payload.get('iss') != ISSUER:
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


def check_claim_attestation(report, attestor_address, root_pem, image_digests, audience=RECLAIM_AUDIENCE, now=None):
    if report is None or len(report) == 0:
        return {'ok': False, 'errors': ['no_attestation']}
    if not isinstance(attestor_address, str) or not ADDRESS.fullmatch(attestor_address):
        return {'ok': False, 'errors': ['no_signer_address']}
    v = verify_token(report, root_pem, now=now)
    errors = list(v['errors'])
    s = summary(v.get('payload') or {})

    auds = s['aud'] if isinstance(s['aud'], list) else [s['aud']]
    if not any(isinstance(a, str) and a == audience for a in auds):
        errors.append('wrong_audience')

    n = s['eat_nonce']
    nonces = n if isinstance(n, list) else ([n] if isinstance(n, str) else [])
    want = 'attestor_public_key:' + attestor_address.lower()
    if not any(isinstance(x, str) and x.lower() == want for x in nonces):
        errors.append('nonce_does_not_name_the_signer')

    if s['swname'] != 'CONFIDENTIAL_SPACE':
        errors.append('not_confidential_space')
    if s['dbgstat'] != 'disabled-since-boot':
        errors.append('debugging_not_disabled')
    if not any(isinstance(s['hwmodel'], str) and s['hwmodel'] == h for h in HARDWARE):
        errors.append('unknown_hardware')
    attrs = s['support_attributes']
    if not isinstance(attrs, list) or 'STABLE' not in [a for a in attrs if isinstance(a, str)]:
        errors.append('not_the_stable_production_image')
    digest = s['image_digest']
    if not isinstance(image_digests, list) or not isinstance(digest, str) or digest not in image_digests:
        errors.append('image_not_allowed')

    return {'ok': not errors, 'errors': list(dict.fromkeys(errors)), 'claims': s}


# ---------- command line ----------

def check_root(data):
    c = Cert(pem_to_der(data))
    out = {
        'der_sha256': hashlib.sha256(c.der).hexdigest(),
        'der_sha1': hashlib.sha1(c.der).hexdigest(),
        'self_signed': signed_by(c, c),
        'ca': c.ca,
        'rsa_bits': c.n.bit_length() if c.rsa else None,
        'not_before': c.not_before.isoformat(),
        'not_after': c.not_after.isoformat(),
    }
    return out


def run_vectors(path):
    v = json.load(open(path, encoding='utf-8'))
    root_pem = v['root_pem']
    diffs = 0
    for case in v['cases']:
        report = case.get('report_b64')
        report = None if report is None else base64.b64decode(report)
        now = case.get('now_ms', v['now_ms']) / 1000
        got = check_claim_attestation(report, case['attestor_address'], case.get('root_pem', root_pem),
                                      case.get('image_digests', v['image_digests']), now=now)
        want = case['js']
        same = got['ok'] == want['ok'] and got['errors'] == want['errors']
        if not same:
            diffs += 1
        print(('ok   ' if same else 'DIFF ') + case['name'] +
              ('' if same else '  js=' + json.dumps(want) + ' py=' + json.dumps({'ok': got['ok'], 'errors': got['errors']})))
    g = v.get('google_root')
    root_ok = True
    if g:
        r = check_root(g['pem'])
        root_ok = (r['der_sha256'] == g['der_sha256'] and r['der_sha1'] == g['der_sha1'] and r['self_signed']
                   and r['ca'] and r['rsa_bits'] == 4096)
        print(('ok   ' if root_ok else 'FAIL ') + 'Google root: ' + json.dumps(r))
    n = len(v['cases'])
    if diffs == 0 and root_ok:
        print('PY_CS_TOKEN_PARITY_OK %d' % n)
        return 0
    print('PY_CS_TOKEN_PARITY_FAILED %d of %d%s' % (diffs, n, '' if root_ok else ', Google root'))
    return 1


def main(argv):
    def arg(name):
        if name not in argv or argv.index(name) + 1 >= len(argv):
            raise SystemExit('missing ' + name)
        return argv[argv.index(name) + 1]

    if '--vectors' in argv:
        return run_vectors(arg('--vectors'))
    if '--token' in argv:
        token = open(arg('--token'), 'rb').read().strip()
        root = open(arg('--root'), 'rb').read()
        now = float(arg('--now')) if '--now' in argv else None
        r = check_claim_attestation(token, arg('--address'), root, [arg('--image-digest')], now=now)
        print(json.dumps({'ok': r['ok'], 'errors': r['errors'], 'claims': r.get('claims')}, indent=1, default=str))
        return 0 if r['ok'] else 1
    if '--root' in argv:
        print(json.dumps(check_root(open(arg('--root'), 'rb').read()), indent=1))
        return 0
    print(__doc__)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

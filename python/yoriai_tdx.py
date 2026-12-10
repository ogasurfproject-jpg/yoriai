#!/usr/bin/env python3
"""YORIAI: raw Intel TDX evidence checked against Intel's root (draft for WITNESS.md section 13).

Standard library only. ECDSA P-256 is written out with Python integers; SHA-2 is hashlib.

The attestor serves, at GET /tee/attestations, as "evidence", the Confidential Space launcher's protojson of
VmAttestation (go-tpm-tools agent/agent.go, AttestationEvidence):

    {"label": b64, "challenge": b64,
     "quote": {"tdxCcelQuote": {"ccelBootEventLog": b64, "celLaunchEventLog": b64, "tdQuote": b64}}}

This module checks, with nothing but the pinned Intel SGX Root CA and what Intel's PCS serves without a key:

  quote    the TD quote (v4, or v5 with a TDX 1.0 or 1.5 body) is signed by its attestation key; the QE report
           binds that key and is signed by the PCK certificate; the PCK chain ends at the pinned root; the CRLs
           (root CA CRL, PCK CRL) are Intel's, current, and list none of the chain; the TCB info and the QE
           identity are signed by Intel's TCB signing certificate under the same root, current, and say the
           platform and the quoting enclave are at an accepted TCB status (by default only UpToDate). The
           order and the rules follow google/go-tdx-guest verify.TdxQuote with collateral and revocation on.
  evidence the label is WORKLOAD_ATTESTATION; the challenge is the token's nonces joined by "\n"; the quote's
           report data is SHA-512("WORKLOAD_ATTESTATION" || SHA-512(challenge)) (go-tpm-tools computeNonce,
           extraData nil); the TD is not a debug TD; the CCEL replays to RTMR0..2 and the launcher's CEL to
           RTMR3; the CEL is read as go-tpm-tools reads it (COS events, digests checked, nothing after the
           launch separator) and its image digest is the one expected.

Every check that fails adds a reason; the answer is ok only with no reason. Python and js/yoriai_tdx.js give
the same reasons in the same order on the vectors.
"""

import base64
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from urllib.parse import unquote

# ---------------------------------------------------------------- constants

INTEL_QE_VENDOR_ID = bytes.fromhex('939a7233f79c4ca9940a0db3957f0607')
TEE_TYPE_TDX = 0x81
ATT_KEY_TYPE_ECDSA_P256 = 2
ROOT_CN = 'Intel SGX Root CA'
PCK_PLATFORM_CA_CN = 'Intel SGX PCK Platform CA'
PCK_CN = 'Intel SGX PCK Certificate'
TCB_SIGNING_CN = 'Intel SGX TCB Signing'
LABEL = b'WORKLOAD_ATTESTATION'
KERNEL_CMDLINE = b'kernel_cmdline: '
REFERENCE_FIELDS = ('mr_td', 'rtmr0', 'rtmr1', 'rtmr2')

OID_ECDSA_SHA256 = '1.2.840.10045.4.3.2'
OID_EC_PUBLIC_KEY = '1.2.840.10045.2.1'
OID_P256 = '1.2.840.10045.3.1.7'
OID_CN = '2.5.4.3'
OID_BASIC_CONSTRAINTS = '2.5.29.19'
OID_SGX = '1.2.840.113741.1.13.1'
OID_SGX_TCB = OID_SGX + '.2'
OID_SGX_PCEID = OID_SGX + '.3'
OID_SGX_FMSPC = OID_SGX + '.4'

# ---------------------------------------------------------------- P-256

P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
A = P - 3
B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296
GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5


def on_curve(x, y):
    return 0 <= x < P and 0 <= y < P and (y * y - (x * x * x + A * x + B)) % P == 0


def _jdouble(pt):
    x, y, z = pt
    if y == 0 or z == 0:
        return (0, 1, 0)
    yy = y * y % P
    s = 4 * x * yy % P
    zz = z * z % P
    m = 3 * (x - zz) * (x + zz) % P  # a = -3
    x3 = (m * m - 2 * s) % P
    y3 = (m * (s - x3) - 8 * yy * yy) % P
    z3 = 2 * y * z % P
    return (x3, y3, z3)


def _jadd(p1, p2):
    x1, y1, z1 = p1
    x2, y2, z2 = p2
    if z1 == 0:
        return p2
    if z2 == 0:
        return p1
    z1z1 = z1 * z1 % P
    z2z2 = z2 * z2 % P
    u1 = x1 * z2z2 % P
    u2 = x2 * z1z1 % P
    s1 = y1 * z2 * z2z2 % P
    s2 = y2 * z1 * z1z1 % P
    if u1 == u2:
        if s1 != s2:
            return (0, 1, 0)
        return _jdouble(p1)
    h = (u2 - u1) % P
    r = (s2 - s1) % P
    hh = h * h % P
    hhh = h * hh % P
    v = u1 * hh % P
    x3 = (r * r - hhh - 2 * v) % P
    y3 = (r * (v - x3) - s1 * hhh) % P
    z3 = h * z1 * z2 % P
    return (x3, y3, z3)


def _jmul2(k1, p1, k2, p2):
    """k1*p1 + k2*p2 (Shamir's trick), Jacobian in, Jacobian out."""
    both = _jadd(p1, p2)
    acc = (0, 1, 0)
    for i in range(max(k1.bit_length(), k2.bit_length()) - 1, -1, -1):
        acc = _jdouble(acc)
        b1 = (k1 >> i) & 1
        b2 = (k2 >> i) & 1
        if b1 and b2:
            acc = _jadd(acc, both)
        elif b1:
            acc = _jadd(acc, p1)
        elif b2:
            acc = _jadd(acc, p2)
    return acc


def ecdsa_p256_verify(qx, qy, digest, r, s):
    """ECDSA verification (FIPS 186-5 6.4.2) on P-256 for a 32-byte digest."""
    if not on_curve(qx, qy) or (qx == 0 and qy == 0):
        return False
    if not (1 <= r < N and 1 <= s < N):
        return False
    e = int.from_bytes(digest, 'big')
    w = pow(s, -1, N)
    u1 = e * w % N
    u2 = r * w % N
    x, _y, z = _jmul2(u1, (GX, GY, 1), u2, (qx, qy, 1))
    if z == 0:
        return False
    zi = pow(z, -1, P)
    ax = x * zi * zi % P
    return ax % N == r


def verify_raw_sig(pub64, message, sig64):
    """pub64 = x||y (32+32), sig64 = r||s (32+32), ECDSA over SHA-256(message)."""
    if len(pub64) != 64 or len(sig64) != 64:
        return False
    return ecdsa_p256_verify(int.from_bytes(pub64[:32], 'big'), int.from_bytes(pub64[32:], 'big'),
                             hashlib.sha256(message).digest(),
                             int.from_bytes(sig64[:32], 'big'), int.from_bytes(sig64[32:], 'big'))


# ---------------------------------------------------------------- DER

class DerError(ValueError):
    pass


def tlv(b, off):
    """(tag, content start, end, header start), definite minimal lengths only."""
    if off + 2 > len(b):
        raise DerError('short')
    tag = b[off]
    if tag & 0x1f == 0x1f:
        raise DerError('high tag number')
    n = b[off + 1]
    start = off + 2
    if n & 0x80:
        k = n & 0x7f
        if k == 0 or k > 4 or start + k > len(b):
            raise DerError('bad length')
        n = int.from_bytes(b[start:start + k], 'big')
        if n < 0x80 or b[start] == 0:
            raise DerError('length not minimal')
        start += k
    end = start + n
    if end > len(b):
        raise DerError('past the end')
    return (tag, start, end, off)


def kids(b, start, end):
    out = []
    p = start
    while p < end:
        item = tlv(b, p)
        if item[2] > end:
            raise DerError('child past its parent')
        out.append(item)
        p = item[2]
    return out


def expect(item, tag):
    if item[0] != tag:
        raise DerError('tag %02x, expected %02x' % (item[0], tag))
    return item


def oid_text(c):
    if not c or c[-1] & 0x80:
        raise DerError('bad OID')
    out = []
    v = 0
    for x in c:
        v = (v << 7) | (x & 0x7f)
        if not x & 0x80:
            if not out:
                first = 0 if v < 40 else (1 if v < 80 else 2)
                out += [first, v - first * 40]
            else:
                out.append(v)
            v = 0
    return '.'.join(str(x) for x in out)


def oid_at(b, item):
    return oid_text(b[expect(item, 0x06)[1]:item[2]])


def der_uint(b, item):
    tag, s, e, _ = item
    if tag != 0x02 or s == e:
        raise DerError('not an INTEGER')
    if e - s > 1 and ((b[s] == 0 and not b[s + 1] & 0x80) or (b[s] == 0xff and b[s + 1] & 0x80)):
        raise DerError('INTEGER not minimal')
    if b[s] & 0x80:
        raise DerError('negative INTEGER')
    return int.from_bytes(b[s:e], 'big')


def der_time(b, item):
    tag, s, e, _ = item
    t = b[s:e].decode('ascii')
    if tag == 0x17 and re.fullmatch(r'\d{12}Z', t):
        y = int(t[:2])
        y += 2000 if y < 50 else 1900
        rest = t[2:]
    elif tag == 0x18 and re.fullmatch(r'\d{14}Z', t):
        y = int(t[:4])
        rest = t[4:]
    else:
        raise DerError('bad time')
    dt = datetime(y, int(rest[0:2]), int(rest[2:4]), int(rest[4:6]), int(rest[6:8]), int(rest[8:10]),
                  tzinfo=timezone.utc)
    return int(dt.timestamp())


def ecdsa_der_sig(b):
    """DER ECDSA-Sig-Value to (r, s)."""
    seq = expect(tlv(b, 0), 0x30)
    if seq[2] != len(b):
        raise DerError('trailing bytes after signature')
    parts = kids(b, seq[1], seq[2])
    if len(parts) != 2:
        raise DerError('signature not two INTEGERs')
    return der_uint(b, parts[0]), der_uint(b, parts[1])


def _name_cn(b, item):
    """The commonName of a Name (one, as UTF8String/PrintableString)."""
    cns = []
    for rdn in kids(b, item[1], item[2]):
        expect(rdn, 0x31)
        for atv in kids(b, rdn[1], rdn[2]):
            expect(atv, 0x30)
            k = kids(b, atv[1], atv[2])
            if len(k) != 2:
                raise DerError('bad attribute')
            if oid_at(b, k[0]) == OID_CN:
                cns.append(b[k[1][1]:k[1][2]].decode('utf-8'))
    if len(cns) != 1:
        raise DerError('not one commonName')
    return cns[0]


class Cert:
    def __init__(self, der):
        self.der = bytes(der)
        b = self.der
        top = expect(tlv(b, 0), 0x30)
        if top[2] != len(b):
            raise DerError('trailing bytes after certificate')
        parts = kids(b, top[1], top[2])
        if len(parts) != 3:
            raise DerError('certificate not three parts')
        tbs, alg, sig = parts
        expect(tbs, 0x30)
        self.tbs = b[tbs[3]:tbs[2]]
        self.sig_alg = self._alg(b, alg)
        expect(sig, 0x03)
        if b[sig[1]] != 0:
            raise DerError('unused bits in signature')
        self.sig = ecdsa_der_sig(b[sig[1] + 1:sig[2]])
        t = kids(b, tbs[1], tbs[2])
        i = 0
        self.version = 1
        if t[0][0] == 0xa0:
            v = kids(b, t[0][1], t[0][2])
            if len(v) != 1:
                raise DerError('bad version')
            self.version = der_uint(b, v[0]) + 1
            i = 1
        self.serial = der_uint(b, t[i])
        if self._alg(b, t[i + 1]) != self.sig_alg:
            raise DerError('inner and outer algorithms differ')
        self.issuer = b[t[i + 2][3]:t[i + 2][2]]
        self.issuer_cn = _name_cn(b, expect(t[i + 2], 0x30))
        val = kids(b, *expect(t[i + 3], 0x30)[1:3])
        if len(val) != 2:
            raise DerError('bad validity')
        self.not_before = der_time(b, val[0])
        self.not_after = der_time(b, val[1])
        self.subject = b[t[i + 4][3]:t[i + 4][2]]
        self.subject_cn = _name_cn(b, expect(t[i + 4], 0x30))
        spki = kids(b, *expect(t[i + 5], 0x30)[1:3])
        if len(spki) != 2:
            raise DerError('bad key info')
        kalg = kids(b, *expect(spki[0], 0x30)[1:3])
        self.key_alg = oid_at(b, kalg[0])
        self.curve = oid_text(b[kalg[1][1]:kalg[1][2]]) if len(kalg) == 2 and kalg[1][0] == 0x06 else None
        expect(spki[1], 0x03)
        pt = b[spki[1][1]:spki[1][2]]
        if len(pt) != 66 or pt[0] != 0 or pt[1] != 4:
            raise DerError('not an uncompressed P-256 point')
        self.pub = pt[2:]
        self.ext = {}
        self.is_ca = False
        for extra in t[i + 6:]:
            if extra[0] != 0xa3:
                continue
            exts = kids(b, *expect(kids(b, extra[1], extra[2])[0], 0x30)[1:3])
            for ex in exts:
                k = kids(b, ex[1], ex[2])
                oid = oid_at(b, k[0])
                if oid in self.ext:
                    raise DerError('extension twice')
                val = k[-1]
                expect(val, 0x04)
                self.ext[oid] = b[val[1]:val[2]]
        bc = self.ext.get(OID_BASIC_CONSTRAINTS)
        if bc is not None:
            s = expect(tlv(bc, 0), 0x30)
            items = kids(bc, s[1], s[2])
            if items and items[0][0] == 0x01:
                self.is_ca = bc[items[0][1]] != 0

    @staticmethod
    def _alg(b, item):
        k = kids(b, *expect(item, 0x30)[1:3])
        return oid_at(b, k[0])


def signed_by(child_tbs, child_sig, parent_pub):
    r, s = child_sig
    return ecdsa_p256_verify(int.from_bytes(parent_pub[:32], 'big'), int.from_bytes(parent_pub[32:], 'big'),
                             hashlib.sha256(child_tbs).digest(), r, s)


class Crl:
    def __init__(self, der):
        self.der = bytes(der)
        b = self.der
        top = expect(tlv(b, 0), 0x30)
        if top[2] != len(b):
            raise DerError('trailing bytes after CRL')
        tbs, alg, sig = kids(b, top[1], top[2])
        expect(tbs, 0x30)
        self.tbs = b[tbs[3]:tbs[2]]
        self.sig_alg = Cert._alg(b, alg)
        expect(sig, 0x03)
        if b[sig[1]] != 0:
            raise DerError('unused bits in signature')
        self.sig = ecdsa_der_sig(b[sig[1] + 1:sig[2]])
        t = kids(b, tbs[1], tbs[2])
        i = 1 if t[0][0] == 0x02 else 0
        if Cert._alg(b, t[i]) != self.sig_alg:
            raise DerError('inner and outer algorithms differ')
        self.issuer = b[t[i + 1][3]:t[i + 1][2]]
        self.this_update = der_time(b, t[i + 2])
        self.next_update = None
        j = i + 3
        if j < len(t) and t[j][0] in (0x17, 0x18):
            self.next_update = der_time(b, t[j])
            j += 1
        self.revoked = []
        if j < len(t) and t[j][0] == 0x30:
            for entry in kids(b, t[j][1], t[j][2]):
                self.revoked.append(der_uint(b, kids(b, entry[1], entry[2])[0]))


PEM_BLOCK = r'-----BEGIN CERTIFICATE-----([A-Za-z0-9+/= \t\r\n]+?)-----END CERTIFICATE-----'


def pem_certs(text):
    """The DER of each CERTIFICATE block, in order; nothing but blocks and white space is allowed."""
    if not re.fullmatch(r'[ \t\r\n]*(?:' + PEM_BLOCK + r'[ \t\r\n]*)+', text):
        raise ValueError('not only PEM certificates')
    out = []
    for m in re.finditer(PEM_BLOCK, text):
        out.append(base64.b64decode(re.sub(r'[ \t\r\n]+', '', m.group(1)), validate=True))
    return out


# ---------------------------------------------------------------- the PCK certificate's SGX extension

def sgx_extension(cert):
    raw = cert.ext.get(OID_SGX)
    if raw is None:
        raise DerError('no SGX extension')
    top = expect(tlv(raw, 0), 0x30)
    out = {}
    for item in kids(raw, top[1], top[2]):
        k = kids(raw, item[1], item[2])
        oid = oid_at(raw, k[0])
        v = k[1]
        if oid == OID_SGX_TCB:
            comps = [None] * 16
            for c in kids(raw, v[1], v[2]):
                ck = kids(raw, c[1], c[2])
                coid = oid_at(raw, ck[0])
                n = int(coid.rsplit('.', 1)[1])
                if 1 <= n <= 16:
                    comps[n - 1] = der_uint(raw, ck[1])
                elif n == 17:
                    out['pcesvn'] = der_uint(raw, ck[1])
                elif n == 18:
                    out['cpusvn'] = raw[ck[1][1]:ck[1][2]]
            if None in comps:
                raise DerError('missing SGX TCB component')
            out['sgx_tcb'] = comps
        elif oid == OID_SGX_FMSPC:
            out['fmspc'] = raw[v[1]:v[2]].hex()
        elif oid == OID_SGX_PCEID:
            out['pceid'] = raw[v[1]:v[2]].hex()
    for k in ('sgx_tcb', 'pcesvn', 'fmspc', 'pceid'):
        if k not in out:
            raise DerError('SGX extension without ' + k)
    return out


# ---------------------------------------------------------------- the quote

def _u16(b, o):
    return int.from_bytes(b[o:o + 2], 'little')


def _u32(b, o):
    return int.from_bytes(b[o:o + 4], 'little')


def parse_td_body(b, size):
    if size not in (584, 648):
        raise ValueError('TD body size %d' % size)
    names = [('tee_tcb_svn', 16), ('mr_seam', 48), ('mr_signer_seam', 48), ('seam_attributes', 8),
             ('td_attributes', 8), ('xfam', 8), ('mr_td', 48), ('mr_config_id', 48), ('mr_owner', 48),
             ('mr_owner_config', 48), ('rtmr0', 48), ('rtmr1', 48), ('rtmr2', 48), ('rtmr3', 48),
             ('report_data', 64)]
    if size == 648:
        names += [('tee_tcb_svn_2', 16), ('mr_servicetd', 48)]
    out = {}
    o = 0
    for k, n in names:
        out[k] = b[o:o + n]
        o += n
    return out


def parse_quote(q):
    q = bytes(q)
    if len(q) < 48:
        raise ValueError('shorter than a header')
    version = _u16(q, 0)
    if version not in (4, 5):
        raise ValueError('quote version %d' % version)
    if _u16(q, 2) != ATT_KEY_TYPE_ECDSA_P256:
        raise ValueError('attestation key type is not ECDSA P-256')
    if _u32(q, 4) != TEE_TYPE_TDX:
        raise ValueError('TEE type is not TDX')
    if q[12:28] != INTEL_QE_VENDOR_ID:
        raise ValueError("QE vendor is not Intel's")
    o = 48
    if version == 4:
        body_size = 584
        signed_end = o + body_size
    else:
        body_type = _u16(q, o)
        body_size = _u32(q, o + 2)
        if (body_type, body_size) not in ((2, 584), (3, 648)):
            raise ValueError('TD body type %d of %d bytes' % (body_type, body_size))
        o += 6
        signed_end = o + body_size
    if len(q) < signed_end + 4:
        raise ValueError('short body')
    body = parse_td_body(q[o:signed_end], body_size)
    sig_len = _u32(q, signed_end)
    sd = q[signed_end + 4:signed_end + 4 + sig_len]
    if len(sd) != sig_len:
        raise ValueError('signature data past the end')
    trailing = q[signed_end + 4 + sig_len:]
    if any(trailing):
        raise ValueError('nonzero bytes after the signature data')
    if len(sd) < 64 + 64 + 6:
        raise ValueError('short signature data')
    sig = sd[0:64]
    att_key = sd[64:128]
    if _u16(sd, 128) != 6:
        raise ValueError('certification data is not QE report certification data')
    cd_len = _u32(sd, 130)
    cd = sd[134:134 + cd_len]
    if len(cd) != cd_len or 134 + cd_len != len(sd):
        raise ValueError('certification data size')
    if len(cd) < 384 + 64 + 2:
        raise ValueError('short QE report certification data')
    qe_report = cd[0:384]
    qe_sig = cd[384:448]
    auth_len = _u16(cd, 448)
    qe_auth = cd[450:450 + auth_len]
    p = 450 + auth_len
    if len(qe_auth) != auth_len or len(cd) < p + 6:
        raise ValueError('QE auth data size')
    if _u16(cd, p) != 5:
        raise ValueError('inner certification data is not a PCK chain')
    chain_len = _u32(cd, p + 2)
    chain = cd[p + 6:p + 6 + chain_len]
    if len(chain) != chain_len or p + 6 + chain_len != len(cd):
        raise ValueError('PCK chain size')
    return {
        'version': version, 'signed': q[:signed_end], 'body': body, 'signature': sig, 'att_key': att_key,
        'qe_report': qe_report, 'qe_report_signature': qe_sig, 'qe_auth': qe_auth, 'chain_pem': chain,
        'trailing_zero_bytes': len(trailing),
    }


def parse_qe_report(r):
    return {'cpusvn': r[0:16], 'miscselect': _u32(r, 16), 'attributes': r[48:64], 'mrenclave': r[64:96],
            'mrsigner': r[128:160], 'isvprodid': _u16(r, 256), 'isvsvn': _u16(r, 258), 'report_data': r[320:384]}


# ---------------------------------------------------------------- Intel's signed JSON

def _skip_ws(s, i):
    while i < len(s) and s[i] in ' \t\r\n':
        i += 1
    return i


def _scan_string(s, i):
    if s[i] != '"':
        raise ValueError('expected a string')
    i += 1
    while True:
        if i >= len(s):
            raise ValueError('open string')
        c = s[i]
        if c == '\\':
            i += 2
        elif c == '"':
            return i + 1
        else:
            i += 1


def _scan_value(s, i):
    c = s[i]
    if c == '"':
        return _scan_string(s, i)
    if c in '{[':
        depth = 0
        while i < len(s):
            c = s[i]
            if c == '"':
                i = _scan_string(s, i)
                continue
            if c in '{[':
                depth += 1
            elif c in '}]':
                depth -= 1
                if depth == 0:
                    return i + 1
            i += 1
        raise ValueError('open value')
    m = re.compile(r'-?[0-9.eE+-]+|true|false|null').match(s, i)
    if not m:
        raise ValueError('bad value')
    return m.end()


def raw_members(text):
    """{key: exact text of the value} for a top-level JSON object; a key twice is refused."""
    json.loads(text)
    i = _skip_ws(text, 0)
    if text[i] != '{':
        raise ValueError('not an object')
    i = _skip_ws(text, i + 1)
    out = {}
    if text[i] == '}':
        return out
    while True:
        j = _scan_string(text, i)
        key = json.loads(text[i:j])
        i = _skip_ws(text, j)
        if text[i] != ':':
            raise ValueError('expected a colon')
        i = _skip_ws(text, i + 1)
        j = _scan_value(text, i)
        if key in out:
            raise ValueError('key twice')
        out[key] = text[i:j]
        i = _skip_ws(text, j)
        if text[i] == ',':
            i = _skip_ws(text, i + 1)
            continue
        if text[i] == '}':
            return out
        raise ValueError('expected , or }')


def iso_time(s):
    if not isinstance(s, str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z', s):
        raise ValueError('bad time ' + repr(s))
    return int(datetime.strptime(s[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=timezone.utc).timestamp())


# ---------------------------------------------------------------- checks

PARSE_ERRORS = (ValueError, KeyError, TypeError, IndexError, AttributeError)


def _hex(s):
    if not isinstance(s, str) or not re.fullmatch(r'(?:[0-9a-fA-F]{2})*', s):
        raise ValueError('not hex')
    return bytes.fromhex(s)

def _b64(s):
    if not isinstance(s, str) or not re.fullmatch(r'[A-Za-z0-9+/]*={0,2}', s) or len(s) % 4:
        raise ValueError('not base64')
    return base64.b64decode(s, validate=True)


def _cert_ok(c, parent, cn, now, ca, reasons, name):
    """go-tdx-guest validateCertificate, plus validity and CA flags."""
    if c.version != 3 or c.sig_alg != OID_ECDSA_SHA256 or c.key_alg != OID_EC_PUBLIC_KEY or c.curve != OID_P256:
        reasons.append(name + '_form')
    if c.subject_cn != cn:
        reasons.append(name + '_name')
    if c.issuer != parent.subject:
        reasons.append(name + '_issuer')
    if not signed_by(c.tbs, c.sig, parent.pub):
        reasons.append(name + '_signature')
    if not (c.not_before <= now <= c.not_after):
        reasons.append(name + '_time')
    if c.is_ca != ca:
        reasons.append(name + '_ca')


def _crl_ok(crl, signer, now, reasons, name):
    if crl.sig_alg != OID_ECDSA_SHA256 or crl.issuer != signer.subject or not signed_by(crl.tbs, crl.sig, signer.pub):
        reasons.append(name + '_signature')
    if crl.next_update is None or not (crl.this_update <= now <= crl.next_update):
        reasons.append(name + '_time')


def _issuer_chain(text, root, now, reasons, name, cn, ca=False):
    """An Intel PCS issuer chain header (URL-encoded PEM): signer then root, root the pinned one."""
    try:
        ders = pem_certs(unquote(text))
        if len(ders) != 2:
            raise DerError('not two certificates')
        signer, r = Cert(ders[0]), Cert(ders[1])
    except PARSE_ERRORS:
        reasons.append(name + '_chain_parse')
        return None
    if r.der != root.der:
        reasons.append(name + '_chain_root')
    _cert_ok(signer, root, cn, now, ca, reasons, name + '_signer')
    return signer


def _status_ok(status, accept):
    return status in accept


def _match_tcb_level(levels, ext, tee_tcb_svn):
    for lv in levels:
        t = lv['tcb']
        sgx = [c['svn'] for c in t['sgxtcbcomponents']]
        tdx = [c['svn'] for c in t['tdxtcbcomponents']]
        if len(sgx) != 16 or len(tdx) != 16:
            continue
        if any(ext['sgx_tcb'][i] < sgx[i] for i in range(16)):
            continue
        if ext['pcesvn'] < t['pcesvn']:
            continue
        start = 2 if tee_tcb_svn[1] > 0 else 0
        if any(tee_tcb_svn[i] < tdx[i] for i in range(start, 16)):
            continue
        return lv
    return None


def _match_module(identities, svn):
    ident = 'TDX_%02x' % svn[1]
    for m in identities or []:
        if m.get('id') == ident:
            for lv in m['tcbLevels']:
                if svn[0] >= lv['tcb']['isvsvn']:
                    return lv
            return None
    return None


def verify_quote(quote, collateral, root_der, now, accept=('UpToDate',), report_data=None):
    """The TD quote against the pinned root and Intel's collateral, at time now (seconds)."""
    reasons = []
    facts = {}
    try:
        root = Cert(root_der)
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': ['root_parse'], 'facts': facts}
    try:
        q = parse_quote(quote)
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': ['quote_parse'], 'facts': facts}
    body = q['body']
    facts.update({'version': q['version'], 'mr_td': body['mr_td'].hex(), 'rtmr': [body['rtmr%d' % i].hex() for i in range(4)],
                  'report_data': body['report_data'].hex(), 'td_attributes': body['td_attributes'].hex(),
                  'tee_tcb_svn': body['tee_tcb_svn'].hex()})
    # 1. the PCK chain in the quote
    try:
        text = q['chain_pem'].rstrip(b'\x00').decode('ascii')
        ders = pem_certs(text)
        if len(ders) != 3:
            raise DerError('not three certificates')
        leaf, inter, qroot = (Cert(d) for d in ders)
        ext = sgx_extension(leaf)
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': reasons + ['pck_chain_parse'], 'facts': facts}
    facts.update({'fmspc': ext['fmspc'], 'pceid': ext['pceid'], 'pck_issuer': inter.subject_cn})
    if qroot.der != root.der:
        reasons.append('root_not_pinned')
    _cert_ok(root, root, ROOT_CN, now, True, reasons, 'root')
    _cert_ok(inter, root, PCK_PLATFORM_CA_CN, now, True, reasons, 'pck_ca')
    _cert_ok(leaf, inter, PCK_CN, now, False, reasons, 'pck')
    # 2. the CRLs
    col = collateral or {}
    try:
        root_crl = Crl(_b64(col['root_crl']['der_b64']))
        pck_crl = Crl(_b64(col['pck_crl']['der_b64']))
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': reasons + ['crl_parse'], 'facts': facts}
    _crl_ok(root_crl, root, now, reasons, 'root_crl')
    _crl_ok(pck_crl, inter, now, reasons, 'pck_crl')
    _issuer_chain(col['pck_crl'].get('issuer_chain', ''), root, now, reasons, 'pck_crl', PCK_PLATFORM_CA_CN, True)
    if inter.serial in root_crl.revoked:
        reasons.append('pck_ca_revoked')
    if leaf.serial in pck_crl.revoked:
        reasons.append('pck_revoked')
    # 3. TCB info and QE identity
    signed = {}
    for key, field, ident, version in (('tcb_info', 'tcbInfo', 'TDX', 3), ('qe_identity', 'enclaveIdentity', 'TD_QE', 2)):
        try:
            text = col[key]['body']
            members = raw_members(text)
            raw = members[field]
            sig = _hex(json.loads(members['signature']))
            obj = json.loads(raw)
            if not isinstance(obj, dict):
                raise ValueError('not an object')
        except PARSE_ERRORS:
            return {'ok': False, 'reasons': reasons + [key + '_parse'], 'facts': facts}
        signer = _issuer_chain(col[key].get('issuer_chain', ''), root, now, reasons, key, TCB_SIGNING_CN)
        if signer is not None:
            if signer.serial in root_crl.revoked:
                reasons.append(key + '_signer_revoked')
            if not verify_raw_sig(signer.pub, raw.encode('utf-8'), sig):
                reasons.append(key + '_signature')
        if obj.get('id') != ident or obj.get('version') != version:
            reasons.append(key + '_kind')
        try:
            if not (iso_time(obj['issueDate']) <= now <= iso_time(obj['nextUpdate'])):
                reasons.append(key + '_time')
        except PARSE_ERRORS:
            reasons.append(key + '_time')
        if not obj.get('tcbLevels'):
            reasons.append(key + '_levels')
        signed[key] = obj
    tcb, qeid = signed['tcb_info'], signed['qe_identity']
    facts['tcb_evaluation_data_number'] = tcb.get('tcbEvaluationDataNumber')
    # 4. the quote's own signatures
    if not verify_raw_sig(q['att_key'], q['signed'], q['signature']):
        reasons.append('quote_signature')
    if not verify_raw_sig(leaf.pub, q['qe_report'], q['qe_report_signature']):
        reasons.append('qe_report_signature')
    qe = parse_qe_report(q['qe_report'])
    if qe['report_data'] != hashlib.sha256(q['att_key'] + q['qe_auth']).digest() + bytes(32):
        reasons.append('qe_report_data')
    # 5. the QE against Intel's QE identity
    try:
        mask = _hex(qeid['miscselectMask'])
        if (qe['miscselect'] & int.from_bytes(mask, 'little')) != int.from_bytes(_hex(qeid['miscselect']), 'little'):
            reasons.append('qe_miscselect')
        amask = _hex(qeid['attributesMask'])
        if bytes(x & y for x, y in zip(qe['attributes'], amask)) != _hex(qeid['attributes']) or len(amask) != 16:
            reasons.append('qe_attributes')
        if qe['mrsigner'] != _hex(qeid['mrsigner']):
            reasons.append('qe_mrsigner')
        if qe['isvprodid'] != qeid['isvprodid']:
            reasons.append('qe_isvprodid')
        qe_level = next((lv for lv in qeid['tcbLevels'] if lv['tcb']['isvsvn'] <= qe['isvsvn']), None)
        facts['qe_tcb_status'] = qe_level['tcbStatus'] if qe_level else None
        if qe_level is None or not _status_ok(qe_level['tcbStatus'], accept):
            reasons.append('qe_tcb_status')
    except PARSE_ERRORS:
        reasons.append('qe_identity_parse')
    # 6. the TD against Intel's TCB info
    try:
        if ext['fmspc'].lower() != tcb['fmspc'].lower():
            reasons.append('tcb_info_fmspc')
        if ext['pceid'].lower() != tcb['pceId'].lower():
            reasons.append('tcb_info_pceid')
        mod = tcb['tdxModule']
        if body['mr_signer_seam'] != _hex(mod['mrsigner']):
            reasons.append('tdx_module_mrsigner')
        smask = _hex(mod['attributesMask'])
        if len(smask) != 8 or bytes(x & y for x, y in zip(body['seam_attributes'], smask)) != _hex(mod['attributes']):
            reasons.append('tdx_module_attributes')
        svn = body['tee_tcb_svn']
        level = _match_tcb_level(tcb['tcbLevels'], ext, svn)
        status = level['tcbStatus'] if level else None
        module_status = 'UpToDate'
        if level is not None and svn[1] > 0:
            mlv = _match_module(tcb.get('tdxModuleIdentities'), svn)
            module_status = mlv['tcbStatus'] if mlv else None
        facts['tcb_status'] = status
        facts['tdx_module_tcb_status'] = module_status
        if level is not None and level.get('advisoryIDs'):
            facts['advisory_ids'] = level['advisoryIDs']
        svn2 = body.get('tee_tcb_svn_2')
        if level is not None and svn2 is not None and module_status in ('OutOfDate', 'OutOfDateConfigurationNeeded'):
            latest = tcb['tcbLevels'][0]['tcb']['tdxtcbcomponents']
            if svn2[1] == 0:
                if svn2[0] >= latest[0]['svn'] and svn2[2] >= latest[2]['svn']:
                    reasons.append('tcb_relaunch_advised')
            else:
                m2 = _match_module(tcb.get('tdxModuleIdentities'), svn2)
                if m2 is None or (svn2[0] >= m2['tcb']['isvsvn'] and svn2[2] >= latest[2]['svn']):
                    reasons.append('tcb_relaunch_advised')
        if status is None or not _status_ok(status, accept):
            reasons.append('tcb_status')
        elif module_status is None or not _status_ok(module_status, accept):
            reasons.append('tdx_module_tcb_status')
    except PARSE_ERRORS:
        reasons.append('tcb_info_parse')
    if report_data is not None and body['report_data'] != bytes(report_data).ljust(64, b'\0'):
        reasons.append('report_data')
    return {'ok': not reasons, 'reasons': reasons, 'facts': facts}


# ---------------------------------------------------------------- event logs

def compute_nonce(challenge):
    """go-tpm-tools agent.go computeNonce(sha512.New, challenge, nil)."""
    return hashlib.sha512(LABEL + hashlib.sha512(challenge).digest()).digest()


def replay_ccel(log):
    """TCG crypto-agile event log (the CCEL): SHA-384 replay of CC MR 1..3 (RTMR0..2), with what MR 0 and 4 hold."""
    b = bytes(log)
    if len(b) < 32:
        raise ValueError('short CCEL')
    # first event: TCG_PCR_EVENT with the Spec ID Event03
    idx, typ = _u32(b, 0), _u32(b, 4)
    size = _u32(b, 28)
    data = b[32:32 + size]
    if typ != 3 or len(data) != size or not data.startswith(b'Spec ID Event03\x00'):
        raise ValueError('no Spec ID event')
    nalg = _u32(data, 24)
    algs = {}
    for i in range(nalg):
        algs[_u16(data, 28 + 4 * i)] = _u16(data, 30 + 4 * i)
    if 0x0c not in algs or algs[0x0c] != 48:
        raise ValueError('no SHA-384 in the CCEL')
    o = 32 + size
    mrs = {1: bytes(48), 2: bytes(48), 3: bytes(48)}
    counts = {0: 0, 1: 0, 2: 0, 3: 0, 4: 0}
    cmdline = None
    while o < len(b):
        if o + 4 <= len(b) and _u32(b, o) == 0xffffffff:
            break  # the padding of the CCEL area; what follows is not read (as go-eventlog)
        if o + 12 > len(b):
            raise ValueError('short event')
        idx, typ, cnt = _u32(b, o), _u32(b, o + 4), _u32(b, o + 8)
        o += 12
        d384 = None
        for _ in range(cnt):
            alg = _u16(b, o)
            if alg not in algs:
                raise ValueError('unknown digest algorithm %04x' % alg)
            dlen = algs[alg]
            dg = b[o + 2:o + 2 + dlen]
            if len(dg) != dlen:
                raise ValueError('short digest')
            if alg == 0x0c:
                d384 = dg
            o += 2 + dlen
        esz = _u32(b, o)
        if o + 4 + esz > len(b):
            raise ValueError('event data past the end')
        data = b[o + 4:o + 4 + esz]
        o += 4 + esz
        # GRUB measures the kernel command line without its prefix and final NUL (go-eventlog extract)
        if typ == 0x0d and idx == 3 and data.startswith(KERNEL_CMDLINE) and d384 is not None \
                and hashlib.sha384(data[len(KERNEL_CMDLINE):].rstrip(b'\x00')).digest() == d384:
            cmdline = data[len(KERNEL_CMDLINE):].rstrip(b'\x00').decode('utf-8', 'replace')
        if idx > 4:
            raise ValueError('MR index %d' % idx)
        counts[idx] += 1
        if typ == 3 or idx in (0, 4):
            continue
        if d384 is None:
            raise ValueError('event without SHA-384')
        mrs[idx] = hashlib.sha384(mrs[idx] + d384).digest()
    return mrs, counts, cmdline


def _cel_tlv(b, o):
    if o + 5 > len(b):
        raise ValueError('short TLV')
    t = b[o]
    n = int.from_bytes(b[o + 1:o + 5], 'big')
    if o + 5 + n > len(b):
        raise ValueError('TLV past the end')
    return t, b[o + 5:o + 5 + n], o + 5 + n


COS_TYPES = ['ImageRef', 'ImageDigest', 'RestartPolicy', 'ImageID', 'Arg', 'EnvVar', 'OverrideArg', 'OverrideEnv',
             'LaunchSeparator', 'MemoryMonitor', 'GpuCCMode', 'GPUDeviceAttestationBinding']
RESTART_POLICIES = ('Always', 'OnFailure', 'Never')
ENV_NAME = re.compile(r'[a-zA-Z_][a-zA-Z0-9_]*')


def read_cel(log):
    """The launcher's CEL: SHA-384 replay of CC MR 4 (RTMR3) and the container state, as
    confidential-space/server extract.getCOSStateFromCEL reads it."""
    b = bytes(log)
    o = 0
    mr = bytes(48)
    state = {'image_reference': None, 'image_digest': None, 'image_id': None, 'restart_policy': None,
             'args': [], 'env': {}, 'records': 0, 'separator': False}
    while o < len(b):
        t, recnum, o = _cel_tlv(b, o)
        if t != 0 or len(recnum) != 8:
            raise ValueError('bad recnum')
        t, index, o = _cel_tlv(b, o)
        if t != 108 or len(index) != 1:
            raise ValueError('not a CC MR record')
        if index[0] != 4:
            raise ValueError('CC MR %d in the COS CEL' % index[0])
        t, digests, o = _cel_tlv(b, o)
        if t != 3:
            raise ValueError('bad digests')
        dmap = {}
        p = 0
        while p < len(digests):
            dt, dv, p = _cel_tlv(digests, p)
            if dt not in (0x04, 0x0b, 0x0c) or len(dv) != {0x04: 20, 0x0b: 32, 0x0c: 48}[dt]:
                raise ValueError('bad digest')
            dmap[dt] = dv
        content_start = o
        t, value, o = _cel_tlv(b, o)
        content = b[content_start:o]
        if 0x0c not in dmap:
            raise ValueError('record without SHA-384')
        mr = hashlib.sha384(mr + dmap[0x0c]).digest()
        state['records'] += 1
        if t != 80:
            raise ValueError('not a COS event')
        for alg, want in dmap.items():
            h = {0x04: hashlib.sha1, 0x0b: hashlib.sha256, 0x0c: hashlib.sha384}[alg]
            if h(content).digest() != want:
                raise ValueError('content digest')
        ct, cv, end = _cel_tlv(value, 0)
        if end != len(value):
            raise ValueError('bad COS TLV')
        if state['separator']:
            raise ValueError('event after the launch separator')
        if ct >= len(COS_TYPES):
            raise ValueError('unknown COS event %d' % ct)
        name = COS_TYPES[ct]
        text = cv.decode('utf-8') if name not in ('MemoryMonitor', 'GPUDeviceAttestationBinding') else None
        if name == 'ImageRef':
            if state['image_reference']:
                raise ValueError('ImageRef twice')
            state['image_reference'] = text
        elif name == 'ImageDigest':
            if state['image_digest']:
                raise ValueError('ImageDigest twice')
            state['image_digest'] = text
        elif name == 'ImageID':
            if state['image_id']:
                raise ValueError('ImageID twice')
            state['image_id'] = text
        elif name == 'RestartPolicy':
            if text not in RESTART_POLICIES:
                raise ValueError('unknown restart policy')
            state['restart_policy'] = text
        elif name in ('EnvVar', 'OverrideEnv'):
            k, sep, v = text.partition('=')
            if not sep or not ENV_NAME.fullmatch(k):
                raise ValueError('bad environment variable')
            state['env'][k] = v
        elif name in ('Arg', 'OverrideArg'):
            state['args'].append(text)
        elif name == 'LaunchSeparator':
            state['separator'] = True
    return mr, state


def verify_evidence(evidence, collateral, root_der, now, expected_nonces=None, expected_image_digest=None,
                    accept=('UpToDate',), reference=None):
    """The launcher's evidence: the quote against Intel's root, then what binds it to the token and the image."""
    reasons = []
    try:
        label = _b64(evidence['label'])
        challenge = _b64(evidence['challenge'])
        tq = evidence['quote']['tdxCcelQuote']
        quote = _b64(tq['tdQuote'])
        ccel = _b64(tq.get('ccelBootEventLog', ''))
        cel = _b64(tq.get('celLaunchEventLog', ''))
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': ['evidence_parse'], 'facts': {}}
    res = verify_quote(quote, collateral, root_der, now, accept)
    reasons += res['reasons']
    facts = res['facts']
    if 'quote_parse' in reasons:
        return {'ok': False, 'reasons': reasons, 'facts': facts}
    body = parse_quote(quote)['body']
    if label != LABEL:
        reasons.append('label')
    if expected_nonces is not None and challenge != '\n'.join(expected_nonces).encode('utf-8'):
        reasons.append('challenge')
    if body['report_data'] != compute_nonce(challenge):
        reasons.append('report_data_nonce')
    if body['td_attributes'][0] & 1:
        reasons.append('td_debug')
    for k in REFERENCE_FIELDS:  # the boot chain pinned by the caller: firmware (MRTD) and RTMR0..2
        if reference and k in reference and body[k].hex() not in [x.lower() for x in reference[k]]:
            reasons.append(k + '_reference')
    try:
        mrs, counts, cmdline = replay_ccel(ccel)
        facts['ccel_events'] = counts
        facts['kernel_cmdline'] = cmdline
        if counts[4]:
            reasons.append('ccel_rtmr3_events')
        for i in (1, 2, 3):
            if mrs[i] != body['rtmr%d' % (i - 1)]:
                reasons.append('rtmr%d_replay' % (i - 1))
    except PARSE_ERRORS:
        reasons.append('ccel_parse')
    try:
        mr3, state = read_cel(cel)
        facts['container'] = state
        if mr3 != body['rtmr3']:
            reasons.append('rtmr3_replay')
        if expected_image_digest is not None and state['image_digest'] != expected_image_digest:
            reasons.append('image_digest')
    except PARSE_ERRORS:
        reasons.append('cel_parse')
    return {'ok': not reasons, 'reasons': reasons, 'facts': facts}


def token_expectations(payload):
    """The nonces and image digest a Google token (already checked by yoriai_enclave) states, as the evidence must
    match them: eat_nonce in its order (the attestor asks for the token and the evidence with the same list), and
    submods.container.image_digest."""
    nonces = payload.get('eat_nonce')
    if isinstance(nonces, str):
        nonces = [nonces]
    if not isinstance(nonces, list) or not all(isinstance(x, str) for x in nonces):
        raise ValueError('eat_nonce')
    image = payload.get('submods', {}).get('container', {}).get('image_digest')
    if not isinstance(image, str):
        raise ValueError('image_digest')
    return nonces, image


def verify_evidence_for_token(evidence, payload, collateral, root_der, now, accept=('UpToDate',), reference=None):
    try:
        nonces, image = token_expectations(payload)
    except PARSE_ERRORS:
        return {'ok': False, 'reasons': ['token_claims'], 'facts': {}}
    return verify_evidence(evidence, collateral, root_der, now, nonces, image, accept, reference)


PCS = 'https://api.trustedservices.intel.com'
ROOT_CRL_URL = 'https://certificates.trustedservices.intel.com/IntelSGXRootCA.der'


def quote_fmspc(quote):
    """The FMSPC of the quote's PCK certificate (unchecked), to ask Intel for the right TCB info."""
    q = parse_quote(quote)
    return sgx_extension(Cert(pem_certs(q['chain_pem'].rstrip(b'\x00').decode('ascii'))[0]))['fmspc']


def fetch_collateral(fmspc, timeout=30):
    """Intel PCS collateral, without a subscription key, in the form verify_quote reads. Everything it returns is
    checked by verify_quote against the pinned root; nothing here is trusted."""
    from urllib.request import urlopen

    def get(url, header=None):
        with urlopen(url, timeout=timeout) as r:
            return r.read(), (r.headers.get(header) if header else None)
    if not re.fullmatch(r'[0-9a-fA-F]{12}', fmspc):
        raise ValueError('fmspc')
    tcb, tcb_chain = get('%s/tdx/certification/v4/tcb?fmspc=%s' % (PCS, fmspc), 'TCB-Info-Issuer-Chain')
    qe, qe_chain = get(PCS + '/tdx/certification/v4/qe/identity', 'SGX-Enclave-Identity-Issuer-Chain')
    pck, pck_chain = get(PCS + '/sgx/certification/v4/pckcrl?ca=platform&encoding=der', 'SGX-PCK-CRL-Issuer-Chain')
    root, _ = get(ROOT_CRL_URL)
    return {'tcb_info': {'body': tcb.decode('utf-8'), 'issuer_chain': tcb_chain or ''},
            'qe_identity': {'body': qe.decode('utf-8'), 'issuer_chain': qe_chain or ''},
            'pck_crl': {'der_b64': base64.b64encode(pck).decode(), 'issuer_chain': pck_chain or ''},
            'root_crl': {'der_b64': base64.b64encode(root).decode()}}


def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description='Check Confidential Space TDX evidence against Intel SGX Root CA.')
    ap.add_argument('evidence', help='evidence JSON (the launcher protojson) or a raw quote with --raw-quote')
    ap.add_argument('--collateral', help='collateral JSON; without it, fetched from Intel PCS now')
    ap.add_argument('--root', required=True, help='Intel SGX Root CA, DER')
    ap.add_argument('--root-sha256', required=True)
    ap.add_argument('--now', type=int, help='seconds since 1970 (default: now)')
    ap.add_argument('--nonce', action='append', help='a token nonce, in order (repeat)')
    ap.add_argument('--image-digest')
    ap.add_argument('--raw-quote', action='store_true')
    ap.add_argument('--report-data-hex')
    a = ap.parse_args(argv)
    if a.now is None:
        import time
        a.now = int(time.time())
    root = open(a.root, 'rb').read()
    if hashlib.sha256(root).hexdigest() != a.root_sha256.lower():
        print('TDX_FAILED root_sha256')
        return 1
    if a.collateral:
        col = json.load(open(a.collateral))
    else:
        quote = open(a.evidence, 'rb').read() if a.raw_quote else _b64(json.load(open(a.evidence))['quote']['tdxCcelQuote']['tdQuote'])
        col = fetch_collateral(quote_fmspc(quote))
    if a.raw_quote:
        rd = _hex(a.report_data_hex) if a.report_data_hex else None
        res = verify_quote(open(a.evidence, 'rb').read(), col, root, a.now, report_data=rd)
    else:
        res = verify_evidence(json.load(open(a.evidence)), col, root, a.now, a.nonce, a.image_digest)
    print(json.dumps(res['facts'], sort_keys=True, default=lambda x: x.hex() if isinstance(x, bytes) else str(x)))
    print('TDX_VERIFIED' if res['ok'] else 'TDX_FAILED ' + ' '.join(res['reasons']))
    return 0 if res['ok'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

# SPDX-License-Identifier: Apache-2.0
"""YORIAI enclave fetch (draft): DER, X.509 facts, ECDSA P-256 and P-384, RSA PKCS#1 v1.5, Certificate Transparency
SCTs (RFC 6962 section 3.2, embedded in the certificate) and Bitcoin block headers. Standard library only.
Written new for YORIAI (Yakumo Co., Ltd.); no code of attestor-core or REMORA. Twin of js/x509ct.js:
both give the same reasons in the same order."""

import base64
import binascii
import calendar
import hashlib
import re


def sha256(b):
    return hashlib.sha256(b).digest()


def unb64(s):
    if not isinstance(s, str) or len(s) % 4 or not re.fullmatch(r'[A-Za-z0-9+/]*={0,2}', s):
        raise ValueError('not base64')
    b = base64.b64decode(s, validate=True)
    if base64.b64encode(b).decode('ascii') != s:
        raise ValueError('not canonical base64')
    return b


def unhex(s):
    if not isinstance(s, str) or not re.fullmatch(r'(?:[0-9a-f]{2})*', s):
        raise ValueError('not lowercase hex')
    return bytes.fromhex(s)


# ---------- DER ----------
class Item:
    __slots__ = ('tag', 'hs', 's', 'e')

    def __init__(self, tag, hs, s, e):
        self.tag, self.hs, self.s, self.e = tag, hs, s, e


def tlv(b, off):
    if off + 2 > len(b):
        raise ValueError('DER: short')
    tag = b[off]
    if tag & 0x1f == 0x1f:
        raise ValueError('DER: long tag')
    ln = b[off + 1]
    s = off + 2
    if ln & 0x80:
        n = ln & 0x7f
        if n == 0 or n > 4 or s + n > len(b):
            raise ValueError('DER: length')
        ln = int.from_bytes(b[s:s + n], 'big')
        if b[s] == 0 or ln < 128:
            raise ValueError('DER: length not minimal')
        s += n
    if s + ln > len(b):
        raise ValueError('DER: overrun')
    return Item(tag, off, s, s + ln)


def kids(b, item):
    out, o = [], item.s
    while o < item.e:
        t = tlv(b, o)
        out.append(t)
        o = t.e
    if o != item.e:
        raise ValueError('DER: kids')
    return out


def oid_text(b, item):
    if item.tag != 0x06:
        raise ValueError('DER: not an OID')
    parts, v = [], 0
    for c in b[item.s:item.e]:
        v = v * 128 + (c & 0x7f)
        if not c & 0x80:
            parts.append(v)
            v = 0
    first = parts.pop(0)
    a = min(2, first // 40)
    return '.'.join(str(x) for x in [a, first - 40 * a] + parts)


def _der_len(n):
    if n < 128:
        return bytes([n])
    o = n.to_bytes((n.bit_length() + 7) // 8, 'big')
    return bytes([0x80 | len(o)]) + o


def der_tlv(tag, body):
    return bytes([tag]) + _der_len(len(body)) + body


def _der_time(b, item):
    s = b[item.s:item.e].decode('ascii')
    m = re.fullmatch(r'(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z', s) if item.tag == 0x17 else None
    if m:
        y = int(m.group(1))
        y = 2000 + y if y < 50 else 1900 + y
        return calendar.timegm((y, int(m.group(2)), int(m.group(3)), int(m.group(4)), int(m.group(5)), int(m.group(6))))
    m = re.fullmatch(r'(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z', s) if item.tag == 0x18 else None
    if m:
        return calendar.timegm(tuple(int(x) for x in m.groups()))
    raise ValueError('DER: time')


OID = {
    'ecPublicKey': '1.2.840.10045.2.1', 'p256': '1.2.840.10045.3.1.7', 'p384': '1.3.132.0.34', 'rsa': '1.2.840.113549.1.1.1',
    'ecdsaSha256': '1.2.840.10045.4.3.2', 'ecdsaSha384': '1.2.840.10045.4.3.3', 'rsaSha256': '1.2.840.113549.1.1.11',
    'rsaSha384': '1.2.840.113549.1.1.12', 'rsaSha512': '1.2.840.113549.1.1.13',
    'san': '2.5.29.17', 'basic': '2.5.29.19', 'sctList': '1.3.6.1.4.1.11129.2.4.2', 'poison': '1.3.6.1.4.1.11129.2.4.3',
}

# ---------- ECDSA ----------
CURVES = {
    'p256': dict(len=32, p=0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff,
                 n=0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551,
                 b=0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b,
                 gx=0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296,
                 gy=0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5),
    'p384': dict(len=48, p=0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000ffffffff,
                 n=0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973,
                 b=0xb3312fa7e23ee7e4988e056be3f82d19181d9c6efe8141120314088f5013875ac656398d8a2ed19d2a85c8edd3ec2aef,
                 gx=0xaa87ca22be8b05378eb1c71ef320ad746e1d3b628ba79b9859f741e082542a385502f25dbf55296c3a545e3872760ab7,
                 gy=0x3617de4a96262c6f5d9e98bf9292dc29f8f41dbd289a147ce9da3113b5f0b8c00a60b1ce1d7e819d7a431d7c90ea0e5f),
}


def _on_curve(c, x, y):
    return 0 <= x < c['p'] and 0 <= y < c['p'] and (y * y - (x * x * x - 3 * x + c['b'])) % c['p'] == 0


def _jdouble(c, P):
    X, Y, Z = P
    p = c['p']
    if Y == 0 or Z == 0:
        return (0, 1, 0)
    d = Y * Y % p
    s = 4 * X * d % p
    z2 = Z * Z % p
    m = 3 * (X - z2) * (X + z2) % p
    x3 = (m * m - 2 * s) % p
    return (x3, (m * (s - x3) - 8 * d * d) % p, 2 * Y * Z % p)


def _jadd(c, P, Q):
    if P[2] == 0:
        return Q
    if Q[2] == 0:
        return P
    p = c['p']
    z1, z2 = P[2] * P[2] % p, Q[2] * Q[2] % p
    u1, u2 = P[0] * z2 % p, Q[0] * z1 % p
    s1, s2 = P[1] * z2 * Q[2] % p, Q[1] * z1 * P[2] % p
    if u1 == u2:
        return _jdouble(c, P) if s1 == s2 else (0, 1, 0)
    h, r = (u2 - u1) % p, (s2 - s1) % p
    h2 = h * h % p
    h3 = h2 * h % p
    x3 = (r * r - h3 - 2 * u1 * h2) % p
    return (x3, (r * (u1 * h2 - x3) - s1 * h3) % p, h * P[2] * Q[2] % p)


def _mul2(c, k1, P1, k2, P2):
    R = (0, 1, 0)
    S = _jadd(c, P1, P2)
    for i in range(max(k1.bit_length(), k2.bit_length()) - 1, -1, -1):
        R = _jdouble(c, R)
        b1, b2 = (k1 >> i) & 1, (k2 >> i) & 1
        if b1 and b2:
            R = _jadd(c, R, S)
        elif b1:
            R = _jadd(c, R, P1)
        elif b2:
            R = _jadd(c, R, P2)
    return R


def ecdsa_verify(key, digest, r, s):
    c = CURVES[key['curve']]
    n = c['n']
    if not (0 < r < n and 0 < s < n):
        return False
    z = int.from_bytes(digest, 'big')
    if len(digest) * 8 > n.bit_length():
        z >>= len(digest) * 8 - n.bit_length()
    w = pow(s, -1, n)
    R = _mul2(c, z * w % n, (c['gx'], c['gy'], 1), r * w % n, (key['x'], key['y'], 1))
    if R[2] == 0:
        return False
    zi = pow(R[2], -1, c['p'])
    return (R[0] * zi * zi % c['p']) % n == r


def ecdsa_der_sig(sig):
    top = tlv(sig, 0)
    if top.tag != 0x30 or top.e != len(sig):
        raise ValueError('ECDSA signature: shape')
    r, s = kids(sig, top)
    if r.tag != 0x02 or s.tag != 0x02:
        raise ValueError('ECDSA signature: shape')
    return int.from_bytes(sig[r.s:r.e], 'big'), int.from_bytes(sig[s.s:s.e], 'big')


# ---------- RSA PKCS#1 v1.5 ----------
DIGEST_INFO = {'sha256': '3031300d060960864801650304020105000420', 'sha384': '3041300d060960864801650304020205000430',
               'sha512': '3051300d060960864801650304020305000440'}


def rsa_verify(key, hash_name, digest, sig):
    n, e = key['n'], key['e']
    k = (n.bit_length() + 7) // 8
    if len(sig) != k or n.bit_length() < 2048:
        return False
    m = pow(int.from_bytes(sig, 'big'), e, n)
    t = bytes.fromhex(DIGEST_INFO[hash_name]) + digest
    if k < len(t) + 11:
        return False
    want = b'\x00\x01' + b'\xff' * (k - len(t) - 3) + b'\x00' + t
    return m == int.from_bytes(want, 'big')


def parse_spki(der):
    top = tlv(der, 0)
    if top.tag != 0x30 or top.e != len(der):
        raise ValueError('SPKI: shape')
    alg, bits = kids(der, top)
    a = kids(der, alg)
    algo = oid_text(der, a[0])
    if bits.tag != 0x03 or der[bits.s] != 0:
        raise ValueError('SPKI: bits')
    key = der[bits.s + 1:bits.e]
    if algo == OID['ecPublicKey']:
        curve = {OID['p256']: 'p256', OID['p384']: 'p384'}.get(oid_text(der, a[1]))
        if not curve:
            raise ValueError('SPKI: curve')
        L = CURVES[curve]['len']
        if len(key) != 1 + 2 * L or key[0] != 4:
            raise ValueError('SPKI: point')
        x, y = int.from_bytes(key[1:1 + L], 'big'), int.from_bytes(key[1 + L:], 'big')
        if not _on_curve(CURVES[curve], x, y):
            raise ValueError('SPKI: not on curve')
        return {'kind': 'ec', 'curve': curve, 'x': x, 'y': y}
    if algo == OID['rsa']:
        r = tlv(key, 0)
        n, e = kids(key, r)
        if n.tag != 0x02 or e.tag != 0x02:
            raise ValueError('SPKI: rsa')
        return {'kind': 'rsa', 'n': int.from_bytes(key[n.s:n.e], 'big'), 'e': int.from_bytes(key[e.s:e.e], 'big')}
    raise ValueError('SPKI: algorithm ' + algo)


HASH = {'sha256': hashlib.sha256, 'sha384': hashlib.sha384, 'sha512': hashlib.sha512}
SIG_ALGS = {OID['ecdsaSha256']: ('ec', 'sha256'), OID['ecdsaSha384']: ('ec', 'sha384'), OID['rsaSha256']: ('rsa', 'sha256'),
            OID['rsaSha384']: ('rsa', 'sha384'), OID['rsaSha512']: ('rsa', 'sha512')}


def verify_with_spki(spki_der, sig_oid, message, signature):
    key = parse_spki(spki_der)
    alg = SIG_ALGS.get(sig_oid)
    if not alg or alg[0] != key['kind']:
        return False
    d = HASH[alg[1]](message).digest()
    if key['kind'] == 'ec':
        try:
            r, s = ecdsa_der_sig(signature)
        except ValueError:
            return False
        return ecdsa_verify(key, d, r, s)
    return rsa_verify(key, alg[1], d, signature)


# ---------- certificates ----------
class Cert:
    def __init__(self, der):
        self.der = der
        top = tlv(der, 0)
        if top.tag != 0x30 or top.e != len(der):
            raise ValueError('certificate: shape')
        tbs, sig_alg, sig = kids(der, top)
        if tbs.tag != 0x30 or sig_alg.tag != 0x30 or sig.tag != 0x03 or der[sig.s] != 0:
            raise ValueError('certificate: shape')
        t = kids(der, tbs)
        i = 1 if t[0].tag == 0xa0 else 0
        serial, issuer, validity, subject, spki = t[i], t[i + 2], t[i + 3], t[i + 4], t[i + 5]
        nb, na = kids(der, validity)
        self.tbs_bytes = der[tbs.hs:tbs.e]
        self.tbs_kids = t
        self.ext_item = None
        self.exts = []
        for x in t[i + 6:]:
            if x.tag == 0xa3:
                self.ext_item = x
                seq = tlv(der, x.s)
                for e in kids(der, seq):
                    parts = kids(der, e)
                    oid = oid_text(der, parts[0])
                    val = parts[-1]
                    if val.tag != 0x04:
                        raise ValueError('certificate: extension value')
                    if any(z['oid'] == oid for z in self.exts):
                        raise ValueError('certificate: extension twice')
                    self.exts.append({'oid': oid, 'item': e, 'value': der[val.s:val.e]})
        self.serial = der[serial.s:serial.e].hex()
        self.issuer = der[issuer.hs:issuer.e]
        self.subject = der[subject.hs:subject.e]
        self.not_before = _der_time(der, nb)
        self.not_after = _der_time(der, na)
        self.spki = der[spki.hs:spki.e]
        self.sig_oid = oid_text(der, kids(der, sig_alg)[0])
        self.signature = der[sig.s + 1:sig.e]
        self.san = []
        ext = self.ext(OID['san'])
        if ext:
            v = ext['value']
            for g in kids(v, tlv(v, 0)):
                if g.tag == 0x82:
                    self.san.append(v[g.s:g.e].decode('ascii').lower())
        self.ca = False
        bc = self.ext(OID['basic'])
        if bc:
            v = bc['value']
            k = kids(v, tlv(v, 0))
            self.ca = len(k) > 0 and k[0].tag == 0x01 and v[k[0].s] == 0xff

    def ext(self, oid):
        for z in self.exts:
            if z['oid'] == oid:
                return z
        return None


def host_matches(san, host):
    host = host.lower()
    for n in san:
        if n == host:
            return True
        if n.startswith('*.') and host.find('.') > 0 and host[host.find('.') + 1:] == n[2:]:
            return True
    return False


# ---------- Certificate Transparency ----------
def precert_tbs(c):
    der = c.der
    if c.ext_item is None:
        raise ValueError('no extensions')
    kept = [der[e['item'].hs:e['item'].e] for e in c.exts if e['oid'] != OID['sctList']]
    parts = []
    for k in c.tbs_kids:
        if k is c.ext_item:
            if kept:
                parts.append(der_tlv(0xa3, der_tlv(0x30, b''.join(kept))))
        else:
            parts.append(der[k.hs:k.e])
    return der_tlv(0x30, b''.join(parts))


def parse_sct_list(value):
    o = tlv(value, 0)
    if o.tag != 0x04 or o.e != len(value):
        raise ValueError('SCT list: not an octet string')
    b = value[o.s:o.e]
    total = int.from_bytes(b[0:2], 'big')
    if total + 2 != len(b):
        raise ValueError('SCT list: length')
    out, p = [], 2
    while p < len(b):
        n = int.from_bytes(b[p:p + 2], 'big')
        p += 2
        if p + n > len(b) or n < 47:
            raise ValueError('SCT list: entry length')
        s = b[p:p + n]
        p += n
        if s[0] != 0:
            raise ValueError('SCT: version')
        el = int.from_bytes(s[41:43], 'big')
        q = 43 + el
        sl = int.from_bytes(s[q + 2:q + 4], 'big')
        if q + 4 + sl != len(s):
            raise ValueError('SCT: signature length')
        out.append({'log_id': s[1:33], 'timestamp': int.from_bytes(s[33:41], 'big'), 'extensions': s[43:43 + el],
                    'hash_alg': s[q], 'sig_alg': s[q + 1], 'signature': s[q + 4:]})
    return out


def sct_signed_data(sct, issuer_spki, tbs):
    ext = sct['extensions']
    return (b'\x00\x00' + sct['timestamp'].to_bytes(8, 'big') + b'\x00\x01' + sha256(issuer_spki)
            + len(tbs).to_bytes(3, 'big') + tbs + len(ext).to_bytes(2, 'big') + ext)


def _iso_ms(s):
    m = re.fullmatch(r'(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?Z', s or '')
    if not m:
        return None
    sec = calendar.timegm(tuple(int(x) for x in m.groups()[:6]))
    frac = (m.group(7) or '0')[:3].ljust(3, '0')
    return sec * 1000 + int(frac)


def log_index(lst):
    out = {}
    for op in lst.get('operators') or []:
        for lg in (op.get('logs') or []) + (op.get('tiled_logs') or []):
            st = list((lg.get('state') or {}).items())
            state, v = st[0] if st else ('unknown', {})
            out[lg['log_id']] = {'description': lg.get('description'), 'operator': op.get('name'), 'key': lg.get('key'),
                                 'state': state, 'state_time': _iso_ms(v.get('timestamp')) if isinstance(v, dict) else None}
    return out


SCT_STATES = ('usable', 'qualified', 'readonly')


def check_scts(leaf, issuer, logs):
    ext = leaf.ext(OID['sctList'])
    if not ext:
        return {'valid': [], 'problems': ['no SCT in the certificate']}
    try:
        lst = parse_sct_list(ext['value'])
    except (ValueError, IndexError) as e:
        return {'valid': [], 'problems': ['SCT list unreadable: %s' % e]}
    tbs = precert_tbs(leaf)
    valid, problems = [], []
    for s in lst:
        lid = base64.b64encode(s['log_id']).decode('ascii')
        log = logs.get(lid)
        if not log:
            problems.append('SCT of a log not in the list: ' + lid)
            continue
        state_ok = log['state'] in SCT_STATES or (log['state'] == 'retired' and log['state_time'] is not None and s['timestamp'] < log['state_time'])
        if not state_ok:
            problems.append('SCT of %s, a log in state %s' % (log['description'], log['state']))
            continue
        if s['hash_alg'] != 4:
            problems.append('SCT of %s: hash is not SHA-256' % log['description'])
            continue
        ok = False
        try:
            key = parse_spki(unb64(log['key']))
            d = sha256(sct_signed_data(s, issuer.spki, tbs))
            if s['sig_alg'] == 3 and key['kind'] == 'ec':
                r, ss = ecdsa_der_sig(s['signature'])
                ok = ecdsa_verify(key, d, r, ss)
            elif s['sig_alg'] == 1 and key['kind'] == 'rsa':
                ok = rsa_verify(key, 'sha256', d, s['signature'])
        except (ValueError, IndexError, binascii.Error):
            ok = False
        if not ok:
            problems.append('SCT of %s does not verify' % log['description'])
            continue
        if not any(v['logId'] == lid for v in valid):
            valid.append({'logId': lid, 'log': log['description'], 'operator': log['operator'], 'timestamp': s['timestamp']})
    return {'valid': valid, 'problems': problems}


# ---------- Bitcoin block headers ----------
MAX_TARGET = 0xffff * (1 << 208) // 10000000000000


def read_header(header_hex):
    h = unhex(header_hex)
    if len(h) != 80:
        raise ValueError('a header is 80 bytes')
    bits = int.from_bytes(h[72:76], 'little')
    exp, mant = bits >> 24, bits & 0x7fffff
    target = mant >> (8 * (3 - exp)) if exp <= 3 else mant << (8 * (exp - 3))
    return {'hash': hashlib.sha256(hashlib.sha256(h).digest()).digest()[::-1].hex(), 'prev': h[4:36][::-1].hex(),
            'time': int.from_bytes(h[68:72], 'little'), 'bits': bits, 'target': target, 'negative': bool(bits & 0x800000)}


def check_header(block, max_target=MAX_TARGET):
    problems = []
    try:
        h = read_header(block.get('header'))
    except (ValueError, TypeError) as e:
        return {'ok': False, 'problems': ['header unreadable: %s' % e]}
    if h['hash'] != block.get('hash'):
        problems.append('the header does not hash to the block hash')
    if h['negative'] or h['target'] == 0 or int(h['hash'], 16) > h['target']:
        problems.append('the header does not meet its own target')
    if h['target'] > max_target:
        problems.append('the header has less work than the pinned floor')
    return {'ok': not problems, 'problems': problems, 'time': h['time'], 'prev': h['prev']}

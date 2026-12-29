const te = new TextEncoder()
export const b64u = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
export const random = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)))
export const sha = async (s: string | Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? te.encode(s) : s))
export const sha64 = async (s: string) => b64u(await sha(s))
export async function hmac(key: string | Uint8Array, msg: string | Uint8Array) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? te.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, typeof msg === 'string' ? te.encode(msg) : msg))
}
/** Compares without revealing where two values differ. */
export function same(a: string, b: string) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0 }
export const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }

// ---- Web Push: message encryption (RFC 8291) and sender identity (RFC 8292) ----
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) => (await hmac(await hmac(salt, ikm), cat(info, new Uint8Array([1])))).slice(0, len)
export async function encrypt(p256dh: string, auth: string, text: string, fixed?: { salt: Uint8Array; keys: CryptoKeyPair }) {
  const ua = unb64u(p256dh), salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const keys = fixed?.keys ?? await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer)
  const peer = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer } as never, keys.privateKey, 256))
  const ikm = await hkdf(unb64u(auth), secret, cat(te.encode('WebPush: info\0'), ua, pub), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12)
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, cat(te.encode(text), new Uint8Array([2]))))
  return cat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, body)
}
const jwts = new Map<string, { v: string; exp: number }>()
export async function vapid(aud: string, pub: string, priv: string, now = Date.now()) {
  const c = jwts.get(aud)
  if (c && c.exp > now + 36e5) return c.v
  const p = unb64u(pub), key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(p.slice(1, 33)), y: b64u(p.slice(33)), d: priv }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const exp = now + 12 * 36e5, enc = (o: unknown) => b64u(te.encode(JSON.stringify(o)))
  const t = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp: Math.floor(exp / 1000), sub: 'https://github.com/bhrugu1203/daypilot' })}`
  const v = `vapid t=${t}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(t)))}, k=${pub}`
  jwts.set(aud, { v, exp })
  return v
}
/** Only the real browser push services are contacted, so a device entry can never point somewhere else. */
export function pushHost(u: string) {
  try { const x = new URL(u); return x.protocol === 'https:' && !x.port && (/\.push\.apple\.com$/.test(x.hostname) || x.hostname === 'fcm.googleapis.com' || x.hostname === 'updates.push.services.mozilla.com' || /\.notify\.windows\.com$/.test(x.hostname)) } catch { return false }
}
/** Passkey signatures arrive in DER form. WebCrypto needs two plain 32-byte numbers. */
export function der(sig: Uint8Array) {
  let i = sig[1] & 0x80 ? 2 + (sig[1] & 0x7f) : 2
  const read = () => { const n = sig[i + 1]; let v = sig.slice(i + 2, i + 2 + n); i += 2 + n; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v.slice(-32), 32 - Math.min(32, v.length)); return o }
  return cat(read(), read())
}

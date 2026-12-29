// Optional screen lock for this device. It hides DayPilot from people who pick up an unlocked phone.
// It is a screen cover, not encryption: the device's own passcode is what protects saved data.
const K = 'lock'
interface L { salt: string; hash: string; bio?: string }
const read = (): L | null => { try { return JSON.parse(localStorage.getItem(K) || 'null') } catch { return null } }
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
async function digest(pin: string, salt: string) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 200000 }, k, 256)) }
export const lockOn = () => !!read()
export const bioOn = () => !!read()?.bio
export async function setPin(pin: string) { const salt = crypto.randomUUID(); localStorage.setItem(K, JSON.stringify({ salt, hash: await digest(pin, salt) })) }
export const clearPin = () => { localStorage.removeItem(K); localStorage.removeItem('lockFails') }
export const waitFor = () => { const n = +(localStorage.getItem('lockFails')?.split('|')[0] || 0), t = +(localStorage.getItem('lockFails')?.split('|')[1] || 0); return n < 5 ? 0 : Math.max(0, Math.ceil((t + Math.min(300, 30 * 2 ** (n - 5)) * 1000 - Date.now()) / 1000)) }
export async function tryPin(pin: string) { const l = read(); if (!l) return true; if (waitFor()) return false; const ok = await digest(pin, l.salt) === l.hash; if (ok) localStorage.removeItem('lockFails'); else localStorage.setItem('lockFails', `${+(localStorage.getItem('lockFails')?.split('|')[0] || 0) + 1}|${Date.now()}`); return ok }
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))), un = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
export const canBio = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() } catch { return false } }
export async function addBio() { const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'DayPilot lock' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'DayPilot lock', displayName: 'DayPilot lock' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } }) as PublicKeyCredential; localStorage.setItem(K, JSON.stringify({ ...read()!, bio: b64(c.rawId) })) }
export async function tryBio() { const l = read(); if (!l?.bio) return false; await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: un(l.bio) }], userVerification: 'required', timeout: 60000 } }); localStorage.removeItem('lockFails'); return true }

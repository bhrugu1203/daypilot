import { deviceTz } from '../core/dates'
import { fromIcs, hash } from '../core/ics'
import { merge } from '../core/merge'
import { reminders } from '../core/remind'
import type { AnyRec, ConflictRec } from '../core/types'
import { feedText, widgetText } from './feeds'
import { all, apply, data, ext, getMeta, now, poke, rows, saveExt, say, setMeta, setPrefs, whenChanged, type Row } from './store'
export type Status = 'local' | 'saved' | 'syncing' | 'offline' | 'pending' | 'failed' | 'signin'
export const sync = { status: 'local' as Status, username: '' as string, at: 0, error: '', vapid: '', open: false, known: false }
let cursor = 0, busy = false, again = false, timer: ReturnType<typeof setTimeout> | undefined, fails = 0

export class ApiError extends Error { constructor(public status: number, message: string, public code = '') { super(message) } }
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  try { r = await fetch('/api/' + path, { method, credentials: 'same-origin', headers: { 'x-daypilot': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), signal: AbortSignal.timeout(30000) }) } catch { throw new ApiError(0, navigator.onLine === false ? 'You are offline.' : 'DayPilot could not reach the server. Check your connection.', 'offline') }
  const t = await r.text(); let j: any = t; try { j = JSON.parse(t) } catch { /* plain text */ }
  if (!r.ok) throw new ApiError(r.status, j?.error || 'Something went wrong. Try again.', j?.code)
  return j
}
const setStatus = (s: Status, error = '') => { if (sync.status !== s || sync.error !== error) { sync.status = s; sync.error = error; poke() } }
export const dirty = () => { const l: Row[] = []; for (const r of rows.values()) if (r.dirty) l.push(r); return l }
const signedIn = () => sync.status !== 'local'

export async function start() {
  cursor = await getMeta<number>('cursor') ?? 0; sync.username = await getMeta<string>('username') ?? ''; sync.at = await getMeta<number>('syncedAt') ?? 0
  if (sync.username) sync.status = navigator.onLine === false ? 'offline' : 'syncing'
  whenChanged(() => { if (signedIn()) { if (sync.status === 'saved') setStatus('pending'); queue(800) } })
  addEventListener('online', () => queue(0)); addEventListener('offline', () => signedIn() && setStatus('offline'))
  addEventListener('focus', () => queue(200)); addEventListener('pagehide', () => dirty().length && void run())
  document.addEventListener('visibilitychange', () => { if (!document.hidden) queue(200); else if (dirty().length) void run() })
  setInterval(() => { if (!document.hidden && signedIn()) queue(0) }, 20000)
  void checkZone(); void state(); if (sync.username) queue(0)
}
export async function state() { try { const s = await api('GET', 'state'); sync.vapid = s.vapid; sync.open = s.open; sync.known = true; if (s.signedIn && !sync.username) await begin(s.username); else if (!s.signedIn && sync.username) setStatus('signin'); poke() } catch { /* offline: carry on with what is saved here */ } }
export async function begin(username: string) { sync.username = username; await setMeta('username', username); setStatus('syncing'); await run() }
export function queue(ms: number) { if (!signedIn() || sync.status === 'signin') return; clearTimeout(timer); timer = setTimeout(run, ms) }
export async function resume() { setStatus('syncing'); await run() }

const strip = (r: Row) => { const { id, type, updated, deleted } = r.rec; return { id, type, data: r.rec, base: r.seq, updated, deleted } }
interface SRow { id: string; type: string; data: string; seq: number; updated: number; deleted: number | null }
export async function run(): Promise<void> {
  if (!signedIn()) return
  if (busy) { again = true; return }
  busy = true; clearTimeout(timer)
  try {
    if (dirty().length) setStatus('syncing')
    for (let guard = 0; guard < 200; guard++) {
      const mine = dirty(); let size = 0
      const batch: Row[] = []; for (const r of mine) { size += JSON.stringify(r.rec).length; if (batch.length && (batch.length >= 300 || size > 1_200_000)) break; batch.push(r) }
      const sent = new Map(batch.map(r => [r.id, r]))
      const res = await api<{ accepted: { id: string; seq: number }[]; conflicts: SRow[]; rows: SRow[]; cursor: number; more: boolean }>('POST', 'sync', { cursor, changes: batch.map(strip) })
      const out: Row[] = []
      for (const a of res.accepted) { const cur = rows.get(a.id), s = sent.get(a.id)!; if (!cur) continue; out.push(cur === s ? { id: a.id, rec: cur.rec, seq: a.seq } : { ...cur, seq: a.seq, dirty: 1, base: s.rec }) } // edited again while it was sending
      const kept = [apply(out), incoming(res.conflicts), incoming(res.rows)]
      if ((await Promise.all(kept)).includes(false)) throw new ApiError(0, 'This device is out of storage space.', 'storage') // the bookmark only moves once the items are safely stored
      cursor = res.cursor; await setMeta('cursor', cursor)
      if (!res.more && !dirty().length) break
    }
    sync.at = Date.now(); void setMeta('syncedAt', sync.at); fails = 0
    setStatus(dirty().length ? 'pending' : 'saved')
    void publish()
  } catch (e) {
    const x = e as ApiError
    if (x.code === 'auth') { setStatus('signin', 'Please sign in again to keep syncing.') } else if (x.code === 'offline') setStatus('offline'); else setStatus('failed', x.message || 'Sync did not finish.')
    if (x.code !== 'auth') queue(Math.min(300000, 5000 * 2 ** fails++))
  } finally { busy = false; if (again) { again = false; queue(100) } }
}
const NOTE = new Set(['event', 'task', 'payment', 'admin', 'goal', 'note'])
/** Takes in server versions. If this device also has unsaved edits, both sets of edits are kept. */
export function incoming(list: SRow[]): Promise<boolean> {
  const out: Row[] = []
  for (const s of list) {
    const cur = rows.get(s.id), theirs = JSON.parse(s.data) as AnyRec
    if (s.deleted) theirs.deleted = s.deleted
    if (cur && s.seq <= cur.seq) continue
    if (!cur?.dirty) { out.push({ id: s.id, rec: theirs, seq: s.seq }); continue }
    if (s.id === 'settings' && !cur.base) { out.push({ id: s.id, rec: theirs, seq: s.seq }); continue } // a new device adopts your existing settings
    const m = merge((cur.base ?? {}) as never, cur.rec as never, theirs as never), rec = m.rec as unknown as AnyRec
    const same = JSON.stringify(sorted(rec)) === JSON.stringify(sorted(theirs))
    out.push(same ? { id: s.id, rec: theirs, seq: s.seq } : { id: s.id, rec, seq: s.seq, dirty: 1, base: theirs })
    if (cur.base && NOTE.has(rec.type)) for (const c of m.clashes) { const t = Date.now(), id = `cf:${s.id}:${c.field}:${t}`; out.push({ id, seq: 0, dirty: 1, rec: { id, type: 'conflict', created: t, updated: t, rid: s.id, field: c.field, kept: c.kept, other: c.other, title: (rec as any).title ?? (rec as any).name ?? '' } as ConflictRec }) }
  }
  if (out.some(r => r.rec.type === 'conflict')) say('The same item was changed on two devices. Both versions were kept.', {})
  return apply(out)
}
const sorted = (o: any): any => { const { updated: _u, ...r } = o; return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined).sort(([a], [b]) => a < b ? -1 : 1)) }

let pubTimer: ReturnType<typeof setTimeout> | undefined
/** Sends the reminder schedule and the private feeds, only when something in them changed. */
function publish() { clearTimeout(pubTimer); pubTimer = setTimeout(() => void upload(), 1200) }
async function upload() {
    if (sync.status !== 'saved') return
    try {
      const list = reminders(data, Date.now()), day = now().date, h = hash(JSON.stringify(list)) + day
      if (h !== await getMeta('remHash')) { await api('PUT', 'reminders', { cursor, list }); await setMeta('remHash', h) }
      for (const [k, on, f] of [['ics', data.settings.feedToken, feedText], ['widget', data.settings.widgetToken, widgetText]] as const) if (on) { const t = f(data), x = hash(t) + on.slice(0, 6); if (x !== await getMeta('feed:' + k)) { await api('PUT', 'feeds/' + k, t); await setMeta('feed:' + k, x) } }
    } catch (e) { if ((e as ApiError).code === 'stale') queue(500) }
    void refreshCalendars()
}
export const republish = async () => { await setMeta('remHash', undefined); await setMeta('feed:ics', undefined); await setMeta('feed:widget', undefined); await run(); for (let i = 0; i < 40 && sync.status !== 'saved'; i++) await new Promise(r => setTimeout(r, 150)); clearTimeout(pubTimer); await upload() }

export async function refreshCalendars(force = false) {
  if (!signedIn() || sync.status === 'offline') return
  for (const c of all('calendar')) {
    const old = ext.get(c.id)
    if (!force && old && Date.now() - old.at < 36e5) continue
    try {
      const { events } = fromIcs(await api<string>('POST', 'fetch-calendar', { url: c.url }), data.settings.tz, 8000)
      await saveExt({ id: c.id, at: Date.now(), events: events.map(({ notes: _n, uid, ...e }) => ({ ...e, id: 'x:' + hash(c.id + uid), calId: c.id })) })
    } catch (e) { await saveExt({ id: c.id, events: old?.events || [], at: Date.now() - 30 * 6e4, error: (e as Error).message }) }
  }
  for (const id of ext.keys()) if (!all('calendar').some(c => c.id === id)) await saveExt(id)
}
async function checkZone() {
  const f = () => { const z = deviceTz(), s = data.settings; if (!s.tzManual && rows.has('settings') && s.tz !== z) setPrefs({ tz: z }, `Timezone is now ${z.split('/').pop()!.replace(/_/g, ' ')}`) }
  f(); addEventListener('focus', f)
}

// ---- sign in ----
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const un = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
export const salt = () => b64(crypto.getRandomValues(new Uint8Array(16)))
/** The password never leaves the device. Only this one-way result is sent. */
export async function stretch(password: string, s: string) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: un(s), iterations: 600000 }, k, 256)) }
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), x => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[x % 31]).join('').replace(/(.{5})(?=.)/g, '$1-')
export const codeKey = async (c: string) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(c.toUpperCase().replace(/[^A-Z0-9]/g, ''))))
export async function signUp(username: string, password: string, code: string) { const s = salt(), rc = newCode(); await api('POST', 'signup', { username, salt: s, auth: await stretch(password, s), recovery: await codeKey(rc), code }); await setMeta('cursor', 0); cursor = 0; await begin(username.trim()); return rc }
export async function authFor(username: string, password: string) { const { salt: s } = await api('POST', 'salt', { username }); return stretch(password, s) }
export async function signIn(username: string, password: string) { await api('POST', 'login', { username, auth: await authFor(username, password) }); await joined(username) }
export async function recover(username: string, code: string, password: string) { const s = salt(), rc = newCode(); await api('POST', 'recover', { username, recovery: await codeKey(code), salt: s, auth: await stretch(password, s), newRecovery: await codeKey(rc) }); await joined(username); return rc }
async function joined(username: string) { if (username.toLowerCase() !== sync.username.toLowerCase()) { cursor = 0; await setMeta('cursor', 0) } await begin(username.trim()) }
export async function addPasskey() {
  const { challenge, rpId } = await api('POST', 'passkey/challenge'), c = await navigator.credentials.create({ publicKey: { challenge: un(challenge), rp: { id: rpId, name: 'DayPilot' }, user: { id: new TextEncoder().encode(sync.username), name: sync.username, displayName: sync.username }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, timeout: 120000 } }) as PublicKeyCredential
  const r = c.response as AuthenticatorAttestationResponse; await api('POST', 'passkey/register', { id: c.id, clientData: b64(r.clientDataJSON), authData: b64(r.getAuthenticatorData()), spki: b64(r.getPublicKey()!) })
}
export async function passkeySignIn() {
  const { challenge, rpId } = await api('POST', 'passkey/challenge'), c = await navigator.credentials.get({ publicKey: { challenge: un(challenge), rpId, userVerification: 'required', timeout: 120000 } }) as PublicKeyCredential, r = c.response as AuthenticatorAssertionResponse
  await api('POST', 'passkey/login', { id: c.id, clientData: b64(r.clientDataJSON), authData: b64(r.authenticatorData), signature: b64(r.signature) }); const s = await api('GET', 'state'); await joined(s.username)
}
export async function signOut() { try { await api('POST', 'logout') } catch { /* offline: the local copy is still removed */ } }

// ---- notifications on this device ----
export const isPhone = () => /iPhone|iPad|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
type PM = { subscribe(o: PushSubscriptionOptionsInit): Promise<PushSubscription>; getSubscription(): Promise<PushSubscription | null> }
export const pushManager = async (): Promise<PM | null> => { const w = (window as any).pushManager as PM | undefined; if (w) return w; if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null; return (await navigator.serviceWorker.ready).pushManager }
export const canPush = () => 'Notification' in window && ('PushManager' in window || 'pushManager' in window)
export const thisEndpoint = async () => { try { return (await (await pushManager())?.getSubscription())?.endpoint } catch { return undefined } }
export async function enablePush(name?: string) {
  if (!canPush()) throw new Error(isPhone() && !standalone() ? 'On iPhone, first add DayPilot to your Home Screen, then open it from there.' : 'This browser does not support notifications. Use Safari on iPhone or Mac.')
  const p = await Notification.requestPermission(); if (p !== 'granted') throw new Error('Notifications are blocked. Open your device settings, find DayPilot under Notifications and allow them.')
  if (!sync.vapid) await state()
  const pm = await pushManager(); if (!pm) throw new Error('Notifications are not ready yet. Close DayPilot, open it again and retry.')
  let s = await pm.getSubscription(); const old = await getMeta<string>('endpoint')
  s ??= await pm.subscribe({ userVisibleOnly: true, applicationServerKey: un(sync.vapid) })
  const j = s.toJSON(); await api('POST', 'devices', { endpoint: s.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, name: name || (isPhone() ? /iPad/.test(navigator.userAgent) ? 'iPad' : 'iPhone' : 'MacBook'), kind: isPhone() ? 'phone' : 'mac', old })
  await setMeta('endpoint', s.endpoint)
}
/** Browsers sometimes replace the address silently. Check on launch so reminders keep arriving. */
export async function keepPush() { if (!signedIn() || !canPush() || Notification.permission !== 'granted' || !await getMeta('endpoint')) return; try { const cur = await thisEndpoint(); if (!cur || cur !== await getMeta('endpoint')) await enablePush() } catch { /* shown in settings */ } }

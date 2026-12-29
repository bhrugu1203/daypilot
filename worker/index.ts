import { b64u, der, encrypt, hmac, pushHost, random, same, sha, sha64, unb64u, vapid, cat } from './crypto'
import { quickAdd } from './quick'

export interface Env { DB: D1Database; ASSETS: Fetcher; PEPPER: string; SETUP_CODE: string; VAPID_PUBLIC: string; VAPID_PRIVATE: string }
class Bad extends Error { constructor(public status: number, message: string, public code = '') { super(message) } }
const H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
const json = (x: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(x), { status, headers: { ...H, ...h } })
const YEAR = 400 * 86400, DAY = 864e5
const str = (v: unknown, max: number, name: string) => { if (typeof v !== 'string' || !v || v.length > max) throw new Bad(400, `Please check ${name}.`); return v }

async function read(req: Request, max = 2_000_000): Promise<any> {
  if (+(req.headers.get('content-length') || 0) > max) throw new Bad(413, 'That is too large to save at once.')
  const t = await req.text()
  if (t.length > max) throw new Bad(413, 'That is too large to save at once.')
  try { const v = JSON.parse(t || '{}'); if (v && typeof v === 'object') return v } catch { /* handled below */ }
  throw new Bad(400, 'That request could not be read.')
}
async function limit(env: Env, key: string, max: number, minutes: number) {
  const now = Date.now(), k = b64u(await hmac(env.PEPPER, 'rl:' + key))
  const r = await env.DB.prepare('INSERT INTO attempts(k,n,reset) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset<?3 THEN 1 ELSE n+1 END, reset=CASE WHEN reset<?3 THEN ?2 ELSE reset END RETURNING n').bind(k, now + minutes * 60000, now).first<{ n: number }>()
  if (r && r.n > max) throw new Bad(429, `Too many tries. Wait ${minutes} minutes and try again.`)
}
const cookie = (v: string, age: number, url: URL) => `dp_session=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}`
const token = (req: Request) => req.headers.get('cookie')?.match(/(?:^|;\s*)dp_session=([\w-]+)/)?.[1]
async function user(req: Request, env: Env): Promise<string | null> {
  const t = token(req)
  if (!t) return null
  const h = await sha64(t), r = await env.DB.prepare('SELECT user_id,seen FROM sessions WHERE hash=?').bind(h).first<{ user_id: string; seen: number }>()
  if (!r || r.seen < Date.now() - YEAR * 1000) return null
  if (r.seen < Date.now() - DAY) await env.DB.prepare('UPDATE sessions SET seen=? WHERE hash=?').bind(Date.now(), h).run()
  return r.user_id
}
const deviceName = (req: Request) => { const u = req.headers.get('user-agent') || ''; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android phone' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'Browser' }
async function session(env: Env, uid: string, req: Request, url: URL) {
  const t = random(32), now = Date.now()
  await env.DB.prepare('INSERT INTO sessions(hash,user_id,name,created,seen) VALUES(?,?,?,?,?)').bind(await sha64(t), uid, deviceName(req), now, now).run()
  return { 'set-cookie': cookie(t, YEAR, url) }
}
const secretHash = async (env: Env, kind: string, v: string) => b64u(await hmac(env.PEPPER, kind + ':' + v))

const app: ExportedHandler<Env> = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), p = url.pathname
    try {
      if (p.startsWith('/cal/')) return await calendar(req, env, p)
      // Real files are served before this code runs, so anything else does not exist: pages go home, files are honestly missing.
      if (!p.startsWith('/api/')) return req.method === 'GET' && !/\.\w+$/.test(p) && p !== '/' ? new Response(null, { status: 302, headers: { location: '/', 'cache-control': 'no-store' } }) : new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain' } })
      return await api(req, env, url, p.slice(5), ctx)
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message, code: e.code }, e.status)
      const m = String(e)
      console.error('request failed', p.replace(/\/cal\/.*/, '/cal/…'), m.slice(0, 200))
      if (/exceeded|quota|limit/i.test(m)) return json({ error: 'The free daily limit was reached. Your changes are safe on this device and will sync tomorrow.', code: 'quota' }, 503)
      return json({ error: 'Something went wrong on the server. Your changes are safe on this device.' }, 500)
    }
  },
  async scheduled(_e, env) { await deliver(env, Date.now()) },
}
export default app

async function api(req: Request, env: Env, url: URL, path: string, _ctx: ExecutionContext): Promise<Response> {
  const m = req.method, db = env.DB, now = Date.now(), ip = req.headers.get('cf-connecting-ip') || 'local'
  // Links used by Shortcuts and widgets carry their own private key instead of a sign-in.
  if (path === 'quick' && m === 'POST') { const uid = await keyUser(env, req, url, 'quick'); await limit(env, 'quick' + uid, 60, 10); return quickAdd(env, uid, await read(req, 4000), json) }
  if (path === 'widget' && m === 'GET') return widget(env, req, url)
  if (path === 'speak' && m === 'GET') return speak(env, req, url)

  if (m !== 'GET') { // blocks other websites from sending requests as you
    const o = req.headers.get('origin')
    if (req.headers.get('x-daypilot') !== '1' || (o && o !== url.origin)) throw new Bad(403, 'This request was blocked for your safety.')
  }
  if (path === 'state') {
    const uid = await user(req, env)
    const n = uid ? 1 : (await db.prepare('SELECT count(*) n FROM users').first<{ n: number }>())!.n
    const u = uid && await db.prepare('SELECT username FROM users WHERE id=?').bind(uid).first<{ username: string }>()
    return json({ signedIn: !!uid, username: u ? u.username : null, open: n === 0, vapid: env.VAPID_PUBLIC })
  }
  if (path === 'signup' && m === 'POST') {
    await limit(env, 'signup' + ip, 10, 15)
    const b = await read(req, 5000), name = str(b.username, 40, 'the username').trim()
    if (!/^[\w.@-]{3,40}$/.test(name)) throw new Bad(400, 'Use 3 to 40 letters, numbers, dots or dashes for the username.')
    str(b.salt, 60, 'the password'); str(b.auth, 100, 'the password'); str(b.recovery, 100, 'the recovery code')
    if (!same(await sha64(String(b.code || '').trim().toUpperCase()), await sha64(env.SETUP_CODE))) throw new Bad(403, 'That setup code is not right.', 'code')
    const id = random(12)
    const r = await db.prepare('INSERT INTO users(id,username,salt,auth,recovery,created) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM users)').bind(id, name, b.salt, await secretHash(env, 'auth', b.auth), await secretHash(env, 'rec', b.recovery), now).run()
    if (!r.meta.changes) throw new Bad(403, 'This DayPilot already has an account. Sign in instead.', 'closed')
    return json({ ok: true }, 200, await session(env, id, req, url))
  }
  if (path === 'salt' && m === 'POST') {
    const b = await read(req, 1000), u = await db.prepare('SELECT salt FROM users WHERE username=?').bind(str(b.username, 40, 'the username').trim()).first<{ salt: string }>()
    return json({ salt: u?.salt ?? b64u((await hmac(env.PEPPER, 'salt:' + b.username.trim().toLowerCase())).slice(0, 16)) }) // same answer shape for unknown names
  }
  if (path === 'login' && m === 'POST') {
    const b = await read(req, 2000), name = str(b.username, 40, 'the username').trim()
    await limit(env, 'login' + ip, 10, 15); await limit(env, 'loginu' + name.toLowerCase(), 60, 60)
    const u = await db.prepare('SELECT id,auth FROM users WHERE username=?').bind(name).first<{ id: string; auth: string }>(), h = await secretHash(env, 'auth', str(b.auth, 100, 'the password'))
    if (!u || !same(u.auth, h)) throw new Bad(401, 'The username or password is not right.', 'login')
    return json({ ok: true }, 200, await session(env, u.id, req, url))
  }
  if (path === 'recover' && m === 'POST') {
    await limit(env, 'rec' + ip, 6, 60)
    const b = await read(req, 2000), u = await db.prepare('SELECT id,recovery FROM users WHERE username=?').bind(str(b.username, 40, 'the username').trim()).first<{ id: string; recovery: string }>()
    if (!u || !same(u.recovery, await secretHash(env, 'rec', str(b.recovery, 100, 'the recovery code')))) throw new Bad(401, 'The username or recovery code is not right.', 'login')
    await db.batch([db.prepare('UPDATE users SET salt=?,auth=?,recovery=? WHERE id=?').bind(str(b.salt, 60, 'the password'), await secretHash(env, 'auth', str(b.auth, 100, 'the password')), await secretHash(env, 'rec', str(b.newRecovery, 100, 'the recovery code')), u.id), db.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id)])
    return json({ ok: true }, 200, await session(env, u.id, req, url))
  }
  if (path === 'passkey/challenge' && m === 'POST') {
    await limit(env, 'pk' + ip, 30, 15)
    const c = random(32); await db.prepare('INSERT INTO challenges(value,user_id,expires) VALUES(?,?,?)').bind(c, await user(req, env), now + 3e5).run()
    return json({ challenge: c, rpId: url.hostname })
  }
  if (path === 'passkey/login' && m === 'POST') {
    await limit(env, 'pkl' + ip, 20, 15)
    const b = await read(req, 8000), k = await db.prepare('SELECT * FROM passkeys WHERE id=?').bind(str(b.id, 400, 'the passkey')).first<{ id: string; user_id: string; spki: string; counter: number }>()
    const auth = await checkClient(db, b, 'webauthn.get', url), no = new Bad(401, 'That passkey did not work. Use your password instead.', 'login')
    if (!k || !(auth[32] & 4)) throw no
    const key = await crypto.subtle.importKey('spki', unb64u(k.spki), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, der(unb64u(str(b.signature, 300, 'the passkey'))), cat(auth, await sha(unb64u(b.clientData))))) throw no
    const n = new DataView(auth.buffer, auth.byteOffset).getUint32(33)
    if (n && n <= k.counter) throw no
    await db.prepare('UPDATE passkeys SET counter=? WHERE id=?').bind(n, k.id).run()
    return json({ ok: true }, 200, await session(env, k.user_id, req, url))
  }
  if (path === 'logout' && m === 'POST') { const t = token(req); if (t) await db.prepare('DELETE FROM sessions WHERE hash=?').bind(await sha64(t)).run(); return json({ ok: true }, 200, { 'set-cookie': cookie('', 0, url) }) }

  const uid = await user(req, env)
  if (!uid) throw new Bad(401, 'Please sign in again.', 'auth')
  const confirm = async (auth: unknown) => { await limit(env, 'conf' + uid, 10, 15); const u = await db.prepare('SELECT auth FROM users WHERE id=?').bind(uid).first<{ auth: string }>(); if (!u || !same(u.auth, await secretHash(env, 'auth', str(auth, 100, 'the password')))) throw new Bad(403, 'That password is not right.', 'password') }

  if (path === 'sync' && m === 'POST') return sync(db, uid, await read(req))
  if (path === 'reminders' && m === 'PUT') return putReminders(db, uid, await read(req), now)
  if (path === 'reminders' && m === 'GET') {
    const r = await db.prepare("SELECT key,fire_at,title,body,url,status,sent_at,kind,ref,occ FROM reminders WHERE user_id=? AND status<>'pending' ORDER BY fire_at DESC LIMIT 100").bind(uid).all()
    const n = await db.prepare("SELECT count(*) n, min(fire_at) next FROM reminders WHERE user_id=? AND status='pending'").bind(uid).first()
    return json({ sent: r.results, pending: n })
  }
  if (path === 'account' && m === 'GET') {
    const [u, s, d, k, f] = await db.batch<any>([db.prepare('SELECT username,created FROM users WHERE id=?').bind(uid), db.prepare('SELECT hash,name,created,seen FROM sessions WHERE user_id=? ORDER BY seen DESC').bind(uid), db.prepare('SELECT id,name,kind,enabled,created,last_ok,last_error,endpoint FROM devices WHERE user_id=? ORDER BY created').bind(uid), db.prepare('SELECT id,name,created FROM passkeys WHERE user_id=?').bind(uid), db.prepare('SELECT kind,updated FROM feeds WHERE user_id=?').bind(uid)])
    const me = await sha64(token(req)!)
    return json({ user: u.results[0], sessions: s.results.map((x: any) => ({ id: x.hash.slice(0, 16), name: x.name, seen: x.seen, created: x.created, current: x.hash === me })), devices: d.results, passkeys: k.results, feeds: f.results })
  }
  if (path === 'sessions/end' && m === 'POST') { const b = await read(req, 200), me = await sha64(token(req)!); if (b.id) await db.prepare('DELETE FROM sessions WHERE user_id=? AND substr(hash,1,16)=?').bind(uid, String(b.id)).run(); else await db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').bind(uid, me).run(); return json({ ok: true }) }
  if (path === 'password' && m === 'POST') {
    const b = await read(req, 2000); await confirm(b.auth)
    await db.batch([db.prepare('UPDATE users SET salt=?,auth=? WHERE id=?').bind(str(b.salt, 60, 'the password'), await secretHash(env, 'auth', str(b.newAuth, 100, 'the password')), uid), db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').bind(uid, await sha64(token(req)!))])
    return json({ ok: true })
  }
  if (path === 'recovery' && m === 'POST') { const b = await read(req, 2000); await confirm(b.auth); await db.prepare('UPDATE users SET recovery=? WHERE id=?').bind(await secretHash(env, 'rec', str(b.recovery, 100, 'the recovery code')), uid).run(); return json({ ok: true }) }
  if (path === 'account/delete' && m === 'POST') { // removes every trace, then sign-up opens again
    const b = await read(req, 2000); await confirm(b.auth)
    await db.batch([...['records', 'reminders', 'devices', 'feeds', 'passkeys', 'sessions'].map(t => db.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(uid)), db.prepare('DELETE FROM users WHERE id=?').bind(uid)])
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0, url) })
  }
  if (path === 'passkey/register' && m === 'POST') {
    const b = await read(req, 8000), auth = await checkClient(db, b, 'webauthn.create', url, uid)
    if (!(auth[32] & 0x40)) throw new Bad(400, 'That passkey could not be saved.')
    const spki = str(b.spki, 400, 'the passkey'); await crypto.subtle.importKey('spki', unb64u(spki), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    await db.prepare('INSERT INTO passkeys(id,user_id,spki,name,created) VALUES(?,?,?,?,?)').bind(str(b.id, 400, 'the passkey'), uid, spki, deviceName(req), now).run()
    return json({ ok: true })
  }
  if (path === 'passkey/remove' && m === 'POST') { const b = await read(req, 1000); await db.prepare('DELETE FROM passkeys WHERE id=? AND user_id=?').bind(String(b.id), uid).run(); return json({ ok: true }) }

  if (path === 'devices' && m === 'POST') {
    const b = await read(req, 3000), ep = str(b.endpoint, 1000, 'the notification address')
    if (!pushHost(ep)) throw new Bad(400, 'This browser uses a notification service DayPilot does not know.')
    if (unb64u(str(b.p256dh, 120, 'the key')).length !== 65 || unb64u(str(b.auth, 40, 'the key')).length !== 16) throw new Bad(400, 'This browser sent an unusual notification key.')
    const n = await db.prepare('SELECT count(*) n FROM devices WHERE user_id=?').bind(uid).first<{ n: number }>()
    if (n!.n >= 10) throw new Bad(400, 'You already have 10 devices. Remove one first.')
    const kind = b.kind === 'phone' || b.kind === 'mac' ? b.kind : 'other', id = random(9)
    if (typeof b.old === 'string') await db.prepare('DELETE FROM devices WHERE user_id=? AND endpoint=? AND endpoint<>?').bind(uid, b.old, ep).run()
    await db.prepare('INSERT INTO devices(id,user_id,name,kind,endpoint,p256dh,auth,origin,created) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,origin=excluded.origin,enabled=1,last_error=NULL').bind(id, uid, str(b.name, 60, 'the device name'), kind, ep, b.p256dh, b.auth, url.origin, now).run()
    return json({ ok: true })
  }
  const dm = path.match(/^devices\/([\w-]{8,20})(\/test)?$/)
  if (dm) {
    const d = await db.prepare('SELECT * FROM devices WHERE id=? AND user_id=?').bind(dm[1], uid).first<Dev>()
    if (!d) throw new Bad(404, 'That device is no longer registered.')
    if (dm[2] && m === 'POST') {
      await limit(env, 'test' + uid, 20, 10)
      const r = await send(env, d, { title: 'DayPilot is connected', body: `Reminders will arrive on this ${d.kind === 'phone' ? 'phone' : 'computer'}.`, url: '/?go=notifications', key: 'test' })
      await mark(db, d, r, now)
      if (!r.ok) throw new Bad(502, r.gone ? 'This device stopped accepting notifications. Turn them on again from that device.' : 'The notification service did not accept the test. Try again in a minute.')
      return json({ ok: true })
    }
    if (m === 'DELETE') { await db.prepare('DELETE FROM devices WHERE id=? AND user_id=?').bind(d.id, uid).run(); return json({ ok: true }) }
    if (m === 'POST') { const b = await read(req, 500); await db.prepare('UPDATE devices SET name=?,enabled=?,kind=? WHERE id=? AND user_id=?').bind(b.name ? str(b.name, 60, 'the device name') : d.name, b.enabled === undefined ? d.enabled : b.enabled ? 1 : 0, ['phone', 'mac', 'other'].includes(b.kind) ? b.kind : d.kind, d.id, uid).run(); return json({ ok: true }) }
  }
  const fm = path.match(/^feeds\/(ics|widget|quick)$/)
  if (fm) {
    if (m === 'POST') { const t = random(32); await db.batch([db.prepare('DELETE FROM feeds WHERE user_id=? AND kind=?').bind(uid, fm[1]), db.prepare('INSERT INTO feeds(hash,user_id,kind,updated) VALUES(?,?,?,?)').bind(await sha64(t), uid, fm[1], now)]); return json({ token: t }) }
    if (m === 'DELETE') { await db.prepare('DELETE FROM feeds WHERE user_id=? AND kind=?').bind(uid, fm[1]).run(); return json({ ok: true }) }
    if (m === 'PUT') { const t = await req.text(); if (t.length > 1_900_000) throw new Bad(413, 'The calendar is too large to share. Choose fewer categories.'); const r = await db.prepare('UPDATE feeds SET body=?,updated=? WHERE user_id=? AND kind=?').bind(t, now, uid, fm[1]).run(); return json({ ok: true, on: !!r.meta.changes }) }
  }
  if (path === 'fetch-calendar' && m === 'POST') { await limit(env, 'ics' + uid, 60, 60); return fetchCalendar(str((await read(req, 3000)).url, 2000, 'the calendar link')) }
  throw new Bad(404, 'Not found.')
}

async function checkClient(db: D1Database, b: any, type: string, url: URL, uid?: string): Promise<Uint8Array> {
  const bad = new Bad(401, 'That passkey did not work.', 'login')
  let c: { type: string; challenge: string; origin: string }
  try { c = JSON.parse(new TextDecoder().decode(unb64u(str(b.clientData, 3000, 'the passkey')))) } catch { throw bad }
  const used = await db.prepare('DELETE FROM challenges WHERE value=? RETURNING user_id,expires').bind(String(c.challenge)).first<{ user_id: string | null; expires: number }>() // each one works once
  if (!used || used.expires < Date.now() || (uid && used.user_id !== uid) || c.type !== type || c.origin !== url.origin) throw bad
  const a = unb64u(str(b.authData, 3000, 'the passkey'))
  if (a.length < 37 || !(a[32] & 1) || b64u(a.slice(0, 32)) !== b64u(await sha(url.hostname))) throw bad
  return a
}

/** Saves changes and returns anything new. A change is only accepted if it was based on the
 *  version stored here. Otherwise the current version is returned and the app merges the two. */
async function sync(db: D1Database, uid: string, b: any): Promise<Response> {
  const cursor = Number.isInteger(b.cursor) && b.cursor >= 0 ? b.cursor : 0, ch = Array.isArray(b.changes) ? b.changes : []
  if (ch.length > 500) throw new Bad(400, 'Too many changes at once.')
  let accepted: { id: string; seq: number }[] = [], conflicts: unknown[] = []
  if (ch.length) {
    const seen = new Set<string>()
    for (const c of ch) {
      if (typeof c?.id !== 'string' || !c.id || c.id.length > 200 || seen.has(c.id) || typeof c.type !== 'string' || !/^[a-z]{2,20}$/.test(c.type) || typeof c.data !== 'object' || !c.data || !Number.isFinite(c.updated)) throw new Bad(400, 'One of the changes could not be read.')
      seen.add(c.id)
    }
    const list = JSON.stringify(ch.map((c: any) => ({ i: c.id, t: c.type, d: c.data, b: c.base || 0, u: Math.min(c.updated, Date.now() + 6e4), x: c.deleted || null })))
    const [, r] = await db.batch<{ id: string; seq: number }>([
      db.prepare('UPDATE users SET seq=seq+? WHERE id=?').bind(ch.length, uid),
      db.prepare(`INSERT INTO records(user_id,id,type,data,seq,updated,deleted)
        SELECT ?1, value->>'$.i', value->>'$.t', value->'$.d', (SELECT seq FROM users WHERE id=?1)-?2+key+1, value->>'$.u', value->>'$.x' FROM json_each(?3)
        WHERE COALESCE((SELECT seq FROM records r WHERE r.user_id=?1 AND r.id=value->>'$.i'),0)=value->>'$.b'
        ON CONFLICT(user_id,id) DO UPDATE SET type=excluded.type,data=excluded.data,seq=excluded.seq,updated=excluded.updated,deleted=excluded.deleted
        RETURNING id,seq`).bind(uid, ch.length, list),
    ])
    accepted = r.results
    const ok = new Set(accepted.map(x => x.id)), miss = ch.filter((c: any) => !ok.has(c.id)).map((c: any) => c.id)
    if (miss.length) conflicts = (await db.prepare('SELECT id,type,data,seq,updated,deleted FROM records WHERE user_id=?1 AND id IN (SELECT value FROM json_each(?2))').bind(uid, JSON.stringify(miss)).all()).results
  }
  const rows = (await db.prepare('SELECT id,type,data,seq,updated,deleted FROM records WHERE user_id=? AND seq>? ORDER BY seq LIMIT 501').bind(uid, cursor).all<{ seq: number }>()).results
  const more = rows.length > 500; if (more) rows.pop()
  return json({ accepted, conflicts, rows, cursor: rows.length ? rows[rows.length - 1].seq : cursor, more })
}

async function putReminders(db: D1Database, uid: string, b: any, now: number): Promise<Response> {
  if (!Array.isArray(b.list) || b.list.length > 1500) throw new Bad(400, 'The reminder list could not be read.')
  // Only a device that has seen every change may replace the schedule.
  const top = await db.prepare('SELECT COALESCE(max(seq),0) s FROM records WHERE user_id=?').bind(uid).first<{ s: number }>()
  if (top!.s !== b.cursor) throw new Bad(409, 'Newer changes exist.', 'stale')
  const T = new Set(['both', 'phone', 'mac'])
  const list = JSON.stringify(b.list.filter((r: any) => r && typeof r.key === 'string' && r.key.length < 300 && Number.isFinite(r.fire) && T.has(r.target)).map((r: any) => ({ k: r.key, f: Math.round(r.fire), t: String(r.title).slice(0, 200), b: String(r.body ?? '').slice(0, 500), u: String(r.url || '/').startsWith('/') ? String(r.url || '/').slice(0, 400) : '/', g: r.target, r: String(r.ref ?? '').slice(0, 200), o: String(r.occ ?? '').slice(0, 60), d: String(r.kind ?? '').slice(0, 12) })))
  await db.batch([
    db.prepare(`INSERT INTO reminders(user_id,key,fire_at,next_at,title,body,url,target,ref,occ,kind)
      SELECT ?1,value->>'$.k',value->>'$.f',value->>'$.f',value->>'$.t',value->>'$.b',value->>'$.u',value->>'$.g',value->>'$.r',value->>'$.o',value->>'$.d' FROM json_each(?2) WHERE 1
      ON CONFLICT(user_id,key) DO UPDATE SET status=CASE WHEN fire_at<>excluded.fire_at THEN 'pending' ELSE status END, attempts=CASE WHEN fire_at<>excluded.fire_at THEN 0 ELSE attempts END, sent_to=CASE WHEN fire_at<>excluded.fire_at THEN '' ELSE sent_to END,
        next_at=CASE WHEN fire_at<>excluded.fire_at THEN excluded.fire_at ELSE next_at END, fire_at=excluded.fire_at,title=excluded.title,body=excluded.body,url=excluded.url,target=excluded.target
      WHERE fire_at<>excluded.fire_at OR (status='pending' AND (title<>excluded.title OR body<>excluded.body OR url<>excluded.url OR target<>excluded.target))`).bind(uid, list),
    // Anything not in the new list was edited, finished or deleted, so it must not ring. Reminders that are due right now are left alone.
    db.prepare(`DELETE FROM reminders WHERE user_id=?1 AND status='pending' AND fire_at>?3 AND key NOT IN (SELECT value->>'$.k' FROM json_each(?2))`).bind(uid, list, now),
    // Due this very minute, but already finished, paid or deleted: do not ring.
    db.prepare(`DELETE FROM reminders WHERE user_id=?1 AND status='pending' AND fire_at<=?2 AND (
      EXISTS (SELECT 1 FROM records r WHERE r.user_id=?1 AND r.id=reminders.ref AND (r.deleted IS NOT NULL OR r.data->>'$.done' IS NOT NULL))
      OR EXISTS (SELECT 1 FROM records r WHERE r.user_id=?1 AND r.id='ps:'||reminders.ref||':'||reminders.occ AND r.deleted IS NULL AND r.data->>'$.status' IN ('paid','skipped','cancelled')))`).bind(uid, now),
  ])
  return json({ ok: true })
}

interface Dev { id: string; user_id: string; name: string; kind: string; endpoint: string; p256dh: string; auth: string; origin: string; enabled: number }
interface Row { user_id: string; key: string; fire_at: number; title: string; body: string; url: string; target: string; attempts: number; sent_to: string }
async function send(env: Env, d: Dev, n: { title: string; body: string; url: string; key: string; badge?: number }): Promise<{ ok: boolean; gone: boolean; why: string }> {
  try {
    const nav = d.origin + n.url + (n.key === 'test' ? '' : `${n.url.includes('?') ? '&' : '?'}rem=${encodeURIComponent(n.key)}`)
    // Safari shows this by itself ("declarative" push). Other browsers hand it to the service worker.
    const text = JSON.stringify({ web_push: 8030, notification: { title: n.title, body: n.body, navigate: nav, tag: n.key.slice(0, 120), silent: false, lang: 'en-US', dir: 'ltr', data: { url: nav, key: n.key } } })
    const r = await fetch(d.endpoint, { method: 'POST', body: await encrypt(d.p256dh, d.auth, text), headers: { authorization: await vapid(new URL(d.endpoint).origin, env.VAPID_PUBLIC, env.VAPID_PRIVATE), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200', urgency: 'high', topic: (await sha64(n.key)).slice(0, 32) } })
    await r.body?.cancel()
    return { ok: r.ok, gone: r.status === 404 || r.status === 410, why: r.ok ? '' : `status ${r.status}` }
  } catch (e) { return { ok: false, gone: false, why: 'network' } }
}
const mark = (db: D1Database, d: Dev, r: { ok: boolean; gone: boolean; why: string }, now: number) => r.ok ? db.prepare('UPDATE devices SET last_ok=?,last_error=NULL WHERE id=?').bind(now, d.id).run() : db.prepare('UPDATE devices SET last_error=?,enabled=CASE WHEN ? THEN 0 ELSE enabled END WHERE id=?').bind(r.gone ? 'gone' : r.why, r.gone ? 1 : 0, d.id).run()

/** Runs every minute on the server, so reminders arrive while every device is asleep. */
export async function deliver(env: Env, now: number) {
  const db = env.DB
  await db.prepare("UPDATE reminders SET status='pending' WHERE status='sending' AND next_at<?").bind(now - 18e4).run() // a run that stopped halfway
  const due = (await db.prepare(`UPDATE reminders SET status='sending',next_at=?1,attempts=attempts+1 WHERE (user_id,key) IN (SELECT user_id,key FROM reminders WHERE status='pending' AND next_at<=?1 ORDER BY next_at LIMIT 12) RETURNING user_id,key,fire_at,title,body,url,target,attempts,sent_to`).bind(now).all<Row>()).results
  if (due.length) {
    const devs = (await db.prepare('SELECT * FROM devices WHERE enabled=1 AND user_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(due.map(d => d.user_id))])).all<Dev>()).results
    const ok = new Set<string>()
    await Promise.all(due.map(async r => {
      const done = (s: string, to = r.sent_to, next = now) => db.prepare('UPDATE reminders SET status=?,sent_at=?,sent_to=?,next_at=? WHERE user_id=? AND key=?').bind(s, now, to, next, r.user_id, r.key).run()
      if (now - r.fire_at > 12 * 36e5) return void await done('missed')
      const all = devs.filter(d => d.user_id === r.user_id && (r.target === 'both' || (r.target === 'phone') === (d.kind === 'phone'))), sent = new Set(r.sent_to.split(',').filter(Boolean)), left = all.filter(d => !sent.has(d.id))
      if (!all.length) return void await done('nodevice')
      let retry = false
      for (const d of left.slice(0, 4)) { const x = await send(env, d, r); if (x.ok) { sent.add(d.id); ok.add(d.id) } else { await mark(db, d, x, now); if (!x.gone) retry = true } }
      const to = [...sent].join(',')
      if (retry && r.attempts < 6) await done('pending', to, now + 60000 * 2 ** r.attempts)
      else await done(sent.size ? 'sent' : 'failed', to)
    }))
    if (ok.size) await db.prepare('UPDATE devices SET last_ok=?,last_error=NULL WHERE id IN (SELECT value FROM json_each(?))').bind(now, JSON.stringify([...ok])).run()
  }
  const d = new Date(now)
  if (d.getUTCHours() === 9 && d.getUTCMinutes() === 13) await db.batch([ // daily tidy-up
    db.prepare("DELETE FROM reminders WHERE status<>'pending' AND fire_at<?").bind(now - 30 * DAY), db.prepare('DELETE FROM challenges WHERE expires<?').bind(now), db.prepare('DELETE FROM attempts WHERE reset<?').bind(now),
    db.prepare('DELETE FROM sessions WHERE seen<?').bind(now - YEAR * 1000), db.prepare("UPDATE records SET data='{}' WHERE deleted IS NOT NULL AND deleted<? AND data<>'{}'").bind(now - 90 * DAY),
  ])
}

async function keyRow(env: Env, k: string | null | undefined, kind: string) {
  if (!k || !/^[\w-]{40,50}$/.test(k)) return null
  return env.DB.prepare('SELECT user_id,body,updated FROM feeds WHERE hash=? AND kind=?').bind(await sha64(k), kind).first<{ user_id: string; body: string; updated: number }>()
}
const keyOf = (req: Request, url: URL) => req.headers.get('authorization')?.replace(/^Bearer /i, '') || url.searchParams.get('k')
async function keyUser(env: Env, req: Request, url: URL, kind: string) { const r = await keyRow(env, keyOf(req, url), kind); if (!r) throw new Bad(404, 'This link is off. Make a new one in DayPilot, Settings, Integrations.'); return r.user_id }
async function calendar(req: Request, env: Env, p: string): Promise<Response> {
  const r = req.method === 'GET' || req.method === 'HEAD' ? await keyRow(env, p.match(/^\/cal\/([\w-]+)\.ics$/)?.[1], 'ics') : null
  if (!r) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  return new Response(r.body || 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//DayPilot//EN\r\nEND:VCALENDAR\r\n', { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' } })
}
async function widget(env: Env, req: Request, url: URL) {
  const r = await keyRow(env, keyOf(req, url), 'widget')
  if (!r) throw new Bad(404, 'This link is off. Make a new one in DayPilot, Settings, Integrations.')
  return new Response(r.body || '{}', { headers: { ...H, 'x-robots-tag': 'noindex' } })
}
async function speak(env: Env, req: Request, url: URL) {
  const r = await keyRow(env, keyOf(req, url), 'widget')
  if (!r) throw new Bad(404, 'This link is off. Make a new one in DayPilot, Settings, Integrations.')
  const w = JSON.parse(r.body || '{}') as { tz?: string; days?: { date: string; say: string }[] }, day = new Intl.DateTimeFormat('en-CA', { timeZone: w.tz || 'UTC' }).format(Date.now() + (url.searchParams.get('day') === 'tomorrow' ? DAY : 0))
  return new Response(w.days?.find(d => d.date === day)?.say || 'Open DayPilot to refresh your plan.', { headers: { ...H, 'content-type': 'text/plain; charset=utf-8' } })
}
async function fetchCalendar(raw: string): Promise<Response> {
  let u = raw.trim().replace(/^webcal:/i, 'https:')
  const bad = new Bad(400, 'That is not a calendar link. It should start with https:// or webcal://.')
  for (let i = 0; i < 4; i++) {
    let x: URL; try { x = new URL(u) } catch { throw bad }
    if (x.protocol !== 'https:' || x.port || x.username || !x.hostname.includes('.') || /^[\d.]+$|:|\.(local|internal|localhost)$/.test(x.hostname)) throw bad
    const r = await fetch(x.href, { redirect: 'manual', headers: { accept: 'text/calendar, text/plain;q=0.8', 'user-agent': 'CalendarSubscriber/1.0' }, signal: AbortSignal.timeout(12000) }).catch(() => { throw new Bad(502, 'That calendar did not answer. Try again later.') })
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location')!, x).href; continue }
    if (!r.ok) throw new Bad(502, r.status === 404 ? 'That calendar link no longer exists.' : 'That calendar would not open. Make sure sharing is turned on.')
    const parts: Uint8Array[] = []; let n = 0; const rd = r.body!.getReader()
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 4_000_000) { await rd.cancel(); throw new Bad(413, 'That calendar is too large (over 4 MB).') } parts.push(value) }
    const body = cat(...parts), head = new TextDecoder().decode(body.slice(0, 400))
    if (!/BEGIN:VCALENDAR/i.test(head)) throw new Bad(400, 'That link opens a web page, not a calendar. Look for the link that ends in .ics.')
    return new Response(body, { headers: { ...H, 'content-type': 'text/plain; charset=utf-8' } })
  }
  throw bad
}

// Runs the real server code against a real local database, with only the network replaced.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { readFileSync } from 'node:fs'
import app, { deliver } from '../worker/index'
import { b64u, encrypt, unb64u } from '../worker/crypto'
const O = 'https://dp.test'
let env: any, dispose: () => Promise<void>, jar = ''
const ctx = { waitUntil() {}, passThroughOnException() {} } as any
const call = async (method: string, path: string, body?: unknown, h: Record<string, string> = {}) => {
  const r = await (app.fetch as any)(new Request(O + path, { method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { 'x-daypilot': '1', cookie: jar, 'cf-connecting-ip': '1.2.3.4', ...h } }), env, ctx) as Response
  const c = r.headers.get('set-cookie'); if (c && h.keep !== 'no') jar = c.split(';')[0]
  const t = await r.text(); let j: any = t; try { j = JSON.parse(t) } catch { /* text */ }
  return { s: r.status, j, r }
}
const sync = (cursor: number, changes: any[] = []) => call('POST', '/api/sync', { cursor, changes })
const ch = (id: string, data: any, base = 0, o = {}) => ({ id, type: 'task', data, base, updated: Date.now(), ...o })
const S = { username: 'tester', salt: 'c2FsdA', auth: 'a'.repeat(43), recovery: 'r'.repeat(43), code: 'TEST-TEST-TEST' }

beforeAll(async () => {
  const p = await getPlatformProxy({ persist: false }); env = { ...p.env, PEPPER: 'pepper', SETUP_CODE: 'TEST-TEST-TEST' }; dispose = p.dispose
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  env.VAPID_PUBLIC = b64u(await crypto.subtle.exportKey('raw', k.publicKey)); env.VAPID_PRIVATE = (await crypto.subtle.exportKey('jwk', k.privateKey)).d
  for (const s of readFileSync('worker/migrations/0001_init.sql', 'utf8').replace(/--.*/g, '').split(';')) if (s.trim()) await env.DB.prepare(s.replace(/\s+/g, ' ')).run()
}, 60000)
afterAll(() => dispose())
beforeEach(async () => {
  for (const t of ['records', 'reminders', 'devices', 'feeds', 'passkeys', 'sessions', 'users', 'attempts', 'challenges']) await env.DB.prepare('DELETE FROM ' + t).run()
  jar = ''; expect((await call('POST', '/api/signup', S)).s).toBe(200)
})
describe('account safety', () => {
  it('needs the setup code, and allows only one account', async () => {
    expect((await call('POST', '/api/signup', { ...S, username: 'other' })).j.code).toBe('closed')
    await env.DB.prepare('DELETE FROM users').run()
    expect((await call('POST', '/api/signup', { ...S, code: 'nope' })).s).toBe(403)
  })
  it('signs in, rejects wrong passwords and slows guessing', async () => {
    jar = ''; expect((await call('POST', '/api/login', S)).s).toBe(200)
    let last = 0; for (let i = 0; i < 12; i++) last = (await call('POST', '/api/login', { ...S, auth: 'wrong' })).s
    expect(last).toBe(429)
  })
  it('refuses everything without a session', async () => { jar = ''; for (const [m, p] of [['POST', 'sync'], ['PUT', 'reminders'], ['GET', 'reminders'], ['GET', 'account'], ['POST', 'devices'], ['POST', 'feeds/ics'], ['POST', 'fetch-calendar'], ['POST', 'account/delete'], ['POST', 'password'], ['POST', 'sessions/end']]) expect((await call(m, '/api/' + p, m === 'GET' ? undefined : {})).s, p).toBe(401) })
  it('blocks requests from other websites', async () => { expect((await call('POST', '/api/sync', {}, { 'x-daypilot': '' })).s).toBe(403); expect((await call('POST', '/api/sync', {}, { origin: 'https://evil.test' })).s).toBe(403) })
  it('uses a locked-down cookie and stores no plain secrets', async () => {
    const r = await call('POST', '/api/login', S); const c = r.r.headers.get('set-cookie')!; for (const w of ['HttpOnly', 'Secure', 'SameSite=Strict']) expect(c).toContain(w)
    const dump = JSON.stringify([(await env.DB.prepare('SELECT * FROM users').all()).results, (await env.DB.prepare('SELECT * FROM sessions').all()).results]); expect(dump).not.toContain(S.auth); expect(dump).not.toContain(S.recovery); expect(dump).not.toContain(jar.split('=')[1])
  })
  it('does not reveal which usernames exist', async () => { const a = await call('POST', '/api/salt', { username: 'ghost' }), b = await call('POST', '/api/salt', { username: 'ghost' }); expect(a.s).toBe(200); expect(a.j).toEqual(b.j) })
  it('changes the password and signs out other devices', async () => { const old = jar; await call('POST', '/api/login', S); expect((await call('POST', '/api/password', { auth: 'bad', newAuth: 'n', salt: 's' })).s).toBe(403); expect((await call('POST', '/api/password', { auth: S.auth, newAuth: 'n'.repeat(43), salt: 's' })).s).toBe(200); const mine = jar; jar = old; expect((await sync(0)).s).toBe(401); jar = mine; expect((await sync(0)).s).toBe(200) })
  it('recovers with the recovery code once', async () => { jar = ''; const b = { ...S, auth: 'z'.repeat(43), newRecovery: 'q'.repeat(43) }; expect((await call('POST', '/api/recover', { ...b, recovery: 'bad' })).s).toBe(401); expect((await call('POST', '/api/recover', b)).s).toBe(200); expect((await call('POST', '/api/recover', b)).s).toBe(401) })
  it('keeps two people apart', async () => {
    await sync(0, [ch('mine', { title: 'secret' })]); const { j } = await call('GET', '/api/state'); expect(j.signedIn).toBe(true)
    await env.DB.prepare("INSERT INTO users(id,username,salt,auth,recovery,created) VALUES('u2','two','s','x','y',1)").run()
    const { sha64 } = await import('../worker/crypto'); await env.DB.prepare("INSERT INTO sessions VALUES(?,'u2','Mac',?,?)").bind(await sha64('t'.repeat(43)), Date.now(), Date.now()).run()
    jar = 'dp_session=' + 't'.repeat(43); expect((await sync(0)).j.rows).toEqual([]); expect((await sync(0, [ch('mine', { title: 'two' })])).j.accepted).toHaveLength(1)
    expect((await env.DB.prepare("SELECT data FROM records WHERE id='mine' ORDER BY data").all()).results.length).toBe(2)
  })
  it('deletes the whole account', async () => { await sync(0, [ch('a', { title: 'x' })]); expect((await call('POST', '/api/account/delete', { auth: S.auth })).s).toBe(200); for (const t of ['users', 'records', 'sessions']) expect((await env.DB.prepare('SELECT count(*) n FROM ' + t).first()).n).toBe(0); jar = ''; expect((await call('GET', '/api/state')).j.open).toBe(true) })
})
describe('sync', () => {
  it('saves, returns only new rows, and handles deletes', async () => { const a = await sync(0, [ch('a', { title: 'A' }), ch('b', { title: 'B' })]); expect(a.j.accepted).toHaveLength(2); expect(a.j.rows).toHaveLength(2); expect((await sync(a.j.cursor)).j.rows).toEqual([]); const s = a.j.accepted.find((x: any) => x.id === 'a').seq; const d = await sync(a.j.cursor, [ch('a', { title: 'A' }, s, { deleted: 5 })]); expect(d.j.rows[0]).toMatchObject({ id: 'a', deleted: 5 }) })
  it('a retry after a lost reply makes no copy', async () => { await sync(0, [ch('a', { title: 'A' })]); const r = await sync(0, [ch('a', { title: 'A' })]); expect(r.j.accepted).toEqual([]); expect(r.j.conflicts).toHaveLength(1); expect((await env.DB.prepare('SELECT count(*) n FROM records').first()).n).toBe(1) })
  it('two devices editing at once: the second is told, nothing is lost', async () => { const a = await sync(0, [ch('a', { title: 'A' })]), s = a.j.accepted[0].seq; expect((await sync(a.j.cursor, [ch('a', { title: 'phone' }, s)])).j.accepted).toHaveLength(1); const m = await sync(a.j.cursor, [ch('a', { title: 'mac' }, s)]); expect(m.j.accepted).toEqual([]); expect(JSON.parse(m.j.conflicts[0].data).title).toBe('phone') })
  it('pages through a large account', async () => { for (let i = 0; i < 3; i++) await sync(0, Array.from({ length: 400 }, (_, k) => ch(`r${i}-${k}`, { title: 'x' }))); let c = 0, n = 0; for (;;) { const r = (await sync(c)).j; n += r.rows.length; c = r.cursor; if (!r.more) break } expect(n).toBe(1200) })
  it('rejects broken input', async () => { for (const b of [[{ id: 1 }], [ch('a', 'text')], [ch('a', {}, 0, { type: 'DROP TABLE' })], [ch('a', {}), ch('a', {})]]) expect((await sync(0, b)).s).toBe(400); expect((await call('POST', '/api/sync', '{oops')).s).toBe(400) })
})
describe('reminders', () => {
  const now = Date.now(), rem = (key: string, fire: number, o = {}) => ({ key, fire, title: key, body: 'b', url: '/', target: 'both', ref: key, occ: '', kind: 'task', ...o })
  let ua: CryptoKeyPair, auth: Uint8Array
  const add = async (n: string, kind = 'phone') => { ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair; auth = crypto.getRandomValues(new Uint8Array(16)); return call('POST', '/api/devices', { name: n, kind, endpoint: 'https://web.push.apple.com/' + n, p256dh: b64u(await crypto.subtle.exportKey('raw', ua.publicKey)), auth: b64u(auth) }) }
  const rows = async () => Object.fromEntries((await env.DB.prepare('SELECT key,status FROM reminders').all()).results.map((r: any) => [r.key, r.status]))
  const net = (f: (u: string, i: any) => Response) => { const m = vi.fn(async (u: any, i: any) => f(String(u), i)); vi.stubGlobal('fetch', m); return m }
  it('sends once to both devices, on time, and never twice', async () => {
    await add('phone'); await add('mac', 'mac'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('a', now - 1000), rem('later', now + 36e5)] })
    const f = net(() => new Response(null, { status: 201 })); await deliver(env, now); await deliver(env, now + 6e4); expect(f).toHaveBeenCalledTimes(2); expect(await rows()).toEqual({ a: 'sent', later: 'pending' }); await deliver(env, now + 37e5); expect(f).toHaveBeenCalledTimes(4)
  })
  it('respects phone-only and mac-only', async () => { await add('phone'); await add('mac', 'mac'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('p', now - 1, { target: 'phone' }), rem('m', now - 1, { target: 'mac' })] }); const f = net(() => new Response(null, { status: 201 })); await deliver(env, now); expect(f.mock.calls.map(c => String(c[0]).split('/').pop()).sort()).toEqual(['mac', 'phone']) })
  it('editing moves it, deleting cancels it', async () => { await add('p'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('a', now + 6e5), rem('b', now + 6e5)] }); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('a', now + 18e5)] }); const f = net(() => new Response(null, { status: 201 })); await deliver(env, now + 7e5); expect(f).not.toHaveBeenCalled(); await deliver(env, now + 18e5); expect(f).toHaveBeenCalledTimes(1) })
  it('does not ring for something paid or finished in the same minute', async () => { await add('p'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('p1|x', now, { ref: 'p1', occ: '2027-01-01' }), rem('t1', now), rem('t2', now)] }); const r = await sync(0, [{ ...ch('ps:p1:2027-01-01', { status: 'paid' }), type: 'paystatus' }, ch('t1', { done: 1 }), ch('t2', {})]); await call('PUT', '/api/reminders', { cursor: r.j.cursor, list: [] }); expect(await rows()).toEqual({ t2: 'pending' }) })
  it('a device that is behind cannot overwrite the schedule', async () => { const a = await sync(0, [ch('a', {})]); expect((await call('PUT', '/api/reminders', { cursor: 0, list: [] })).j.code).toBe('stale'); expect((await call('PUT', '/api/reminders', { cursor: a.j.cursor, list: [] })).s).toBe(200) })
  it('retries only the device that failed, and drops devices that are gone', async () => {
    await add('good'); await add('bad'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('a', now)] }); let f = net(u => new Response(null, { status: u.endsWith('bad') ? 500 : 201 })); await deliver(env, now); expect(await rows()).toEqual({ a: 'pending' })
    f = net(() => new Response(null, { status: 410 })); await deliver(env, now + 6e5); expect(f).toHaveBeenCalledTimes(1); expect(await rows()).toEqual({ a: 'sent' }); expect((await call('GET', '/api/account')).j.devices.find((d: any) => d.name === 'bad').enabled).toBe(0)
  })
  it('marks very late ones as missed and notes when there is no device', async () => { await call('PUT', '/api/reminders', { cursor: 0, list: [rem('old', now - 20 * 36e5), rem('none', now)] }); net(() => new Response()); await deliver(env, now); expect(await rows()).toEqual({ old: 'missed', none: 'nodevice' }) })
  it('the device can really decrypt the message', async () => {
    await add('p'); await call('PUT', '/api/reminders', { cursor: 0, list: [rem('Dentist', now)] }); let body = new Uint8Array(), hd: any; net((_u, i) => { body = i.body; hd = i.headers; return new Response(null, { status: 201 }) }); await deliver(env, now)
    const salt = body.slice(0, 16), pub = body.slice(21, 86), ct = body.slice(86), te = new TextEncoder(), raw = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey))
    const hk = async (s: Uint8Array, k: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info } as any, await crypto.subtle.importKey('raw', k as any, 'HKDF', false, ['deriveBits']), n * 8))
    const sec = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, ua.privateKey, 256)), ikm = await hk(auth, sec, new Uint8Array([...te.encode('WebPush: info\0'), ...raw, ...pub]), 32)
    const key = await crypto.subtle.importKey('raw', await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16) as any, 'AES-GCM', false, ['decrypt']), out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12) as any }, key, ct))
    expect(out.at(-1)).toBe(2); expect(JSON.parse(new TextDecoder().decode(out.slice(0, -1)))).toMatchObject({ web_push: 8030, notification: { title: 'Dentist', navigate: O + '/?rem=Dentist' } }); expect(hd.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/)
  })
  it('matches the official encryption example (RFC 8291)', async () => {
    const pub = unb64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'), jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)) }, al = { name: 'ECDH', namedCurve: 'P-256' }
    const keys = { publicKey: await crypto.subtle.importKey('jwk', jwk, al, true, []), privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, al, false, ['deriveBits']) }
    expect(b64u(await encrypt('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', 'When I grow up, I want to be a watermelon', { salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), keys }))).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
  })
  it('only talks to real push services', async () => { for (const e of ['https://evil.test/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.evil.test/x', 'https://127.0.0.1/']) expect((await call('POST', '/api/devices', { name: 'x', kind: 'phone', endpoint: e, p256dh: 'x', auth: 'y' })).s).toBe(400) })
})
describe('private links', () => {
  it('calendar feed: private, replaceable, removable', async () => {
    const a = (await call('POST', '/api/feeds/ics')).j.token; await call('PUT', '/api/feeds/ics', 'BEGIN:VCALENDAR\r\nX\r\nEND:VCALENDAR'); jar = ''
    const g = await call('GET', `/cal/${a}.ics`); expect(g.s).toBe(200); expect(g.r.headers.get('content-type')).toContain('text/calendar'); expect(g.r.headers.get('cache-control')).toContain('no-store'); expect((await call('GET', '/cal/' + 'x'.repeat(43) + '.ics')).s).toBe(404)
    expect(JSON.stringify((await env.DB.prepare('SELECT hash FROM feeds').all()).results)).not.toContain(a)
    await call('POST', '/api/login', S); const b = (await call('POST', '/api/feeds/ics')).j.token; expect((await call('GET', `/cal/${a}.ics`)).s).toBe(404); expect((await call('GET', `/cal/${b}.ics`)).s).toBe(200); await call('DELETE', '/api/feeds/ics'); expect((await call('GET', `/cal/${b}.ics`)).s).toBe(404)
  })
  it('Siri sentence becomes a real appointment with reminders', async () => { const k = (await call('POST', '/api/feeds/quick')).j.token; jar = ''; const r = await call('POST', '/api/quick', { text: 'Gym session tomorrow at 6pm' }, { authorization: 'Bearer ' + k, 'x-daypilot': '' }); expect(r.j.say).toBe('Added an appointment: Gym session, tomorrow at 6 PM.'); const x = JSON.parse((await env.DB.prepare('SELECT data FROM records').first()).data); expect(x).toMatchObject({ type: 'event', title: 'Gym session', start: '18:00', end: '19:00' }); expect((await env.DB.prepare('SELECT count(*) n FROM reminders').first()).n).toBeGreaterThan(0); expect((await call('POST', '/api/quick', { text: 'x' }, { authorization: 'Bearer nope' })).s).toBe(404) })
  it('a widget key cannot add things', async () => { const k = (await call('POST', '/api/feeds/widget')).j.token; jar = ''; expect((await call('POST', '/api/quick', { text: 'x' }, { authorization: 'Bearer ' + k })).s).toBe(404) })
  it('calendar links: https only, no private addresses, must be a calendar', async () => { vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>'))); for (const u of ['http://a.com/x.ics', 'https://127.0.0.1/a', 'https://localhost/a', 'file:///etc/passwd', 'https://a.com:8080/', 'https://a.com/page']) expect((await call('POST', '/api/fetch-calendar', { url: u })).s, u).toBe(400); vi.stubGlobal('fetch', vi.fn(async () => new Response('BEGIN:VCALENDAR\r\n'))); expect((await call('POST', '/api/fetch-calendar', { url: 'webcal://p1-calendars.icloud.com/x' })).s).toBe(200) })
})

// Ten complete walkthroughs of the real app: node e2e/run.mjs [how many] [first]
// Each one starts with an empty database and uses a phone and a Mac, from first launch to deleting the account.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { server, open, engines, URL0, CODE } from './kit.mjs'
import { day, TODAY } from './seed.mjs'
const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8'), only = +(process.argv[2] || 10), first = +(process.argv[3] || 1)
const RUNS = [['webkit', 'phone', 'light', 'mac'], ['webkit', 'phone', 'dark', 'laptop'], ['chromium', 'phone', 'light', 'mac'], ['webkit', 'small', 'light', 'wide'], ['webkit', 'max', 'dark', 'mac'], ['chromium', 'small', 'dark', 'laptop'], ['webkit', 'land', 'light', 'mac'], ['webkit', 'mac', 'light', 'phone'], ['chromium', 'mac', 'dark', 'max'], ['webkit', 'phone', 'light', 'mac', 'reduced']]
const wait = ms => new Promise(r => setTimeout(r, ms)), PW = 'correct horse battery'
let R = []; const BK = `e2e/shots/backup-${process.env.PORT}.json`
const ok = (n, c, d = '') => { R.push([n, !!c, d]); if (!c) console.log('   ✗', n, d) }
const T = []; const step = async (n, f) => { const t0 = Date.now(); try { await f() } catch (e) { ok(n, false, String(e.message).split('\n').slice(0, 3).join(' | ')); for (const p of live) await clear(p).catch(() => {}) } finally { T.push(`${n} ${((Date.now() - t0) / 1000).toFixed(1)}s`) } }
let live = []
const clear = async p => { for (let i = 0; i < 5 && await p.locator('dialog[open]').count(); i++) { await p.keyboard.press('Escape'); await wait(120); const d = p.locator('dialog[open]').last().getByRole('button', { name: 'Discard' }); if (await d.count()) await d.click().catch(() => {}); await wait(120) } }
const S = p => p.locator('dialog[open]').last(), btn = (x, name, exact = false) => x.getByRole('button', { name, exact })
const goTo = async (p, u) => { await p.goto(URL0 + u); await p.waitForSelector('#main'); await wait(200) }
const toast = async (p, re) => { await p.locator('.toast.show', { hasText: re }).waitFor({ timeout: 5000 }) }
const quick = async (p, t) => { await p.goto(URL0 + '/?add='); await S(p).getByLabel('What do you want to add?').fill(t); await btn(S(p), 'Add', true).click(); await toast(p, /Added/) }
const main = p => p.locator('#main'), has = async (p, t) => { try { await main(p).getByText(t).first().waitFor({ timeout: 6000 }); return true } catch { return false } }
const gone = async (p, t) => { for (let i = 0; i < 20; i++) { if (!await main(p).getByText(t).count()) return true; await wait(200) } return false }
const saved = async p => { for (let i = 0; i < 60; i++) { const s = await p.evaluate(() => new Promise(ok => { const r = indexedDB.open('daypilot'); r.onsuccess = () => { const q = r.result.transaction('records').objectStore('records').getAll(); q.onsuccess = () => { ok(q.result.filter(x => x.dirty).length); r.result.close() } } })); if (!s) return true; await wait(200) } return false }
const recs = p => p.evaluate(() => new Promise(ok => { const r = indexedDB.open('daypilot'); r.onsuccess = () => { const q = r.result.transaction('records').objectStore('records').getAll(); q.onsuccess = () => { ok(q.result.map(x => x.rec)); r.result.close() } } }))
const pull = async p => { await goTo(p, '/?go=today'); await wait(900) }
const PAGES = ['today', 'calendar', 'tasks', 'money', 'habits', 'goals', 'admin', 'notes', 'upcoming', 'notifications', 'settings']

async function pass(n) {
  const [eng, v1, scheme, v2, extra] = RUNS[(n - 1) % RUNS.length]; R = []; console.log(`Run ${n}: ${eng}, ${v1} + ${v2}, ${scheme}${extra ? ', reduced motion' : ''}`)
  let s = await server(); const b = await engines[eng].launch(), o = { colorScheme: scheme, ...(extra ? { reducedMotion: 'reduce' } : {}) }
  try {
    const A = await open(b, v1, o), p = A.p; live = [p]
    await step('first launch', async () => {
      await p.getByLabel('Your name').fill('Sam'); for (let i = 0; i < 4; i++) await btn(p, 'Continue').click(); await btn(p, 'Open DayPilot').click(); await p.waitForSelector('#main')
      ok('setup finishes and greets by name', await has(p, /Sam/)); ok('starts empty, no sample data', !(await recs(p)).some(r => ['event', 'task', 'payment'].includes(r.type)))
    })
    await step('quick add', async () => {
      for (const t of ['Dentist tomorrow at 2pm for 1 hour', 'Gym every Mon Wed Fri at 6pm', 'Finish paper by Friday, 2 hours', 'Rent $1,200 every month on the 1st', 'Netflix $15.49 monthly on the 12th', 'Paid $1,800 every other Friday']) await quick(p, t)
      const r = await recs(p), f = t => r.find(x => (x.title || x.name) === t)
      ok('typed appointment', f('Dentist')?.date === day(1) && f('Dentist').start === '14:00' && f('Dentist').end === '15:00', JSON.stringify(f('Dentist'))); ok('typed repeating event', f('Gym')?.rule?.byDay?.join() === '1,3,5'); ok('typed rent', f('Rent')?.cents === 120000); ok('typed subscription', f('Netflix')?.cents === 1549 && f('Netflix').kind === 'subscription'); ok('typed payday', r.some(x => x.kind === 'income' && x.cents === 180000 && x.rule.interval === 2)); ok('typed deadline', r.some(x => x.type === 'task' && x.due))
      await p.goto(URL0 + '/?add='); await S(p).getByLabel('What do you want to add?').fill('Water bill every month on the 3rd'); ok('asks for a missing amount', await S(p).getByText('How much is it?').count() > 0); await S(p).getByLabel('Amount').fill('41.07'); await btn(S(p), 'Add', true).click(); await toast(p, /Added/); ok('odd cents are exact', (await recs(p)).some(x => x.cents === 4107)); ok('nothing is left half saved', !(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('unsaved:')).length)))
    })
    await step('appointments', async () => {
      const id = (await recs(p)).find(r => r.title === 'Dentist').id
      await goTo(p, `/?open=${id}&occ=${day(1)}`); await S(p).getByLabel('Name', { exact: true }).or(S(p).getByPlaceholder('Appointment name')).first().fill('Dentist checkup'); await S(p).getByLabel('Location').fill('12 Elm Street'); await btn(S(p), 'Save', true).click(); await toast(p, /saved/i)
      let r = (await recs(p)).find(x => x.id === id); ok('edit an appointment', r.title === 'Dentist checkup' && r.location === '12 Elm Street')
      await goTo(p, `/?open=${id}&occ=${day(1)}`); await btn(S(p), 'Duplicate').click(); await toast(p, /Copy made/); ok('duplicate', (await recs(p)).filter(x => x.title === 'Dentist checkup' && !x.deleted).length === 2)
      await p.locator('.toast').getByRole('button', { name: 'Undo' }).click(); await wait(300); ok('undo a duplicate', (await recs(p)).filter(x => x.title === 'Dentist checkup' && !x.deleted).length === 1)
      await goTo(p, `/?open=${id}&occ=${day(1)}`); await btn(S(p), 'Delete', true).click(); await toast(p, /deleted/); ok('delete', !!(await recs(p)).find(x => x.id === id).deleted)
      await goTo(p, '/?go=settings'); await btn(main(p), 'Backups and deleted items').click(); await btn(main(p), 'Recently deleted').click(); await main(p).locator('.row', { hasText: 'Dentist checkup' }).getByRole('button', { name: 'Restore' }).click(); await toast(p, /restored/); ok('restore from trash', !(await recs(p)).find(x => x.id === id).deleted)
      await p.goto(URL0 + '/'); const g = (await recs(p)).find(x => x.title === 'Gym'), occ = [1, 2, 3, 4, 5, 6, 7].map(day).find(d => d > g.date && [1, 3, 5].includes(new Date(d + 'T12:00Z').getUTCDay()))
      await goTo(p, `/?open=${g.id}&occ=${occ}`); await S(p).getByPlaceholder('Appointment name').fill('Swim'); await btn(S(p), 'Save', true).click(); await btn(S(p), 'Only this one').click(); await toast(p, /saved/i); r = (await recs(p)).find(x => x.id === g.id); ok('change one repeat only', r.title === 'Gym' && r.overrides?.[occ]?.title === 'Swim')
      await goTo(p, `/?open=${g.id}&occ=${occ}`); await btn(S(p), 'Delete', true).click(); await btn(S(p), 'This and all later ones').click(); await toast(p, /deleted/); r = (await recs(p)).find(x => x.id === g.id); ok('delete later repeats only', r.deleted || r.rule.until < occ, JSON.stringify(r.rule)); await p.locator('.toast').getByRole('button', { name: 'Undo' }).click(); await wait(200); ok('undo brings repeats back', !(await recs(p)).find(x => x.id === g.id).rule.until)
    })
    await step('calendar views', async () => {
      for (const v of ['Day', '3 days', 'Week', 'Month', 'Year', 'Agenda', 'Long term']) { await goTo(p, '/?go=calendar'); const t = main(p).getByRole('button', { name: v, exact: true }).or(main(p).getByRole('radio', { name: v, exact: true })).or(main(p).getByRole('tab', { name: v, exact: true })).first(); if (await t.count()) await t.click(); else await main(p).locator('select').first().selectOption({ label: v }); await wait(250); ok(`${v} view opens`, await main(p).getByText('This screen had a problem').count() === 0); const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${v} view fits`, w <= 0, `${w}px too wide`) }
    })
    await step('tasks', async () => {
      await goTo(p, '/?go=tasks'); const add = main(p).getByLabel(/^Add a task to/); await add.fill('Call the bank'); await add.press('Enter'); await toast(p, /added/); ok('add a task', await has(p, 'Call the bank'))
      const row = main(p).locator('.trow, .task, li, div').filter({ hasText: /^Call the bank/ }).last(); void row
      await main(p).getByRole('checkbox', { name: /Call the bank/ }).or(main(p).getByRole('button', { name: /(Finish|Complete|Done|Mark).*Call the bank/ })).first().click(); await wait(400); let t = (await recs(p)).find(x => x.title === 'Call the bank'); ok('finish a task', !!t.done)
      await p.locator('.toast').getByRole('button', { name: 'Undo' }).click(); await wait(300); t = (await recs(p)).find(x => x.title === 'Call the bank'); ok('reopen a task', !t.done)
      await quick(p, 'Take out the bins every Tuesday'); 
      await goTo(p, '/'); await p.evaluate(() => 0); await btn(main(p), 'Plan my day').first().click(); await wait(300); ok('Plan my day opens', await S(p).getByRole('heading', { name: 'Plan my day' }).count() > 0); await clear(p)
    })
    await step('money', async () => {
      const r = await recs(p), rent = r.find(x => x.name === 'Rent')
      await goTo(p, `/?open=${rent.id}`); await btn(S(p), 'Mark paid').click(); await toast(p, /paid/); let ps = (await recs(p)).filter(x => x.type === 'paystatus' && !x.deleted); ok('mark rent paid', ps.length === 1 && ps[0].status === 'paid' && ps[0].cents === 120000)
      await goTo(p, '/?go=money'); await btn(main(p), 'Hide amounts').click(); await wait(300); ok('hide every amount', !/\$\d/.test(await main(p).innerText())); await btn(main(p), 'Show amounts').click(); await btn(main(p), 'Subscriptions').or(main(p).getByRole('radio', { name: 'Subscriptions' })).first().click(); ok('yearly total is right', await has(p, '$185.88'))
      const rows = ['Date,Amount,Star,Check,Description']; for (const m of [100, 70, 40, 10]) rows.push(`"${day(-m).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1')}","-9.99","*","","SPOTIFY USA 123456789"`); rows.push(`"${day(-3).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1')}","-54.20","*","","TRADER JOES #55"`, `"${day(-4).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1')}","-500.00","*","","ONLINE TRANSFER TO SAVINGS"`)
      const file = { name: 'activity.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) }, imp = async () => { await btn(main(p), 'Bank files').or(main(p).getByRole('radio', { name: 'Bank files' })).first().click(); await btn(main(p), 'Import a file').click(); await S(p).locator('input[type=file]').setInputFiles(file) }
      await imp(); await S(p).getByText('6 to import').waitFor(); await btn(S(p), 'Import', true).click(); await toast(p, /imported/); const tx = (await recs(p)).filter(x => x.type === 'txn'); ok('import a bank file', tx.length === 6); ok('transfers are not spending', tx.find(x => /TRANSFER/i.test(x.desc)).cls === 'transfer'); ok('long numbers are removed', !tx.some(x => /123456789/.test(x.desc))); ok('repeating charge is suggested, not added', await has(p, 'Possible repeating payments') && !(await recs(p)).some(x => /spotify/i.test(x.name || '')))
      await imp(); await S(p).getByText('0 to import, 6 already here').waitFor(); ok('same file twice adds nothing', await btn(S(p), 'Import', true).isDisabled()); await clear(p)
      await btn(main(p), 'Remove', true).first().click(); await btn(S(p), 'Remove', true).click(); await toast(p, /removed/); ok('undo an import', !(await recs(p)).some(x => x.type === 'txn' && !x.deleted))
    })
    await step('habits, notes, search', async () => {
      await quick(p, 'Read 20 minutes every day'); await goTo(p, '/?go=habits'); ok('habit shows', await has(p, 'Read'))
      await p.goto(URL0 + '/'); await p.waitForSelector('#main'); await p.keyboard.press('ControlOrMeta+k'); await S(p).locator('input').first().fill('checkup'); await wait(300); ok('search finds it', await S(p).getByText('Dentist checkup').count() > 0); await clear(p)
    })
    await step('account', async () => {
      await goTo(p, '/?go=settings'); await btn(main(p), 'Account and sync').click(); await btn(main(p), 'Create your account').click(); const f = S(p); await f.getByLabel('Username').fill('sam'); await f.getByLabel('Password').fill(PW); await f.getByLabel('Setup code').fill('WRONG-CODE-XX'); await btn(f, 'Create', true).click(); await f.getByRole('alert').waitFor({ timeout: 15000 }); ok('a wrong setup code is refused', true)
      await f.getByLabel('Setup code').fill(CODE); await btn(f, 'Create', true).click(); await S(p).locator('.code').waitFor({ timeout: 15000 }); ok('account created with a recovery code', (await S(p).locator('.code').innerText()).length > 15); await clear(p); ok('everything uploads', await saved(p))
    })
    const B = await open(b, v2, { colorScheme: scheme }), q = B.p; live = [p, q]
    await step('second device', async () => {
      await btn(q, 'I already use DayPilot, sign me in').click(); let f = S(q); if (await btn(f, 'I already have an account').count()) await btn(f, 'I already have an account').click(); await f.getByLabel('Username').fill('sam'); await f.getByLabel('Password').fill('not the password'); await btn(f, 'Sign in', true).click(); await f.getByRole('alert').waitFor({ timeout: 15000 }); ok('a wrong password is refused', true); await f.getByLabel('Password').fill(PW); await btn(f, 'Sign in', true).click(); await toast(q, /Signed in/)
      await q.waitForSelector('#main'); await wait(1200); const a = (await recs(p)).filter(r => !r.deleted), c = (await recs(q)).filter(r => !r.deleted); ok('both devices hold the same items', a.length === c.length && a.every(r => c.some(k => k.id === r.id)), `${a.length} and ${c.length}`)
      await quick(q, 'Lunch with Mia tomorrow at 12pm'); await saved(q); await pull(p); ok('second device to first', (await recs(p)).some(r => /Lunch with Mia/.test(r.title))); await quick(p, 'Coffee tomorrow at 9am'); await saved(p); await pull(q); ok('first device to second', (await recs(q)).some(r => r.title === 'Coffee'))
      const id = (await recs(q)).find(r => r.title === 'Coffee').id; await goTo(q, `/?open=${id}`); await btn(S(q), 'Delete', true).click(); await toast(q, /deleted/); await saved(q); await pull(p); ok('deleting syncs', !!(await recs(p)).find(r => r.id === id)?.deleted)
    })
    await step('offline', async () => {
      await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 8000 }).catch(() => {}); await q.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 8000 }).catch(() => {})
      const id = (await recs(p)).find(r => /Lunch with Mia/.test(r.title)).id; await s.pause(); await wait(300)
      await p.reload(); await p.waitForSelector('#main', { timeout: 8000 }); ok('opens with no connection', true); await quick(p, 'Offline idea tomorrow at 5pm'); await goTo(p, `/?open=${id}`); await S(p).getByPlaceholder('Appointment name').fill('Lunch at Luigi’s'); await btn(S(p), 'Save', true).click(); await toast(p, /saved/i)
      await goTo(q, `/?open=${id}`); await S(q).getByPlaceholder('Appointment name').fill('Lunch at Rosa’s'); await S(q).getByLabel('Location').fill('Rosa’s'); await btn(S(q), 'Save', true).click(); await toast(q, /saved/i)
      await s.resume(); await pull(p); await saved(p); await pull(q); await saved(q); await pull(p); await wait(600); const a = (await recs(p)).filter(r => !r.deleted), c = (await recs(q)).filter(r => !r.deleted), l = a.find(r => r.id === id)
      ok('offline changes reach the other device', c.some(r => r.title === 'Offline idea')); ok('both devices agree', c.find(r => r.id === id).title === l.title && l.location === 'Rosa’s', JSON.stringify([l.title, l.location, c.find(r => r.id === id).title])); const cf = a.filter(r => r.type === 'conflict'); ok('the other version is kept for you to choose', cf.length === 1 && cf[0].field === 'title', JSON.stringify(cf)); ok('no duplicates', new Set(a.filter(r => r.type === 'event').map(r => r.title + r.date)).size === a.filter(r => r.type === 'event').length)
      await goTo(p, '/'); await goTo(p, '/?go=settings')
    })
    await step('Apple Calendar, widget and Siri', async () => {
      const tab = async n => { await goTo(p, '/?go=settings'); await btn(main(p), 'Apple Calendar, widgets and Siri').click(); await btn(main(p), n, true).or(main(p).getByRole('radio', { name: n, exact: true })).first().click() }
      await tab('Apple Calendar'); await btn(main(p), 'Create my private link').click(); await toast(p, /ready/); let st = (await recs(p)).find(r => r.type === 'settings'), u = `${URL0}/cal/${st.feedToken}.ics`, t = await (await fetch(u)).text(); ok('calendar feed has your events', /BEGIN:VCALENDAR/.test(t) && /Dentist checkup/.test(t)); ok('feed leaves money out', !/Rent|Netflix|1,200/.test(t)); ok('a guessed link gives nothing', (await fetch(`${URL0}/cal/${'x'.repeat(43)}.ics`)).status === 404)
      await btn(main(p), 'Turn off sharing').click(); await btn(S(p), 'Turn off', true).click(); await toast(p, /Turned off/); ok('turning the feed off works at once', (await fetch(u)).status === 404)
      await tab('Widgets'); await btn(main(p), 'Create my widget link').click(); await toast(p, /ready/); st = (await recs(p)).find(r => r.type === 'settings'); const w = await (await fetch(`${URL0}/api/widget?k=${st.widgetToken}`)).json(); ok('widget data', w.v === 1 && w.days.length === 14 && !JSON.stringify(w).includes('120000'), JSON.stringify(w).slice(0, 120)); ok('spoken summary', (await (await fetch(`${URL0}/api/speak?k=${st.widgetToken}&day=tomorrow`)).text()).length > 10)
      await tab('Siri'); await btn(main(p), 'Create my Siri key').click(); await toast(p, /ready/); st = (await recs(p)).find(r => r.type === 'settings'); const y = await (await fetch(`${URL0}/api/quick?k=${st.quickToken}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'add a gym session tomorrow at 7am' }) })).json(); await pull(p); ok('Siri add reaches the app', (await recs(p)).some(r => /gym session/i.test(r.title || '')), JSON.stringify(y))
    })
    await step('privacy', async () => {
      for (const u of ['account', 'reminders', 'state']) { const r = await fetch(`${URL0}/api/${u}`); ok(`stranger sees nothing at ${u}`, u === 'state' ? !JSON.stringify(await r.json()).includes('sam') : r.status === 401, r.status) }
      ok('a stranger cannot sign up', (await fetch(`${URL0}/api/signup`, { method: 'POST', headers: { 'content-type': 'application/json', origin: URL0 }, body: JSON.stringify({ username: 'eve', code: CODE, auth: 'x'.repeat(43), salt: 'x'.repeat(22), recovery: 'x'.repeat(43) }) })).status >= 400)
      await goTo(p, '/?go=settings'); await btn(main(p), 'Privacy and lock').click(); await main(p).getByLabel('Ask for a PIN').click(); await S(p).getByLabel('PIN', { exact: true }).fill('2468'); await S(p).getByLabel('Again').fill('2468'); await btn(S(p), 'Save', true).click(); await toast(p, /on/); await p.goto(URL0 + '/'); const L = p.locator('dialog.lock'); await L.waitFor(); await L.getByLabel('PIN').fill('1111'); await btn(L, 'Unlock').click(); await L.getByText('not right').waitFor(); await L.getByLabel('PIN').fill('2468'); await btn(L, 'Unlock').click(); await L.waitFor({ state: 'detached' }); ok('screen lock keeps out the wrong PIN', true); await p.evaluate(() => localStorage.removeItem('lock')); await p.reload(); await p.waitForSelector('#main')
    })
    await step('every screen', async () => {
      for (const [d, who] of [[p, v1], [q, v2]]) for (const g of PAGES) {
        await goTo(d, '/?go=' + g); await wait(250); const w = await d.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`${g} fits on ${who}`, w <= 0, `${w}px too wide`); ok(`${g} works on ${who}`, !await main(d).getByText('This screen had a problem').count())
        await d.evaluate(AXE); const x = await d.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.html.slice(0, 110) + ' ' + (n.any[0]?.message || '').slice(0, 140)).join(' || ')}`)); ok(`${g} is accessible on ${who}`, !x.length, x.join('\n       '))
      }
    })
    await step('backup, erase, restore', async () => {
      await goTo(p, '/?go=settings'); await btn(main(p), 'Backups and deleted items').click(); const dl = p.waitForEvent('download'); await btn(main(p), 'Save a full backup').click(); const file = await (await dl).path(), text = readFileSync(file, 'utf8'), n0 = JSON.parse(text).records.filter(r => r.type !== 'settings').length; ok('backup saved without private links', n0 > 20 && !/feedToken|widgetToken|quickToken/.test(text)); writeFileSync(BK, text)
      await goTo(p, '/?go=settings'); await btn(main(p), 'Privacy and lock').click(); await btn(main(p), 'Delete my account and all data').click(); await btn(S(p), 'Continue', true).click(); await S(p).getByLabel('Password').fill(PW); await btn(S(p), 'Delete everything', true).click(); await btn(p, 'Skip setup').waitFor({ timeout: 15000 }); ok('erase clears this device', !(await recs(p)).some(r => r.type === 'event')); ok('erase clears the server', (await (await fetch(URL0 + '/api/state')).json()).open === true)
      await btn(p, 'Skip setup').click(); await p.waitForSelector('#main'); await goTo(p, '/?go=settings'); await btn(main(p), 'Backups and deleted items').click(); await btn(main(p), 'Restore from a backup').click(); await S(p).locator('input[type=file]').setInputFiles(BK); await S(p).getByText('Missing here, will be added').waitFor(); await S(p).getByText('Use the backup for everything').click(); await btn(S(p), 'Restore', true).click(); await toast(p, /Restored/); const back = (await recs(p)).filter(r => !r.deleted), was = JSON.parse(text).records.filter(r => r.type !== 'settings' && r.type !== 'category'); ok('restore brings everything back', was.every(r => back.some(k => k.id === r.id)), `${was.length} and ${back.length}`)
    })
    const er = [...A.errors, ...B.errors]; ok('no page errors', !er.length, [...new Set(er)].slice(0, 6).join(' | '))
  } finally { await b.close(); await s.stop() }
  const bad = R.filter(r => !r[1]); console.log(`   ${R.length - bad.length} of ${R.length} checks passed`); if (process.env.TIMES) console.log('   ' + T.join(', ')); return { n, name: RUNS[(n - 1) % RUNS.length].join(' '), total: R.length, bad: bad.map(r => r[0]) }
}
// Runs work side by side, each with its own server and database.
if (process.env.PORT) { const o = await pass(first); console.log('RESULT ' + JSON.stringify(o)); process.exit(0) }
const todo = Array.from({ length: only }, (_, i) => first + i), out = [], worker = async () => { for (let n; (n = todo.shift());) { let t = ''; await new Promise(r => { const c = spawn(process.execPath, ['e2e/run.mjs', '1', String(n)], { env: { ...process.env, PORT: String(8800 + n) } }); c.stdout.on('data', d => t += d); c.stderr.on('data', d => t += d); c.on('close', r) }); const m = t.match(/RESULT (.*)/); console.log(t.replace(/RESULT .*\n?/, '').trimEnd()); out.push(m ? JSON.parse(m[1]) : { n, total: 0, bad: ['did not finish'] }) } }
await Promise.all(Array.from({ length: 5 }, worker))
console.log('\n' + out.sort((a, b) => a.n - b.n).map(o => `Run ${o.n}: ${o.bad.length ? 'PROBLEMS: ' + o.bad.join(', ') : 'all ' + o.total + ' passed'}`).join('\n')); process.exit(out.some(o => o.bad.length) ? 1 : 0)

// Shared helpers: starts the real app and server on this Mac with an empty test database.
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { chromium, webkit, devices } from 'playwright'
import { seed } from './seed.mjs'
export const PORT = +(process.env.PORT || 8791), URL0 = `http://localhost:${PORT}`, CODE = 'TEST-TEST-TEST'
export async function server(state = `e2e/.state/${PORT}`) {
  rmSync(state, { recursive: true, force: true }); mkdirSync('e2e/shots', { recursive: true })
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'daypilot', '--local', '--persist-to', state], { stdio: 'pipe', env: { ...process.env, CI: '1' } })
  let log = '', p
  const kill = () => new Promise(r => { if (!p || p.exitCode !== null) return r(); p.once('exit', r); try { process.kill(-p.pid) } catch { r() } })
  const run = async () => {
    p = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(PORT + 1000), '--persist-to', state, '--test-scheduled', '--show-interactive-dev-session=false'], { stdio: 'pipe', detached: true, env: { ...process.env, CI: '1' } })
    p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d)
    for (let i = 0; i < 120; i++) { try { if ((await fetch(URL0 + '/api/state')).ok) return true } catch { /* still starting */ } await new Promise(r => setTimeout(r, 250)) }
  }
  // pause and resume really stop the server, so "offline" is tested the hard way.
  if (await run()) return { log: () => log, stop: kill, pause: kill, resume: run }
  throw new Error('Server did not start\n' + log)
}
export const VIEW = {
  phone: { ...devices['iPhone 15'], defaultBrowserType: undefined }, small: { ...devices['iPhone SE'], defaultBrowserType: undefined }, max: { ...devices['iPhone 15 Pro Max'], defaultBrowserType: undefined }, land: { ...devices['iPhone 15 landscape'], defaultBrowserType: undefined },
  mac: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, laptop: { viewport: { width: 1100, height: 700 } }, wide: { viewport: { width: 1920, height: 1080 } },
}
export const engines = { webkit, chromium }
/** Opens a page and records every error it reports. */
export async function open(browser, view, o = {}) {
  const ctx = await browser.newContext({ ...VIEW[view], ...o }), p = (ctx.setDefaultTimeout(8000), await ctx.newPage()), errors = []
  p.on('pageerror', e => errors.push(String(e.message))); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET|network connection/i.test(m.text())) errors.push(m.text()) })
  p.on('dialog', d => d.accept()); await p.goto(o.url || URL0); await p.waitForSelector('.app'); return { ctx, p, errors }
}
/** Loads sample data straight into this browser, then reopens the app. */
export async function fill(p, extra) {
  await p.evaluate(async recs => { const db = await new Promise((ok, no) => { const r = indexedDB.open('daypilot', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }); await new Promise(ok => { const t = db.transaction('records', 'readwrite'); for (const rec of recs) t.objectStore('records').put({ id: rec.id, rec, seq: 0, dirty: 1 }); t.oncomplete = ok }); db.close() }, seed(extra).records)
  await p.reload(); await p.waitForSelector('#main')
}

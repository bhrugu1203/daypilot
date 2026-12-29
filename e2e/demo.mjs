// A local practice copy with sample data and a test account, for trying the app by hand: node e2e/demo.mjs
// Username sam. The password is DEMO below. It exists only in this temporary local database.
import { server, open, fill, engines, URL0, CODE } from './kit.mjs'
const DEMO = 'practice only words', s = await server(), b = await engines.webkit.launch(), { p } = await open(b, 'mac'); await fill(p)
await p.goto(URL0 + '/?go=settings'); await p.locator('#main').getByRole('button', { name: 'Account and sync' }).click(); await p.locator('#main').getByRole('button', { name: 'Create your account' }).click()
const f = p.locator('dialog[open]').last(); await f.getByLabel('Username').fill('sam'); await f.getByLabel('Password').fill(DEMO); await f.getByLabel('Setup code').fill(CODE); await f.getByRole('button', { name: 'Create', exact: true }).click(); await p.locator('.code').waitFor(); await p.waitForTimeout(3000); await b.close()
console.log('READY ' + URL0); process.on('SIGTERM', async () => { await s.stop(); process.exit(0) }); setInterval(() => {}, 1e6)

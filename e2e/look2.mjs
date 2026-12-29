// Screenshots of any address, with optional clicks: node e2e/look2.mjs view scheme name "/?go=calendar" "js to run" ...
import { server, open, fill, engines, URL0 } from './kit.mjs'
const [view, scheme, ...jobs] = process.argv.slice(2), s = await server(), b = await engines.webkit.launch()
try { const { p, errors } = await open(b, view, { colorScheme: scheme }); await fill(p)
  for (let i = 0; i < jobs.length; i += 3) { const [n, u, act] = jobs.slice(i, i + 3); try { await p.goto(URL0 + u); await p.waitForTimeout(250); if (act) for (const a of act.split(' >> ')) { a.startsWith('key:') ? await p.keyboard.press(a.slice(4)) : a.startsWith('js:') ? await p.evaluate(a.slice(3)) : a.startsWith('type:') ? await p.keyboard.type(a.slice(5)) : await p.locator(a).first().click({ timeout: 4000 }); await p.waitForTimeout(350) } } catch (e) { console.log(n, String(e.message).split('\n')[0]) } await p.screenshot({ path: `e2e/shots/x-${n}.png` }) }
  console.log('errors:', errors.filter(e => !e.includes('apply a stylesheet')))
} finally { await b.close(); s.stop() }

// Takes screenshots of each screen: node e2e/look.mjs <view> <light|dark> [names]
import { server, open, fill, engines, URL0 } from './kit.mjs'
const [view = 'phone', scheme = 'light', only] = process.argv.slice(2), s = await server(), b = await engines.webkit.launch()
try {
  const { p, errors } = await open(b, view, { colorScheme: scheme }); const shot = n => p.screenshot({ path: `e2e/shots/${view}-${scheme}-${n}.png` }), want = n => !only || only.split(',').includes(n)
  if (want('onb')) await shot('onb'); await fill(p)
  for (const g of ['today', 'calendar', 'tasks', 'money', 'habits', 'goals', 'admin', 'notes', 'upcoming', 'notifications', 'settings']) if (want(g)) { await p.goto(`${URL0}/?go=${g}`); await p.waitForTimeout(350); await shot(g); if (!['calendar'].includes(g)) { const o = await p.evaluate(() => { const m = document.querySelector('#main'); return [m.scrollWidth - m.clientWidth, m.scrollHeight] }); if (o[0] > 0) console.log(g, 'wider than the screen by', o[0]); if (o[1] > 1100 && only) { await p.evaluate(() => { document.querySelector('#main').scrollTo(0, 700) }); await shot(g + '2') } } }
  console.log('errors:', errors)
} finally { await b.close(); s.stop() }

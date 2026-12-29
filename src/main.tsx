import { createRoot } from 'react-dom/client'
import './ui/style.css'
import { App, Guard } from './screens/shell'
import { load, say } from './app/store'
import { start } from './app/sync'

// Color first, so a dark screen never flashes white.
try { const [t, a] = JSON.parse(localStorage.getItem('look') || '[]'), r = document.documentElement; r.dataset.theme = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; if (a) r.style.setProperty('--acc0', a) } catch { /* first launch */ }

// Panels stay above the iPhone keyboard.
const vv = window.visualViewport
if (vv) { const f = () => { const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty('--kb', (kb > 80 ? kb : 0) + 'px') }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f) }

if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', async () => {
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }); let asked = false
    const ready = () => { if (!reg.waiting || !reg.active) return; // nothing is active yet on the very first visit
      say('A new version is ready', { stay: true, act: { label: 'Update', run: () => { asked = true; reg.waiting?.postMessage('update') } } }) }
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload() })
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') ready() }) })
    ready(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { ready(); void reg.update().catch(() => {}) } })
  } catch { /* the app still works online */ }
})

const root = createRoot(document.getElementById('root')!)
load().then(() => { root.render(<Guard><App /></Guard>); void start(); }, e => {
  console.error(e); root.render(<div className="page narrow"><section className="card"><div className="empty"><b>DayPilot could not open its storage</b><p>Private Browsing can cause this. Open DayPilot in a normal window, or restart your browser.</p></div></section></div>)
})

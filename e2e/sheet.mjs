// Puts several screenshots side by side: node e2e/sheet.mjs out.png a.png b.png ...
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs'
const [out, h, ...f] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2000, height: +h } })
await p.setContent(`<body style="margin:0;display:inline-flex;gap:10px;background:#888">${f.map(x => `<img height="${h}" src="data:image/png;base64,${readFileSync(x).toString('base64')}">`).join('')}`); await p.locator('body').screenshot({ path: out }); await b.close()

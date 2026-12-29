// Creates the private server keys once. Nothing secret is printed or saved to Git.
//   node scripts/secrets.mjs local   -> writes .dev.vars for testing on this computer
//   node scripts/secrets.mjs live    -> sends new keys to your Cloudflare Worker and saves SETUP-CODE.txt
import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { randomBytes, randomInt, webcrypto } from 'node:crypto'
const mode = process.argv[2]
if (!['local', 'live'].includes(mode)) { console.log('Use: node scripts/secrets.mjs local | live'); process.exit(1) }
if (mode === 'live' && existsSync('SETUP-CODE.txt') && !process.argv.includes('--replace')) { console.log('Live keys already exist (SETUP-CODE.txt). Replacing them would sign everyone out and stop notifications. Add --replace only if you mean it.'); process.exit(1) }
const { publicKey, privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join('').replace(/(.{4})(?=.)/g, '$1-')
const s = { PEPPER: randomBytes(32).toString('base64url'), SETUP_CODE: mode === 'local' ? 'TEST-TEST-TEST' : code, VAPID_PUBLIC: Buffer.from(await webcrypto.subtle.exportKey('raw', publicKey)).toString('base64url'), VAPID_PRIVATE: (await webcrypto.subtle.exportKey('jwk', privateKey)).d }
if (mode === 'local') { writeFileSync('.dev.vars', Object.entries(s).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 }); console.log('Wrote .dev.vars') } else {
  const r = spawnSync('npx', ['wrangler', 'secret', 'bulk'], { input: JSON.stringify(s), encoding: 'utf8' })
  if (r.status !== 0) { console.log('Cloudflare did not accept the keys:\n' + (r.stderr || '').replaceAll(s.PEPPER, '…').replaceAll(s.VAPID_PRIVATE, '…').replaceAll(code, '…')); process.exit(1) }
  writeFileSync('SETUP-CODE.txt', `Your DayPilot setup code (needed once, to create your account):\n\n${code}\n\nKeep this file private. It is never uploaded to GitHub.\n`, { mode: 0o600 })
  console.log('Keys are saved in Cloudflare. Your setup code is in SETUP-CODE.txt')
}

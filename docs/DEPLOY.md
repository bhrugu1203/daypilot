# Publishing and updating

DayPilot is already published. You only need this page to change the code or make another copy.

## Update your copy
In Terminal, inside the DayPilot folder:

```bash
npm install
```

```bash
npm run deploy
```

Open devices show "A new version is ready". Your data is not affected.

If an update adds a file to `worker/migrations`, run this first:

```bash
npx wrangler d1 migrations apply daypilot --remote
```

## Publish a new copy from nothing
1. Make a free Cloudflare account. No card is needed. Install Node.js.
2. `npm install`, then `npx wrangler login`.
3. `npx wrangler d1 create daypilot`, and put the id it prints into `wrangler.jsonc`.
4. `npx wrangler d1 migrations apply daypilot --remote`
5. `npm run deploy`
6. `node scripts/secrets.mjs live`. This creates the private keys, stores them in Cloudflare, and saves your setup code in `SETUP-CODE.txt`.

Private keys are never stored in the code or on GitHub. `.env.example` lists their names.

## Undo a bad update
`npx wrangler rollback`. The database can also be returned to any moment in the last 7 days with Cloudflare's Time Travel.

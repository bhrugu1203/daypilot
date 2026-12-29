# Testing

Last run: December 29, 2026, version 1.1.1.

| Check | Result |
| --- | --- |
| Rules, server, merging, backups (`npm test`) | 139 of 139 passed |
| Ten complete walkthroughs (`npm run e2e`) | 1,440 of 1,440 checks passed |
| Extra features (`node e2e/more.mjs webkit`, then `chromium`) | 46 of 46 in each |

Each walkthrough starts with an empty database on this Mac and drives the real app and server like a person would, with two devices: first launch, Quick Add, editing, repeats, every calendar view, tasks, bills, bank file import, account creation, sync both ways, working with the server switched off, the same item changed on two devices, the Apple Calendar link, widget data, Siri add, wrong passwords, strangers, screen lock, every main screen, backup, full deletion and restore. The ten runs vary the browser engine (Safari's WebKit and Chrome's Chromium), screen (iPhone SE size to a 1920-pixel display, portrait and landscape), light and dark, and reduced motion. Automatic accessibility checks (axe, WCAG AA) run on 11 screens per device.

With 10,000 items, each main screen opened in under a quarter of a second on this Mac.

**Found and fixed on the way:** a change could be lost if the app closed within milliseconds of saving; a new Apple Calendar or widget link was empty for the first seconds; faint calendar numbers; "Paid $1,800 every other Friday" was read as a bill.

## Not tested, needs your devices
- A real iPhone. The iPhone simulator on this Mac was used for adding to the Home Screen, signing in, typing, swiping and updating, which is very close but not the same.
- Notifications actually appearing on your iPhone and Mac. Creating, scheduling, encrypting and sending were tested against a stand-in.
- Face ID and Touch ID sign-in.
- Apple Calendar, Scriptable and Shortcuts themselves. The data they receive was tested.
- Real files from your bank. Sample files in the same layout were used.
- Creating an account on the live site. That is yours to do; it was tested on this Mac only.

## Live site
After publishing, `node e2e/live.mjs` opened the live address in both engines at phone and Mac sizes, added an appointment on the device and, in Chromium, reopened with no connection. Private addresses refused visitors who were not signed in. No account was created.

The reminder job that runs every minute on the live server was seen running without errors on December 29, 2026.

## Try it with sample data
`npm run build`, then `node e2e/demo.mjs` starts a practice copy on this Mac only. The address, username and password are in that file.

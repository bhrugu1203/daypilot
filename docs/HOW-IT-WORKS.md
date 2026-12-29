# How it works, and why

| | A. Web app | B. Native Apple app | C. Web app plus Apple tools (chosen) |
| --- | --- | --- | --- |
| Yearly cost | $0 | $99 for lasting installs | $0 |
| Install | Add to Home Screen | Reinstall every 7 days if free | Add to Home Screen |
| Notifications when closed | Yes | Yes | Yes |
| Widgets | None | Best | Apple Calendar and Scriptable |
| Works offline | Yes | Yes | Yes |
| Upkeep | Low | High | Low |

**One free server.** One Cloudflare Worker serves the app, handles sync, and checks once a minute for reminders to send. The data sits in one D1 database.

**The device comes first.** Every change is saved on your device immediately, then sent to the server. If two devices change different details of the same item, both changes are kept. If they change the same detail, the newer one is used and the other is saved for you to choose.

**Sign-in.** Your password is scrambled on your device before it is sent, and again on the server with a secret key. The server never sees the real password. Sessions use secure cookies that scripts cannot read. Repeated wrong attempts are slowed. New accounts need the setup code.

**Money** is stored in whole cents, so there are no rounding errors.

**Repeats** are worked out from a rule, not stored as thousands of copies, so nothing is duplicated.

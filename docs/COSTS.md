# Costs

Total: **$0**. No card is on file for DayPilot and nothing here is a trial. Limits were read on the official pages on December 29, 2026 and could change.

| Service | Used for | Free limit | Your likely use | Card? | If you go over | Alternative |
| --- | --- | --- | --- | --- | --- | --- |
| Cloudflare Workers Free | App, sync, reminders | 100,000 requests a day, 10 ms of computing each | Estimated 2,000 to 6,000 | No | Errors until the next day. No charge. | Netlify, Deno Deploy |
| Cloudflare D1 Free | Database | 500 MB each, 5 million rows read and 100,000 written a day | A few MB | No | Errors until the next day. No charge. | Turso |
| Apple and browser push | Notifications | No published price or paid tier | Dozens a day | No | Not applicable | Apple Calendar alerts |
| GitHub Free | Copy of the code | Free public repositories | One | No | Not applicable | GitLab |
| Apple Calendar, Shortcuts | Widgets, Siri | Included with your devices | | No | Not applicable | |
| Scriptable (optional) | Styled iPhone widget | Free app | | No | Not applicable | Apple's Calendar widget |

**Surprise charges:** none are possible on Cloudflare's Free plan, which stops instead of billing. Do not press "Upgrade to Paid" in Cloudflare.

**Inactivity:** the Cloudflare pages read did not mention pausing unused projects. Supabase was rejected because its free plan pauses after a week.

**Not used because it costs money:** an Apple Developer membership ($99 a year), which a true App Store app and its own widgets would need.

Sources: developers.cloudflare.com/workers/platform/limits, developers.cloudflare.com/d1/platform/limits, developers.cloudflare.com/d1/platform/pricing, supabase.com/pricing.

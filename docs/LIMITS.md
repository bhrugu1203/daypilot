# Limits, honestly

**Apple**
- DayPilot is a web app you install, not an App Store app. It cannot make its own Home Screen widget, Live Activity or Apple Watch app without a paid Apple membership.
- What you can have instead: Apple's own Calendar widgets showing DayPilot, a Scriptable widget, Shortcuts, and the DayPilot icon.
- Apple decides how often widgets and subscribed calendars refresh.
- It cannot read Apple Reminders. A shortcut can copy them over.
- Apple Calendar shows DayPilot one way. Edits made there do not come back.

**Notifications**
- They are sent by the server even when the app is closed, usually within a minute. No service can promise delivery: Focus, low battery, no signal or Apple can delay them. Keep a second alarm for anything critical.
- Repeating items are prepared 45 days ahead, single items 400 days, briefings 14 days. Opening the app on any device renews this.

**Banking**
- There is no automatic bank connection. Fidelity and Wells Fargo offer no free, official way for one person's own app to connect directly. Reading their websites automatically would break your security rules, so it was not built.
- Plaid has a free trial tier for a few connections. It needs your own Plaid account, and Fidelity was not confirmed on it. It could be added later. File import works today.
- Balances and forecasts are estimates from what you enter.

**Privacy**
- Data travels encrypted and is private to your account, but it is not end-to-end encrypted. Cloudflare stores it, because the server needs it to send reminders.
- The Apple Calendar, widget and Siri links work for anyone who has them. Replace or turn them off at any time.

**Other**
- Attachments are links, not uploaded files.
- One account per copy of DayPilot.
- There is no Pomodoro timer.
- Currencies are never mixed or converted.
- Quick Add understands English sentences using fixed rules, not AI.

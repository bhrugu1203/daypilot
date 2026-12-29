# DayPilot

A private planner for iPhone and Mac: calendar, tasks, bills, subscriptions, habits, goals and reminders in one place. It costs $0 to run, has no ads or tracking, and works offline.

**Your app:** https://daypilot.daypilot.workers.dev

| I want to… | Read |
| --- | --- |
| Start using it (about 10 minutes) | [Start here](docs/START-HERE.md) |
| Learn how to do something | [User guide](docs/USER-GUIDE.md) |
| Fix a problem | [Troubleshooting](docs/TROUBLESHOOTING.md) |
| See what it can and cannot do | [Features](docs/FEATURES.md) and [Limits](docs/LIMITS.md) |
| Check that it is really free | [Costs](docs/COSTS.md) |
| Update it or publish my own copy | [Publishing](docs/DEPLOY.md) |
| Understand how it is built and why | [How it works](docs/HOW-IT-WORKS.md) |
| See what was tested | [Testing](docs/TESTING.md) |

## What is in each folder

| Folder | What it holds |
| --- | --- |
| `src/core` | The rules: dates, repeats, money, typed sentences, bank files, reminders |
| `src/app` | Saving on the device, sync, undo, backups, screen lock |
| `src/screens`, `src/ui` | What you see |
| `worker` | The small server: sign-in, sync, reminders, Apple Calendar link |
| `public` | Icons and the iPhone widget script |
| `tests`, `e2e` | Automatic checks |
| `scripts` | One-time creation of the private keys |

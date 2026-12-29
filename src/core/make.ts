// Builds saveable records from a typed sentence. Used by the app and by Siri Shortcuts.

import type { Parsed } from './parse'
import type { AnyRec, PayKind, SettingsRec } from './types'
export const uid = () => { const a = crypto.getRandomValues(new Uint8Array(12)); let s = ''; for (const x of a) s += '0123456789abcdefghijklmnopqrstuvwxyz'[x % 36]; return Date.now().toString(36) + s }
export const drop = <T extends object>(o: T): T => { for (const k in o) if (o[k] === undefined) delete o[k]; return o }
export function make(p: Parsed, s: SettingsRec, now = Date.now()): AnyRec | null {
  const base = { id: uid(), created: now, updated: now }
  switch (p.kind) {
    case 'event': { if (!p.date) return null; const allDay = !p.start; return drop({ ...base, type: 'event', title: p.title, date: p.date, endDate: p.endDate ?? p.date, start: p.start, end: p.end ?? (p.start ? addMin(p.start, p.dur || 60) : undefined), allDay, tz: allDay ? undefined : s.tz, cat: p.cat, rule: p.rule, location: p.location, reminders: p.reminders, priority: p.priority }) }
    case 'bill': case 'subscription': case 'income': { if (!p.date || p.cents === undefined) return null; const kind = p.kind as PayKind; return drop({ ...base, type: 'payment', kind, name: p.title, cents: p.cents, currency: s.currency, date: p.date, rule: p.rule, cat: p.cat, auto: p.auto, variable: p.variable, state: 'active', trialEnd: p.trialEnd, reminders: p.reminders, keep: kind === 'subscription' ? 'keep' : undefined }) }
    case 'habit': return drop({ ...base, type: 'habit', title: p.title, days: p.rule?.byDay, perWeek: p.perWeek, time: p.start, remind: !!p.start || undefined, cat: p.cat })
    case 'important': { const date = p.date ?? p.by; if (!date) return null; return drop({ ...base, type: 'admin', title: p.title, date, rule: p.rule, kind: p.admin ?? 'other', cat: 'cat:important', reminders: p.reminders ?? (p.admin === 'expires' ? [{ d: 180, t: '09:00' }, { d: 90, t: '09:00' }, { d: 30, t: '09:00' }, { d: 7, t: '09:00' }] : undefined) }) }
    case 'someday': return drop({ ...base, type: 'someday', title: p.title, group: 'Ideas' })
    case 'note': return drop({ ...base, type: 'note', title: p.title, list: 'note' })
    default: { const due = p.kind === 'reminder' || p.kind === 'deadline' ? p.date ?? p.by : p.by ?? (p.rule ? p.date : undefined), plan = due ? undefined : p.date
      return drop({ ...base, type: 'task', title: p.title, due, dueTime: due && p.start ? p.start : undefined, plan, planTime: plan ? p.start : undefined, est: p.dur, rule: p.rule, anchor: p.rule ? due : undefined, cat: p.cat, priority: p.priority, reminders: p.reminders ?? (p.kind === 'reminder' && due ? [p.start ? { m: 0 } : { d: 0, t: '09:00' }] : undefined) }) }
  }
}
export const addMin = (t: string, n: number) => { const [h, m] = t.split(':').map(Number), x = (h * 60 + m + n) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }

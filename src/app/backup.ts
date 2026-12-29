// Full backups, restore checks and calendar file import. Everything here runs on the device.
import { isDate } from '../core/dates'
import { fromIcs, hash } from '../core/ics'
import { drop } from '../core/make'
import { eq } from '../core/merge'
import type { AnyRec, Data, EventRec, SettingsRec } from '../core/types'
export const TYPES = ['event', 'task', 'payment', 'paystatus', 'admin', 'habit', 'habitlog', 'goal', 'note', 'someday', 'category', 'list', 'template', 'txn', 'import', 'calendar', 'remstate', 'dismiss', 'conflict', 'settings'] as const
/** Private links are left out of backup files, so a lost file cannot open your calendar. */
const SECRET = ['feedToken', 'widgetToken', 'quickToken'] as const
export function backupText(d: Data): string {
  const records = TYPES.flatMap(t => d.all(t) as AnyRec[]).map(r => { if (r.type !== 'settings') return r; const s = { ...r } as Partial<SettingsRec>; for (const k of SECRET) delete s[k]; return s })
  return JSON.stringify({ app: 'daypilot', version: 1, made: new Date().toISOString(), count: records.length, records }, null, 1)
}
const NEED: Record<string, (r: any) => boolean> = {
  event: r => typeof r.title === 'string' && isDate(r.date) && isDate(r.endDate), task: r => typeof r.title === 'string', payment: r => typeof r.name === 'string' && Number.isInteger(r.cents) && isDate(r.date),
  paystatus: r => typeof r.pid === 'string' && isDate(r.date), admin: r => typeof r.title === 'string' && isDate(r.date), habit: r => typeof r.title === 'string', habitlog: r => typeof r.hid === 'string' && isDate(r.date),
  goal: r => typeof r.title === 'string', note: r => typeof r.title === 'string', someday: r => typeof r.title === 'string', category: r => typeof r.name === 'string' && /^#[0-9a-f]{6}$/i.test(r.color), list: r => typeof r.name === 'string',
  template: r => typeof r.name === 'string' && r.data && typeof r.data === 'object', txn: r => Number.isInteger(r.cents) && isDate(r.date), calendar: r => /^https:\/\//.test(r.url),
}
export const valid = (r: any): r is AnyRec => !!r && typeof r === 'object' && typeof r.id === 'string' && r.id.length > 0 && r.id.length < 300 && (TYPES as readonly string[]).includes(r.type) && (r.type !== 'settings' || r.id === 'settings') && (NEED[r.type]?.(r) ?? true) && JSON.stringify(r).length < 200000
/** Reads a backup and works out what would change. Nothing is touched until you confirm. */
export function readBackup(text: string, d: Data) {
  let j: any; try { j = JSON.parse(text) } catch { throw new Error('This file could not be read. Choose a backup that ends in .json.') }
  if (j?.app !== 'daypilot' || !Array.isArray(j.records)) throw new Error('This is not a DayPilot backup file.')
  const good = (j.records as unknown[]).filter(valid).slice(0, 100000), have = new Map(TYPES.flatMap(t => d.all(t) as AnyRec[]).map(r => [r.id, r]))
  const strip = (r: AnyRec) => { const { updated: _u, created: _c, ...x } = r as any; return x }
  const add = good.filter(r => r.type !== 'settings' && !have.has(r.id)), changed = good.filter(r => r.type !== 'settings' && have.has(r.id) && !eq(strip(r), strip(have.get(r.id)!)))
  const settings = good.find(r => r.type === 'settings') as SettingsRec | undefined
  if (settings) for (const k of SECRET) { delete settings[k]; if (d.settings[k]) settings[k] = d.settings[k] }
  return { made: String(j.made || ''), add, changed, settings, bad: j.records.length - good.length, total: good.length }
}
export function readCalendarFile(text: string, d: Data, cat?: string) {
  const { name, events, skipped } = fromIcs(text, d.settings.tz), have = new Set(d.all('event').map(e => e.id)), same = new Set(d.all('event').map(e => `${e.title.trim().toLowerCase()}|${e.date}|${e.start || ''}`)), seen = new Set<string>(), now = Date.now(); let dup = 0
  const recs: EventRec[] = []
  for (const e of events) {
    const id = 'ics:' + hash(e.uid), key = `${e.title.trim().toLowerCase()}|${e.date}|${e.start || ''}`
    if (have.has(id) || same.has(key) || seen.has(id)) { dup++; continue }
    seen.add(id); recs.push(drop({ ...e, id, type: 'event', created: now, updated: now, allDay: e.start ? undefined : true, cat }) as EventRec)
  }
  return { name, recs, dup, skipped }
}
/** A quick health check for the saved data. */
export function check(d: Data): string[] {
  const out: string[] = [], bad = TYPES.flatMap(t => d.all(t) as AnyRec[]).filter(r => !valid(r)).length; if (bad) out.push(`${bad} item${bad > 1 ? 's have' : ' has'} missing details`)
  const orphan = d.all('paystatus').filter(s => { const p = d.get(s.pid); return !p || p.deleted }).length; if (orphan) out.push(`${orphan} payment record${orphan > 1 ? 's' : ''} without a payment`)
  const back = d.all('event').filter(e => e.endDate < e.date).length; if (back) out.push(`${back} event${back > 1 ? 's end' : ' ends'} before starting`)
  return out
}

import { D, M, addDays, dn, dow, hm, instant, isDate, local, mins, pad } from './dates'
import type { EventRec, ISODate, Rule } from './types'
import type { ExtEvent } from './items'
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const unesc = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => /n/i.test(c) ? '\n' : c)
const enc = new TextEncoder()
function fold(l: string) { // lines are limited to 75 bytes
  if (enc.encode(l).length <= 74) return l
  let out = '', n = 0
  for (const ch of l) { const b = enc.encode(ch).length; if (n + b > 73) { out += '\r\n '; n = 1 } out += ch; n += b }
  return out
}
const d8 = (s: ISODate) => s.replace(/-/g, '')
const dt = (s: ISODate, m: number) => `${d8(s)}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`
export const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '')
export function rrule(r: Rule, start: ISODate, timed?: { min: number; tz: string }): string {
  const p = [`FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[r.freq]}`]
  if ((r.interval || 1) > 1) p.push('INTERVAL=' + r.interval)
  if (r.freq === 'week') { p.push('BYDAY=' + (r.byDay?.length ? r.byDay : [dow(start)]).map(x => WD[x]).join(',')); if ((r.interval || 1) > 1) p.push('WKST=SU') }
  const late = (d: number) => Array.from({ length: d - 27 }, (_, i) => 28 + i).join(',') // the 28th up to d, take the last one
  if (r.nth) { if (r.freq === 'year') p.push('BYMONTH=' + M(start)); p.push(`BYDAY=${r.nth.n}${WD[r.nth.dow]}`) }
  else if (r.freq === 'month') {
    const days = r.byMonthDay?.length ? r.byMonthDay : [D(start)], l = days.filter(d => d > 28)
    if (l.length === 1 && days.length === 1 && r.short !== 'skip') p.push(`BYMONTHDAY=${late(l[0])};BYSETPOS=-1`)
    else p.push('BYMONTHDAY=' + days.join(','))
  } else if (r.freq === 'year' && M(start) === 2 && D(start) === 29 && r.short !== 'skip') p.push('BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1')
  if (r.count) p.push('COUNT=' + r.count)
  if (r.until) p.push('UNTIL=' + (timed ? utc(instant(r.until, 1439, timed.tz)) : d8(r.until)))
  return p.join(';')
}
function vtimezone(tz: string, year: number): string[] {
  // One VTIMEZONE built from the device's own timezone rules.
  const off = (ms: number) => { const l = local(ms, tz); return dn(l.date) * 1440 + l.min - Math.round(ms / 60000) }
  const f = (m: number) => (m < 0 ? '-' : '+') + pad(Math.floor(Math.abs(m) / 60)) + pad(Math.abs(m) % 60)
  const out = ['BEGIN:VTIMEZONE', 'TZID:' + tz], t0 = Date.UTC(year, 0, 1), ch: { at: number; from: number; to: number }[] = []
  for (let i = 0; i < 365; i++) { let a = t0 + i * 864e5, b = a + 864e5; const x = off(a), y = off(b); if (x === y) continue; while (b - a > 60000) { const m = Math.floor((a + b) / 2 / 60000) * 60000; if (off(m) === x) a = m; else b = m } ch.push({ at: b, from: x, to: y }) }
  if (!ch.length) out.push('BEGIN:STANDARD', `DTSTART:19700101T000000`, `TZOFFSETFROM:${f(off(t0))}`, `TZOFFSETTO:${f(off(t0))}`, 'END:STANDARD')
  for (const c of ch) {
    const w = new Date(c.at + c.from * 60000), k = c.to > c.from ? 'DAYLIGHT' : 'STANDARD', day = w.getUTCDate(), last = new Date(Date.UTC(year, w.getUTCMonth() + 1, 0)).getUTCDate()
    const n = day + 7 > last ? -1 : Math.ceil(day / 7), s = w.toISOString().slice(0, 10)
    out.push('BEGIN:' + k, `DTSTART:${dt(s, w.getUTCHours() * 60 + w.getUTCMinutes())}`, `RRULE:FREQ=YEARLY;BYMONTH=${w.getUTCMonth() + 1};BYDAY=${n}${WD[w.getUTCDay()]}`, `TZOFFSETFROM:${f(c.from)}`, `TZOFFSETTO:${f(c.to)}`, 'END:' + k)
  }
  return [...out, 'END:VTIMEZONE']
}
export interface IcsExtra { uid: string; title: string; date: ISODate; rule?: Rule; exdates?: ISODate[]; notes?: string; updated: number }
/** Apple Calendar reads this. It carries no alerts, so the same reminder never arrives twice. */
export function toIcs(events: EventRec[], extra: IcsExtra[], tzHome: string, name = 'DayPilot'): string {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DayPilot//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(name), 'X-WR-TIMEZONE:' + tzHome, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H']
  const zones = new Map<string, number>()
  for (const e of events) if (!e.allDay && e.start) { const z = e.tz || tzHome, y = +e.date.slice(0, 4); zones.set(z, Math.min(zones.get(z) ?? 9999, y)) }
  for (const [z, y] of zones) L.push(...vtimezone(z, y))
  const one = (e: EventRec, recId?: string, rule?: Rule, ex?: ISODate[]) => {
    const z = e.tz || tzHome, timed = !e.allDay && !!e.start
    L.push('BEGIN:VEVENT', 'UID:' + (e.uid || e.id + '@daypilot'), 'DTSTAMP:' + utc(e.updated || 0), 'LAST-MODIFIED:' + utc(e.updated || 0), 'SUMMARY:' + esc(e.title))
    if (timed) {
      const s = mins(e.start!), en = e.end ? mins(e.end) : (s + 60) % 1440
      const endD = e.endDate > e.date ? e.endDate : en < s ? addDays(e.date, 1) : e.date
      L.push(`DTSTART;TZID=${z}:${dt(e.date, s)}`, `DTEND;TZID=${z}:${dt(endD, en)}`)
    } else L.push(`DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(addDays(e.endDate, 1))}`)
    if (recId) L.push(timed && e.start ? recId : recId)
    if (rule) L.push('RRULE:' + rrule(rule, e.date, timed ? { min: mins(e.start!), tz: z } : undefined))
    for (const x of ex || []) L.push(timed ? `EXDATE;TZID=${z}:${dt(x, mins(e.start!))}` : `EXDATE;VALUE=DATE:${d8(x)}`)
    if (e.location) L.push('LOCATION:' + esc(e.location))
    if (e.notes) L.push('DESCRIPTION:' + esc(e.notes))
    if (e.url && /^https?:/i.test(e.url)) L.push('URL:' + e.url.replace(/[\r\n]/g, ''))
    if (e.tentative) L.push('STATUS:TENTATIVE')
    L.push('END:VEVENT')
  }
  for (const e of events) {
    one(e, undefined, e.rule, e.exdates)
    for (const [k, o] of Object.entries(e.overrides || {})) {
      if (e.exdates?.includes(k)) continue
      const span = dn(e.endDate) - dn(e.date), date = o.date ?? k
      one({ ...e, ...o, id: e.id, type: 'event', date, endDate: o.endDate ?? addDays(date, span) } as EventRec, !e.allDay && e.start ? `RECURRENCE-ID;TZID=${e.tz || tzHome}:${dt(k, mins(e.start))}` : `RECURRENCE-ID;VALUE=DATE:${d8(k)}`)
    }
  }
  for (const x of extra) {
    L.push('BEGIN:VEVENT', `UID:${x.uid}@daypilot`, 'DTSTAMP:' + utc(x.updated || 0), 'SUMMARY:' + esc(x.title), `DTSTART;VALUE=DATE:${d8(x.date)}`, `DTEND;VALUE=DATE:${d8(addDays(x.date, 1))}`)
    if (x.rule) L.push('RRULE:' + rrule(x.rule, x.date))
    for (const e of x.exdates || []) L.push(`EXDATE;VALUE=DATE:${d8(e)}`)
    if (x.notes) L.push('DESCRIPTION:' + esc(x.notes))
    L.push('TRANSP:TRANSPARENT', 'END:VEVENT')
  }
  L.push('END:VCALENDAR')
  return L.map(fold).join('\r\n') + '\r\n'
}
export type Raw = Omit<ExtEvent, 'calId' | 'id'> & { uid: string; notes?: string; url?: string; tentative?: boolean }
const WIN: Record<string, string> = { 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles', 'GMT Standard Time': 'Europe/London', 'India Standard Time': 'Asia/Kolkata', 'US Mountain Standard Time': 'America/Phoenix', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris' }
const zone = (z: string | undefined, home: string) => { if (!z) return undefined; z = z.replace(/^"|"$/g, ''); z = WIN[z] ?? z.replace(/^\/[^/]+\/[^/]+\//, ''); try { new Intl.DateTimeFormat('en', { timeZone: z }); return z } catch { return home } }
export function fromIcs(src: string, home: string, limit = 5000): { name?: string; events: Raw[]; skipped: number } {
  if (!/BEGIN:VCALENDAR/i.test(src.slice(0, 2000))) throw new Error('This file is not a calendar file. Look for one that ends in .ics.')
  const lines = src.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const events: Raw[] = [], over: { uid: string; rid: ISODate; ev: Raw }[] = []
  let name: string | undefined, cur: Record<string, { v: string; p: Record<string, string> }[]> | null = null, depth = 0, skipped = 0
  const when = (x: { v: string; p: Record<string, string> } | undefined) => {
    const m = x?.v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/)
    if (!m) return
    const date = `${m[1]}-${m[2]}-${m[3]}`
    if (!isDate(date)) return
    if (m[4] === undefined) return { date }
    if (m[7]) { const l = local(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), home); return { date: l.date, min: l.min, tz: home, ms: true } }
    return { date, min: +m[4] * 60 + +m[5], tz: zone(x!.p.TZID, home) }
  }
  for (const l of lines) {
    const m = l.match(/^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:]*))*):(.*)$/)
    if (!m) continue
    const k = m[1].toUpperCase(), v = m[3].trim()
    if (k === 'BEGIN') { if (v.toUpperCase() === 'VEVENT') { cur = {}; depth = 0 } else if (cur) depth++; continue }
    if (k === 'END') {
      if (v.toUpperCase() !== 'VEVENT') { if (cur) depth--; continue }
      if (!cur) continue
      const g = (n: string) => cur![n]?.[0], a = when(g('DTSTART')), b = when(g('DTEND'))
      if (!a || g('STATUS')?.v === 'CANCELLED' && !g('RECURRENCE-ID') || events.length >= limit) { skipped++; cur = null; continue }
      const ev: Raw = { uid: g('UID')?.v || `${a.date}-${a.min ?? ''}-${g('SUMMARY')?.v}`, title: unesc(g('SUMMARY')?.v || 'Untitled').slice(0, 300), date: a.date, endDate: a.date }
      if (a.min !== undefined) {
        ev.start = hm(a.min); ev.tz = a.tz
        let end = b?.min !== undefined ? b : undefined
        const du = g('DURATION')?.v.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/)
        if (!end && du) { const t = a.min + (+(du[1] || 0) * 7 + +(du[2] || 0)) * 1440 + +(du[3] || 0) * 60 + +(du[4] || 0); end = { date: addDays(a.date, Math.floor(t / 1440)), min: t % 1440, tz: a.tz } }
        if (end) {
          if (end.tz && a.tz && end.tz !== a.tz) { const c = local(instant(end.date, end.min!, end.tz), a.tz); end = { ...end, ...c } }
          ev.endDate = end.date < a.date ? a.date : end.date; ev.end = hm(end.min!)
        } else ev.end = hm(a.min)
      } else if (b) ev.endDate = b.date > a.date ? addDays(b.date, -1) : a.date
      if (g('LOCATION')?.v) ev.location = unesc(g('LOCATION')!.v).slice(0, 300)
      if (g('DESCRIPTION')?.v) ev.notes = unesc(g('DESCRIPTION')!.v).slice(0, 4000)
      if (/^https?:/i.test(g('URL')?.v || '')) ev.url = g('URL')!.v.slice(0, 500)
      if (g('STATUS')?.v === 'TENTATIVE') ev.tentative = true
      const rr = g('RRULE'); if (rr) { const r = parseRule(rr.v, ev, home); if (r) ev.rule = r }
      const ex = (cur.EXDATE || []).flatMap(x => x.v.split(',').map(v => { const w = when({ v, p: x.p }); return w && (w.min !== undefined && w.tz && ev.tz && w.tz !== ev.tz ? local(instant(w.date, w.min, w.tz), ev.tz).date : w.date) })).filter((x): x is string => !!x)
      if (ex.length) ev.exdates = ex
      const rid = when(g('RECURRENCE-ID'))
      if (rid) over.push({ uid: ev.uid, rid: rid.min !== undefined && rid.tz && ev.tz && rid.tz !== ev.tz ? local(instant(rid.date, rid.min, rid.tz), ev.tz).date : rid.date, ev: g('STATUS')?.v === 'CANCELLED' ? { ...ev, title: '\0' } : ev }); else events.push(ev)
      cur = null; continue
    }
    if (!cur) { if (k === 'X-WR-CALNAME') name = unesc(v).slice(0, 100); continue }
    if (depth) continue
    const p: Record<string, string> = {}
    for (const x of m[2].matchAll(/;([^=;:]+)=("[^"]*"|[^;:]*)/g)) p[x[1].toUpperCase()] = x[2]
    ;(cur[k] ||= []).push({ v, p })
  }
  const byUid = new Map(events.map(e => [e.uid, e]))
  for (const o of over) {
    const e = byUid.get(o.uid)
    if (!e) { if (o.ev.title !== '\0') events.push({ ...o.ev, uid: o.uid + o.rid }); continue }
    if (o.ev.title === '\0') (e.exdates ||= []).push(o.rid)
    else (e.overrides ||= {})[o.rid] = { title: o.ev.title, date: o.ev.date, endDate: o.ev.endDate, start: o.ev.start, end: o.ev.end, location: o.ev.location }
  }
  return { name, events, skipped }
}
function parseRule(v: string, ev: Raw, home: string): Rule | undefined {
  const o = Object.fromEntries(v.split(';').map(x => x.split('=').map(y => y.toUpperCase()))) as Record<string, string>
  const freq: Rule["freq"] | undefined = ({ DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as Record<string, Rule["freq"]>)[o.FREQ]
  if (!freq) return
  const r: Rule = { freq }
  if (+o.INTERVAL > 1) r.interval = Math.min(+o.INTERVAL, 1000)
  if (+o.COUNT) r.count = Math.min(+o.COUNT, 10000)
  if (o.UNTIL) { const m = o.UNTIL.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d))?/); if (m) r.until = m[4] ? local(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), ev.tz || home).date : `${m[1]}-${m[2]}-${m[3]}` }
  const days = (o.BYDAY || '').split(',').map(x => x.match(/^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/)).filter(x => !!x)
  if (freq === 'week' && days.length) r.byDay = days.map(x => WD.indexOf(x[2]))
  else if (freq === 'day' && days.length) { r.freq = 'week'; r.byDay = days.map(x => WD.indexOf(x[2])) }
  else if (days.length && (days[0][1] || o.BYSETPOS)) r.nth = { n: +(days[0][1] || o.BYSETPOS), dow: WD.indexOf(days[0][2]) }
  if (freq === 'month' && o.BYMONTHDAY) { const l = o.BYMONTHDAY.split(',').map(Number).filter(n => n >= -1 && n <= 31 && n); if (o.BYSETPOS === '-1' && l[0] === 28) r.byMonthDay = [Math.max(...l)]; else { r.byMonthDay = l; if (l.some(n => n > 28)) r.short = 'skip' } }
  else if (freq === 'month' && !r.nth && D(ev.date) > 28) r.short = 'skip'
  if (freq === 'year' && M(ev.date) === 2 && D(ev.date) === 29 && !o.BYSETPOS) r.short = 'skip'
  return r
}
/** Stable id for an imported event, so importing the same file twice never makes copies. */
export function hash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (b >>> 0).toString(36) + (a >>> 0).toString(36)
}

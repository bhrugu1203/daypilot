import type { HM, ISODate } from './types'
export const DAY = 86400000
export const pad = (n: number) => String(n).padStart(2, '0')
export const dn = (s: ISODate) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY)
export const ds = (n: number): ISODate => new Date(n * DAY).toISOString().slice(0, 10)
export const mk = (y: number, m: number, d: number): ISODate => ds(Math.round(Date.UTC(y, m - 1, d) / DAY))
export const addDays = (s: ISODate, n: number) => ds(dn(s) + n)
export const diff = (a: ISODate, b: ISODate) => dn(b) - dn(a)
export const dow = (s: ISODate) => (((dn(s) + 4) % 7) + 7) % 7
export const Y = (s: ISODate) => +s.slice(0, 4)
export const M = (s: ISODate) => +s.slice(5, 7)
export const D = (s: ISODate) => +s.slice(8, 10)
export const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
export const addMonths = (s: ISODate, n: number): ISODate => {
  const t = Y(s) * 12 + M(s) - 1 + n, y = Math.floor(t / 12), m = (t % 12 + 12) % 12 + 1
  return mk(y, m, Math.min(D(s), dim(y, m)))
}
export const som = (s: ISODate) => s.slice(0, 8) + '01'
export const eom = (s: ISODate) => mk(Y(s), M(s), dim(Y(s), M(s)))
export const sow = (s: ISODate, ws = 0) => addDays(s, -((dow(s) - ws + 7) % 7))
export const mins = (t: HM) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
export const hm = (m: number): HM => { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60) }
export const isDate = (s: unknown): s is ISODate => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && ds(dn(s)) === s
export const isHM = (s: unknown): s is HM => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

const fmts = new Map<string, Intl.DateTimeFormat>()
function parts(ms: number, tz: string) {
  let f = fmts.get(tz)
  if (!f) fmts.set(tz, f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }))
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(ms)) if (p.type !== 'literal') o[p.type] = +p.value
  return o
}
export const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
/** Wall clock in a timezone at an instant. */
export function local(ms: number, tz: string): { date: ISODate; min: number } {
  const p = parts(ms, tz)
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, min: p.hour * 60 + p.minute }
}
const offset = (ms: number, tz: string) => { const p = parts(ms, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000 }
/** Instant for a wall-clock time. Times skipped by daylight saving move forward; repeated times use the first. */
export function instant(date: ISODate, min: number, tz: string): number {
  const wall = dn(date) * DAY + min * 60000
  const o1 = offset(wall - 14 * 3600000, tz), o2 = offset(wall + 14 * 3600000, tz)
  const a = wall - o1
  if (o1 === o2) return a
  if (offset(a, tz) === o1) return a // valid with the earlier offset (first of a repeated hour)
  const b = wall - o2
  return offset(b, tz) === o2 ? b : a // neither valid = skipped hour, so use the old offset, which lands after the gap
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const mon = (s: ISODate) => MONTHS[M(s) - 1].slice(0, 3)
export function fmtMin(m: number, h24 = false) {
  m = ((m % 1440) + 1440) % 1440
  const h = Math.floor(m / 60), mm = m % 60
  if (h24) return pad(h) + ':' + pad(mm)
  return `${h % 12 || 12}${mm ? ':' + pad(mm) : ''} ${h < 12 ? 'AM' : 'PM'}`
}
export const fmtTime = (t: HM, h24 = false) => fmtMin(mins(t), h24)
export function fmtDate(s: ISODate, today?: ISODate, long = false) {
  const wd = long ? DAYS[dow(s)] : DAYS[dow(s)].slice(0, 3), m = long ? MONTHS[M(s) - 1] : mon(s)
  return `${wd}, ${m} ${D(s)}${today && Y(today) !== Y(s) ? ', ' + Y(s) : ''}`
}
export function rel(s: ISODate, today: ISODate): string {
  const n = diff(today, s)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  if (n < 0) return `${-n} days ago`
  if (n < 60) return `in ${n} days`
  if (n < 700) return `in ${Math.round(n / 30.44)} months`
  return `in ${Math.round(n / 365.25)} years`
}
export function fmtDur(m: number) {
  const h = Math.floor(m / 60), r = Math.round(m % 60)
  return h ? (r ? `${h} h ${r} min` : `${h} hour${h > 1 ? 's' : ''}`) : `${r} min`
}
export const ord = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th')
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

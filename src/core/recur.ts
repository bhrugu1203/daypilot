import { D, DAYS, M, Y, dim, dn, dow, ds, fmtDate, mk, ord, MONTHS, sow } from './dates'
import type { ISODate, Rule } from './types'

const nthDow = (y: number, m: number, n: number, wd: number): ISODate | null => {
  if (n < 0) { const last = mk(y, m, dim(y, m)); return ds(dn(last) - ((dow(last) - wd + 7) % 7)) }
  const d = 1 + ((wd - dow(mk(y, m, 1)) + 7) % 7) + (n - 1) * 7
  return d <= dim(y, m) ? mk(y, m, d) : null
}
const monthDay = (y: number, m: number, d: number, short: Rule['short']): ISODate | null => {
  const n = dim(y, m)
  if (d < 0) return mk(y, m, n)
  if (d > n) return short === 'skip' ? null : mk(y, m, n)
  return mk(y, m, d)
}
function period(start: ISODate, r: Rule, k: number): ISODate[] {
  const step = (r.interval || 1) * k
  if (r.freq === 'day') return [ds(dn(start) + step)]
  if (r.freq === 'week') {
    const base = dn(sow(start)) + step * 7
    return (r.byDay?.length ? [...r.byDay].sort((a, b) => a - b) : [dow(start)]).map(d => ds(base + d))
  }
  const t = r.freq === 'month' ? Y(start) * 12 + M(start) - 1 + step : (Y(start) + step) * 12 + M(start) - 1
  const y = Math.floor(t / 12), m = t % 12 + 1
  if (r.nth) { const d = nthDow(y, m, r.nth.n, r.nth.dow); return d ? [d] : [] }
  const days = r.freq === 'month' && r.byMonthDay?.length ? r.byMonthDay : [D(start)]
  return [...new Set(days.map(d => monthDay(y, m, d, r.short)).filter((x): x is string => !!x))].sort()
}
/** Dates in [from, to], computed on demand so nothing is stored for future repeats. */
export function expand(start: ISODate, rule: Rule | undefined, from: ISODate, to: ISODate, ex?: ISODate[], max = 5000): ISODate[] {
  if (!rule) return start >= from && start <= to && !ex?.includes(start) ? [start] : []
  const out: ISODate[] = [], end = rule.until && rule.until < to ? rule.until : to
  if (end < start || end < from) return out
  const iv = rule.interval || 1
  let k = 0, n = 0
  if (!rule.count && from > start) { // jump close to the window instead of walking from the start
    const gap = dn(from) - dn(start)
    k = rule.freq === 'day' ? gap / iv : rule.freq === 'week' ? gap / 7 / iv - 1 : rule.freq === 'month' ? gap / 31 / iv - 1 : gap / 366 / iv - 1
    k = Math.max(0, Math.floor(k))
  }
  for (let guard = 0; guard < 40000; k++, guard++) {
    const ps = period(start, rule, k)
    for (const d of ps) {
      if (d < start) continue
      if (d > end) return out
      if (rule.count && ++n > rule.count) return out
      if (d >= from && !ex?.includes(d)) { out.push(d); if (out.length >= max) return out }
    }
    if (!ps.length && Y(start) + (k * iv) / (rule.freq === 'year' ? 1 : 12) > Y(end) + 1) return out
  }
  return out
}
export const next = (start: ISODate, rule: Rule | undefined, after: ISODate, ex?: ISODate[]): ISODate | undefined =>
  expand(start, rule, after, ds(dn(after) + (rule?.freq === 'year' ? 366 * 5 * (rule.interval || 1) : 400 * (rule?.interval || 1))), ex, 1)[0]
  ?? (rule ? undefined : start >= after ? start : undefined)

export function describe(r: Rule | undefined, start: ISODate): string {
  if (!r) return 'Does not repeat'
  const n = r.interval || 1, same = (a: number[]) => r.byDay?.length === a.length && a.every(x => r.byDay!.includes(x))
  let s: string
  if (r.freq === 'day') s = n === 1 ? 'Every day' : `Every ${n} days`
  else if (r.freq === 'week') {
    if (same([1, 2, 3, 4, 5])) s = n === 1 ? 'Every weekday' : `Weekdays, every ${n} weeks`
    else if (same([0, 6])) s = n === 1 ? 'Every weekend' : `Weekends, every ${n} weeks`
    else {
      const l = (r.byDay?.length ? [...r.byDay].sort((a, b) => (a || 7) - (b || 7)) : [dow(start)]).map(d => DAYS[d].slice(0, r.byDay && r.byDay.length > 1 ? 3 : 9))
      s = `Every ${n === 1 ? '' : n === 2 ? 'other ' : n + ' weeks on '}${l.join(', ')}`
    }
  } else if (r.freq === 'month') {
    const every = n === 1 ? 'Every month' : `Every ${n} months`
    if (r.nth) s = `${every} on the ${r.nth.n < 0 ? 'last' : ['', 'first', 'second', 'third', 'fourth', 'fifth'][r.nth.n]} ${DAYS[r.nth.dow]}`
    else {
      const l = r.byMonthDay?.length ? r.byMonthDay : [D(start)]
      s = `${every} on the ${l.map(d => d < 0 ? 'last day' : ord(d)).join(' and ')}`
      if (l.some(d => d > 28)) s += r.short === 'skip' ? ' (skips shorter months)' : ' (or the last day of shorter months)'
    }
  } else s = (n === 1 ? 'Every year' : `Every ${n} years`) + (r.nth ? ` on the ${r.nth.n < 0 ? 'last' : ord(r.nth.n)} ${DAYS[r.nth.dow]} of ${MONTHS[M(start) - 1]}` : ` on ${MONTHS[M(start) - 1]} ${D(start)}`)
  if (r.count) s += `, ${r.count} times`
  if (r.until) s += `, until ${fmtDate(r.until)}, ${Y(r.until)}`
  return s
}

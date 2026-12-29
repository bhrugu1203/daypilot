import { addDays, diff, hm, instant, local, mins, Y } from './dates'
import { expand } from './recur'
import { holidays } from './holidays'
import { payOccs } from './pay'
import type { Data, EventRec, ISODate } from './types'

export type Src = 'event' | 'task' | 'payment' | 'admin' | 'holiday' | 'ext'
/** One thing shown on the calendar on specific dates. */
export interface Item {
  key: string; id: string; src: Src; occ: ISODate; title: string; date: ISODate; endDate: ISODate; s?: number; e?: number
  cat?: string; color?: string; done?: boolean; tentative?: boolean; recurring?: boolean; ev?: EventRec; cents?: number; income?: boolean; est?: boolean; currency?: string; calId?: string
}
export interface ExtEvent { id: string; calId: string; title: string; date: ISODate; endDate: ISODate; start?: string; end?: string; tz?: string; rule?: EventRec['rule']; exdates?: ISODate[]; overrides?: EventRec['overrides']; location?: string }

export const spanDays = (e: { date: ISODate; endDate: ISODate }) => Math.max(0, diff(e.date, e.endDate))
/** The event as it appears on one repeat, with that repeat's own edits applied. */
export function at(ev: EventRec, occ: ISODate): EventRec {
  const o = ev.overrides?.[occ], date = o?.date ?? occ
  const endDate = o?.endDate ?? addDays(date, spanDays(ev))
  return { ...ev, ...o, date, endDate, id: ev.id, type: 'event' }
}
export function eventItems(ev: EventRec, from: ISODate, to: ISODate, tz: string): Item[] {
  if (ev.deleted) return []
  const span = spanDays(ev) + 1, out: Item[] = []
  const occs = new Set(expand(ev.date, ev.rule, addDays(from, -span), addDays(to, 1), ev.exdates))
  if (ev.overrides) for (const [k, o] of Object.entries(ev.overrides)) {
    if (ev.exdates?.includes(k)) { occs.delete(k); continue }
    if (o.date && o.date >= addDays(from, -30) && o.date <= to) occs.add(k)
  }
  for (const occ of occs) {
    const e = ev.overrides?.[occ] ? at(ev, occ) : ev
    let date = e === ev ? occ : e.date, endDate = e === ev ? addDays(occ, span - 1) : e.endDate, s: number | undefined, en: number | undefined
    if (!e.allDay && e.start) {
      s = mins(e.start); en = e.end ? mins(e.end) : s + 60
      if (e.end === undefined && en >= 1440) { en -= 1440; endDate = addDays(date, 1) }
      if (endDate === date && en < s) endDate = addDays(date, 1) // overnight
      if (e.tz && e.tz !== tz) { // show the same instant on this device's clock
        const a = local(instant(date, s, e.tz), tz), b = local(instant(endDate, en, e.tz), tz)
        date = a.date; s = a.min; endDate = b.date; en = b.min
      }
    }
    if (date > to || endDate < from) continue
    out.push({ key: ev.id + '|' + occ, id: ev.id, src: 'event', occ, title: e.title, date, endDate, s, e: en, cat: e.cat, color: e.color, tentative: e.tentative, recurring: !!ev.rule, done: e.doneOn?.includes(occ), ev: e })
  }
  return out
}
export interface Filter { cats?: Set<string>; money?: boolean; tasks?: boolean; holidays?: boolean; observances?: boolean; ext?: ExtEvent[]; hiddenCals?: Set<string> }
export function items(d: Data, from: ISODate, to: ISODate, today: ISODate, tz: string, f: Filter = {}): Item[] {
  const out: Item[] = [], hidden = new Set(d.all('category').filter(c => c.hidden).map(c => c.id))
  const show = (c?: string) => !(c && (hidden.has(c) || f.cats?.has(c)))
  for (const ev of d.all('event')) {
    if (!ev.rule && !ev.overrides && (ev.date > addDays(to, 1) || ev.endDate < addDays(from, -1))) continue
    if (show(ev.cat)) out.push(...eventItems(ev, from, to, tz))
  }
  for (const x of f.ext || []) if (!f.hiddenCals?.has(x.calId)) {
    const col = d.get(x.calId) as { color?: string } | undefined
    for (const i of eventItems({ ...x, allDay: !x.start, type: 'event', created: 0, updated: 0 } as EventRec, from, to, tz)) out.push({ ...i, src: 'ext', color: col?.color, calId: x.calId })
  }
  if (f.tasks !== false) for (const t of d.all('task')) {
    const date = t.plan ?? t.due
    if (!date || t.someday || date < from || date > to || !show(t.cat)) continue
    const tm = t.plan ? t.planTime : t.dueTime
    const s = tm ? mins(tm) : undefined, e = s === undefined ? undefined : s + (t.plan ? t.est || 30 : 15)
    out.push({ key: t.id, id: t.id, src: 'task', occ: date, title: t.title, date, endDate: e !== undefined && e > 1440 ? addDays(date, 1) : date, s, e: e === undefined ? undefined : e > 1440 ? e - 1440 : e, cat: t.cat, done: !!t.done })
  }
  for (const a of d.all('admin')) if (!a.done && show(a.cat)) for (const o of expand(a.date, a.rule, from, to))
    out.push({ key: a.id + '|' + o, id: a.id, src: 'admin', occ: o, title: a.title, date: o, endDate: o, cat: a.cat ?? 'cat:important', recurring: !!a.rule })
  if (f.money !== false) for (const p of payOccs(d, from, to, today)) if (show(p.pay.cat))
    out.push({ key: p.key, id: p.pay.id, src: 'payment', occ: p.date, title: p.pay.name, date: p.date, endDate: p.date, cat: p.pay.cat ?? 'cat:bills', done: p.status === 'paid' || p.status === 'skipped', cents: p.cents, currency: p.pay.currency, income: p.pay.kind === 'income', est: p.est, recurring: !!p.pay.rule })
  if (f.holidays) for (let y = Y(from); y <= Y(to); y++) for (const h of holidays(y))
    if (h.date >= from && h.date <= to && (h.federal || f.observances)) out.push({ key: 'h' + h.date + h.name, id: 'h' + h.date, src: 'holiday', occ: h.date, title: h.name, date: h.date, endDate: h.date, color: '#8B93A3' })
  return sortItems(out)
}
const rank = (i: Item) => i.s === undefined ? (i.src === 'holiday' ? -2 : -1) : i.s
export const sortItems = (a: Item[]) => a.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : rank(x) - rank(y) || diff(x.date, y.endDate) - diff(x.date, x.endDate) || (x.title < y.title ? -1 : 1))
export function byDay(list: Item[], from: ISODate, to: ISODate): Map<ISODate, Item[]> {
  const m = new Map<ISODate, Item[]>()
  for (const i of list) {
    let d = i.date < from ? from : i.date
    // an event that ends at midnight does not belong to the next day
    const end = i.e === 0 && i.endDate > i.date ? addDays(i.endDate, -1) : i.endDate
    for (; d <= end && d <= to; d = addDays(d, 1)) { const l = m.get(d); l ? l.push(i) : m.set(d, [i]) }
  }
  return m
}
/** Minutes this item covers on a day, or null when it has no time. */
export function on(i: Item, day: ISODate): [number, number] | null {
  if (i.s === undefined || i.e === undefined) return null
  if (day < i.date || day > i.endDate) return null
  const a = day === i.date ? i.s : 0, b = day === i.endDate ? i.e : 1440
  return b > a ? [a, b] : b === a && day === i.date ? [a, a + 1] : null
}
export function conflicts(list: Item[], day: ISODate): [Item, Item][] {
  const t = list.filter(i => (i.src === 'event' || i.src === 'ext' || (i.src === 'task' && !i.done)) && !i.tentative && !i.done).map(i => ({ i, r: on(i, day) })).filter((x): x is { i: Item; r: [number, number] } => !!x.r).sort((a, b) => a.r[0] - b.r[0])
  const out: [Item, Item][] = []
  for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length && t[b].r[0] < t[a].r[1]; b++) out.push([t[a].i, t[b].i])
  return out
}
export const timeOf = (i: Item) => i.s === undefined ? undefined : hm(i.s)

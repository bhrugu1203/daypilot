import { addDays, diff, dow, hm, mins } from './dates'
import { on, type Item } from './items'
import type { Block, ISODate, SettingsRec, TaskRec } from './types'
export interface Slot { date: ISODate; s: number; e: number }
/** Bedtimes after midnight (such as 00:30) count as the end of the same day. */
const bed = (s: SettingsRec) => { const b = mins(s.bed); return b <= mins(s.wake) ? 1440 : b }
const pads = (i: Item, s: SettingsRec): [number, number] => {
  const lead = (i.ev?.travel ?? (i.ev?.location ? s.travel : 0)) + (i.ev?.prep || 0)
  return [Math.max(lead, 0), i.ev?.travel ?? 0]
}
export function busy(list: Item[], date: ISODate, s: SettingsRec, buffer = true): [number, number][] {
  const r: [number, number][] = []
  for (const i of list) {
    if (i.done || i.src === 'holiday' || i.src === 'payment' || i.src === 'admin') continue
    const t = on(i, date)
    if (!t) continue
    const [a, b] = pads(i, s), g = buffer ? s.buffer : 0
    r.push([t[0] - a - g, t[1] + b + g])
  }
  for (const b of s.blocks) if (b.days.includes(dow(date))) {
    const a = mins(b.start), e = mins(b.end)
    if (e > a) r.push([a, e]); else { r.push([a, 1440]); r.push([0, e]) }
  }
  r.sort((a, b) => a[0] - b[0])
  const m: [number, number][] = []
  for (const x of r) { const l = m[m.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else m.push([x[0], x[1]]) }
  return m
}
export function free(list: Item[], date: ISODate, s: SettingsRec, from = 0, min = 15, buffer = true): Slot[] {
  let c = Math.max(mins(s.wake), from)
  const end = bed(s), out: Slot[] = []
  for (const [a, b] of busy(list, date, s, buffer)) { if (a - c >= min) out.push({ date, s: c, e: Math.min(a, end) }); c = Math.max(c, b) }
  if (end - c >= min) out.push({ date, s: c, e: end })
  return out.filter(x => x.e - x.s >= min)
}
export const freeMin = (l: Item[], date: ISODate, s: SettingsRec, from = 0) => free(l, date, s, from, 15, false).reduce((a, x) => a + x.e - x.s, 0)
export const blockOn = (s: SettingsRec, date: ISODate): Block[] => s.blocks.filter(b => b.days.includes(dow(date)))
const up5 = (m: number) => Math.ceil(m / 5) * 5

export function findTime(list: Item[], s: SettingsRec, today: ISODate, now: number, dur: number, by: ISODate, max = 6): Slot[] {
  const out: Slot[] = []
  for (let d = today; d <= by && out.length < max * 4; d = addDays(d, 1)) for (const f of free(list, d, s, d === today ? up5(now + 5) : 0, dur)) {
    const a = up5(f.s), fs = mins(s.focusStart)
    const st = f.s <= fs && f.e >= fs + dur ? fs : a
    if (st + dur <= f.e) out.push({ date: d, s: st, e: st + dur })
  }
  // one suggestion per day first, so the choices are spread out
  const seen = new Set<string>(), first = out.filter(x => !seen.has(x.date) && seen.add(x.date))
  return [...first, ...out.filter(x => !first.includes(x))].slice(0, max).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.s - b.s)
}
export const score = (t: TaskRec, day: ISODate) => (t.due ? Math.max(-5, 30 - diff(day, t.due) * 4) + (t.due <= day ? 40 : 0) : 0) + (t.priority || 0) * 14 + (t.plan && t.plan <= day ? 12 : 0)
export interface Proposal { taskId: string; title: string; date: ISODate; s: number; e: number; part?: string }
export interface Plan { items: Proposal[]; left: { task: TaskRec; missing: number; late: boolean }[] }
/** Fits flexible tasks into open time. Appointments are never moved. */
export function plan(tasks: TaskRec[], list: Item[], s: SettingsRec, today: ISODate, now: number, days: number, perDay?: number): Plan {
  const ids = new Set(tasks.map(t => t.id)), out: Proposal[] = [], left: Plan['left'] = []
  const base = list.filter(i => !(i.src === 'task' && ids.has(i.id)))
  const slots = new Map<ISODate, Slot[]>(), used = new Map<ISODate, number>()
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i)
    if (days > 1 && i > 0 && s.daysOff.includes(dow(d))) continue
    slots.set(d, free(base, d, s, i === 0 ? up5(now + 5) : 0)); used.set(d, 0)
  }
  const cap = perDay ?? s.maxWork, fs = mins(s.focusStart), fe = mins(s.focusEnd)
  for (const t of [...tasks].sort((a, b) => score(b, today) - score(a, today) || (a.due || '9') .localeCompare(b.due || '9') || (b.est || 30) - (a.est || 30))) {
    let need = t.est || 30, part = 0
    const total = need, many = need > s.session
    while (need > 0) {
      const chunk = Math.min(need, s.session)
      let best: { sl: Slot; at: number; v: number } | undefined
      for (const [d, ss] of slots) {
        if (t.due && d > t.due && d > today) continue
        if (used.get(d)! + chunk > cap) continue
        for (const sl of ss) {
          let st = up5(sl.s)
          if ((t.priority || 0) >= 2 && chunk >= 45 && sl.s < fs && sl.e >= fs + chunk) st = fs
          if (st + chunk > sl.e) continue
          // prefer earlier days for urgent work, lighter days otherwise, and focus hours for hard work
          const v = diff(today, d) * (t.due ? 3 : 2) + used.get(d)! / 40 - (chunk >= 45 && st >= fs && st + chunk <= fe + 30 ? 2 : 0) + st / 1440
          if (!best || v < best.v) best = { sl, at: st, v }
        }
      }
      if (!best) break
      const { sl, at } = best, e = at + chunk, l = slots.get(sl.date)!
      out.push({ taskId: t.id, title: t.title, date: sl.date, s: at, e, part: many ? `${++part}/${Math.ceil(total / s.session)}` : undefined })
      l.splice(l.indexOf(sl), 1, ...[{ date: sl.date, s: sl.s, e: at - s.breakMin }, { date: sl.date, s: e + s.breakMin, e: sl.e }].filter(x => x.e - x.s >= 15))
      used.set(sl.date, used.get(sl.date)! + chunk); need -= chunk
    }
    if (need > 0) left.push({ task: t, missing: need, late: !!t.due && diff(today, t.due) < days })
  }
  return { items: out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.s - b.s), left }
}
export const load = (list: Item[], date: ISODate) => list.reduce((a, i) => { const r = i.src === 'holiday' || i.done ? null : on(i, date); return a + (r ? Math.min(r[1] - r[0], 600) : i.src === 'holiday' || i.done || i.date > date || i.endDate < date ? 0 : i.src === 'event' ? 90 : 25) }, 0)
export const slotText = (x: { s: number; e: number }) => `${hm(x.s)}–${hm(x.e)}`

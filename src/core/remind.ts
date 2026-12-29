import { D, addDays, dow, fmtMin, instant, isHM, local, mins, plural, rel, sow, eom, som } from './dates'
import { expand } from './recur'
import { conflicts, eventItems, items, type Item } from './items'
import { open, payOccs, overview } from './pay'
import { freeMin } from './plan'
import { fmt } from './money'
import type { Data, HabitLogRec, HM, ISODate, Reminder, RemStateRec, Target, TaskRec } from './types'

export interface Rem { key: string; fire: number; title: string; body: string; url: string; target: Target; ref: string; occ: string; kind: 'event' | 'task' | 'payment' | 'admin' | 'habit' | 'brief' }

const when = (m: number) => m === 0 ? 'now' : m < 60 ? `in ${m} min` : m % 1440 === 0 ? (m === 1440 ? 'tomorrow' : `in ${m / 1440} days`) : m % 60 === 0 ? `in ${plural(m / 60, 'hour')}` : `in ${Math.floor(m / 60)} h ${m % 60} min`
export const remLabel = (r: Reminder): string => {
  if (r.at) return r.at.replace('T', ' at ')
  if (r.m !== undefined) return r.m === 0 ? 'At start time' : r.m < 60 ? `${r.m} minutes before` : r.m < 1440 ? `${+(r.m / 60).toFixed(1)} hour${r.m === 60 ? '' : 's'} before` : r.m % 10080 === 0 ? `${plural(r.m / 10080, 'week')} before` : `${plural(+(r.m / 1440).toFixed(1), 'day')} before`
  const d = r.d || 0, t = r.t ? ` at ${fmtMin(mins(r.t))}` : ''
  return (d === 0 ? 'On the day' : d % 30 === 0 && d >= 30 ? `${plural(d / 30, 'month')} before` : d % 7 === 0 ? `${plural(d / 7, 'week')} before` : `${plural(d, 'day')} before`) + t
}
/** Every reminder that should be sent between now and the end of the window. Built fresh from the
 *  data each time, so editing or deleting something automatically updates or cancels its reminders. */
export function reminders(d: Data, now: number, days = 400): Rem[] {
  const s = d.settings, tz = s.tz, today = local(now, tz).date, out: Rem[] = []
  const near = addDays(today, 45), far = addDays(today, days), maxT = now + days * 864e5
  const cats = new Map(d.all('category').map(c => [c.id, c]))
  const state = new Map(d.all('remstate').map(r => [r.key, r]))
  const target = (cat?: string): Target => { const n = cat && cats.get(cat)?.notify; return s.target === 'none' ? 'none' : n || s.target }
  const push = (r: Omit<Rem, 'fire'>, fire: number, start?: number, exact?: boolean) => {
    if (r.target === 'none') return
    const st = state.get(r.key) as RemStateRec | undefined
    if (st?.status === 'snoozed' && st.until && st.until > now) { out.push({ ...r, key: `${r.key}~${st.until}`, fire: st.until }); return }
    if (st || fire <= now || fire > maxT) return
    if (s.quietOn && !exact) {
      const l = local(fire, tz), a = mins(s.quietStart), b = mins(s.quietEnd), inQ = a > b ? l.min >= a || l.min < b : l.min >= a && l.min < b
      if (inQ && a !== b) { const f = instant(l.min >= b && a > b ? addDays(l.date, 1) : l.date, b, tz); if (start === undefined || f < start) fire = f }
    }
    out.push({ ...r, fire })
  }
  const add = (base: Omit<Rem, 'fire' | 'key' | 'title' | 'body'>, list: Reminder[], date: ISODate, min: number | undefined, z: string, text: (r: Reminder, fire: number) => [string, string]) => {
    const start = min === undefined ? undefined : instant(date, min, z), seen = new Set<number>()
    for (const r of list) {
      const fire = r.at ? instant(r.at.slice(0, 10), mins(r.at.slice(11, 16)), tz) : r.m !== undefined ? (start ?? instant(date, 540, z)) - r.m * 60000 : instant(addDays(date, -(r.d || 0)), mins(isHM(r.t) ? r.t : '09:00'), tz)
      if (seen.has(fire)) continue
      seen.add(fire)
      const [title, body] = text(r, fire)
      push({ ...base, key: `${base.ref}|${base.occ}|${r.at ?? (r.m !== undefined ? 'm' + r.m : 'd' + (r.d || 0) + (r.t || ''))}`, title, body }, fire, start, !!r.at || (r.m === 0 && start !== undefined))
    }
  }
  const secret = (t: string, generic: string) => s.hideTitles ? generic : t

  for (const ev of d.all('event')) {
    const list = ev.reminders ?? (ev.allDay || !ev.start ? s.remAllDay : s.remEvent)
    if (!list.length && !ev.travel) continue
    const freq = ev.rule && (ev.rule.freq === 'day' || ev.rule.freq === 'week')
    const lead = Math.max(0, ...list.map(r => r.d ?? Math.ceil((r.m || 0) / 1440)))
    for (const i of eventItems(ev, today, freq ? addDays(near, lead) : addDays(far, 1), ev.tz || tz)) {
      const e = i.ev!, l = i.ev!.reminders ?? list, tgt = target(e.cat)
      const base = { url: `/?open=${ev.id}&occ=${i.occ}`, target: tgt, ref: ev.id, occ: i.occ, kind: 'event' as const }
      add(base, l, i.date, i.s, ev.tz || tz, (r, fire) => {
        const day = rel(i.date, local(fire, tz).date), t = i.s === undefined ? cap1(day) : `${r.m !== undefined && r.m < 1440 ? cap1(when(r.m)) + ' · ' : cap1(day) + ' at '}${fmtMin(i.s, s.h24)}`
        return [secret(e.title, 'Upcoming event'), t + (e.location && !s.hideTitles ? ` · ${e.location}` : '')]
      })
      if (e.travel && i.s !== undefined) {
        const m = e.travel + (e.prep || 0), st = instant(i.date, i.s, ev.tz || tz)
        push({ ...base, key: `${ev.id}|${i.occ}|leave`, title: secret(`Time to leave for ${e.title}`, 'Time to leave'), body: `${e.travel} min travel. Starts at ${fmtMin(i.s, s.h24)}` }, st - m * 60000, st, true)
      }
    }
  }
  for (const t of d.all('task')) {
    if (t.done || t.someday) continue
    const base = { url: `/?open=${t.id}`, target: target(t.cat), ref: t.id, occ: t.due || t.plan || '', kind: 'task' as const }
    if (t.plan && t.planTime && t.plan >= today) add({ ...base, occ: 'plan' + t.plan + t.planTime }, [{ m: 0 }], t.plan, mins(t.planTime), tz, () => [secret(t.title, 'Planned task'), 'Time to start' + (t.est ? ` · ${t.est} min` : '')])
    const date = t.due ?? t.plan
    if (!date) { const at = (t.reminders || []).filter(r => r.at); if (at.length) add(base, at, today, undefined, tz, () => [secret(t.title, 'Task reminder'), 'Reminder']); continue }
    add(base, t.reminders ?? (t.due ? s.remTask : []), date, t.due && t.dueTime ? mins(t.dueTime) : undefined, tz, (_r, fire) => [secret(t.title, 'Task reminder'), `${t.due ? 'Due ' : ''}${rel(date, local(fire, tz).date)}${t.dueTime ? ' at ' + fmtMin(mins(t.dueTime), s.h24) : ''}`])
    if (t.due && s.overdue && t.reminders?.length !== 0) for (const n of [1, 3]) push({ ...base, key: `${t.id}|${t.due}|over${n}`, title: secret(t.title, 'Overdue task'), body: `Still open. It was due ${n === 1 ? 'yesterday' : '3 days ago'}.` }, instant(addDays(t.due, n), 540, tz))
  }
  for (const p of d.all('payment')) {
    const base = { url: `/?open=${p.id}`, target: target(p.cat), ref: p.id, kind: 'payment' as const }
    const amt = (c: number) => s.hideMoneyPush || s.hideTitles ? '' : ` · ${fmt(c, p.currency)}${p.variable ? ' (estimate)' : ''}`
    const list = p.reminders ?? (p.kind === 'income' ? [] : p.kind === 'subscription' ? s.remSub : s.remBill)
    if (p.state === 'active') {
      for (const [k, dt, w] of [['trial', p.trialEnd, 'free trial ends'], ['cancel', p.cancelBy, 'cancellation deadline is'], ['price', p.priceDate, 'price changes']] as const)
        if (dt && dt >= today) add({ ...base, occ: k + dt }, [{ d: 3, t: '09:00' }, { d: 1, t: '09:00' }, ...(k === 'cancel' ? [{ d: 0, t: '09:00' }] : [])], dt, undefined, tz, (_r, f) => [secret(`${p.name} ${w} ${rel(dt, local(f, tz).date)}`, 'Subscription reminder'), k === 'price' ? 'Review it before the new price starts.' : 'Decide whether to keep it.'])
    }
    if (!list.length && !s.overdue) continue
    for (const o of payOccs(d, addDays(today, -3), p.rule?.freq === 'week' || p.rule?.freq === 'day' ? near : far, today, p)) {
      if (!open(o)) continue
      const verb = p.kind === 'income' ? 'expected' : p.kind === 'subscription' ? 'renews' : p.auto ? 'will be charged' : 'is due'
      add({ ...base, url: `/?open=${p.id}&occ=${o.date}`, occ: o.date }, list, o.date, undefined, tz, (_r, f) => [secret(`${p.name} ${verb} ${rel(o.date, local(f, tz).date)}`, 'Payment reminder'), (p.auto ? 'Automatic payment' : p.kind === 'income' ? 'Income' : 'Pay it yourself') + (p.method && !s.hideTitles ? ` · ${p.method}` : '') + amt(o.cents)])
      if (s.overdue && p.kind !== 'income') for (const n of [1, 3]) push({ ...base, url: `/?open=${p.id}&occ=${o.date}`, occ: o.date, key: `${p.id}|${o.date}|over${n}`, title: secret(p.auto ? `Did ${p.name} go through?` : `${p.name} is overdue`, 'Payment reminder'), body: (p.auto ? 'Confirm it so your totals stay right.' : `It was due ${n === 1 ? 'yesterday' : '3 days ago'}. Mark it paid to stop these.`) + amt(o.cents) }, instant(addDays(o.date, n), 540, tz))
    }
  }
  for (const a of d.all('admin')) if (!a.done) for (const o of expand(a.date, a.rule, today, addDays(far, 0)))
    add({ url: `/?open=${a.id}`, target: target(a.cat), ref: a.id, occ: o, kind: 'admin' }, a.reminders ?? s.remAdmin, o, undefined, tz, (_r, f) => [secret(a.title, 'Important date'), cap1(rel(o, local(f, tz).date)) + (a.checklist?.some(c => !c.done) ? ` · ${plural(a.checklist.filter(c => !c.done).length, 'step')} left to prepare` : '')])
  const logs = new Set(d.all('habitlog').filter((l: HabitLogRec) => l.state !== 'none').map(l => l.hid + l.date))
  for (const h of d.all('habit')) if (h.remind && h.time && !h.paused) for (let n = 0; n < 14; n++) {
    const day = addDays(today, n)
    if ((h.days?.length && !h.days.includes(dow(day))) || logs.has(h.id + day)) continue
    push({ key: `${h.id}|${day}|h`, title: secret(h.title, 'Habit reminder'), body: 'Tap when you are done.', url: '/?go=habits', target: target(h.cat), ref: h.id, occ: day, kind: 'habit' }, instant(day, mins(h.time), tz))
  }
  for (const b of briefTimes(d, today, 14)) {
    const fire = instant(b.date, mins(b.time), tz)
    if (fire > now && b.target !== 'none') { const x = briefing(d, b.kind, b.date); out.push({ key: `brief|${b.kind}|${b.date}`, fire, title: x.title, body: s.hideTitles ? 'Your briefing is ready.' : x.short, url: `/?brief=${b.kind}&on=${b.date}`, target: b.target, ref: 'brief', occ: b.date, kind: 'brief' }) }
  }
  const uniq = new Map(out.map(r => [r.key, r]))
  return [...uniq.values()].sort((a, b) => a.fire - b.fire).slice(0, 1200)
}
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export type BriefKind = 'morning' | 'evening' | 'weekly' | 'monthly'
function briefTimes(d: Data, today: ISODate, n: number) {
  const s = d.settings, out: { kind: BriefKind; date: ISODate; time: HM; target: Target }[] = []
  for (let i = 0; i < n; i++) {
    const date = addDays(today, i)
    if (s.morning.on) out.push({ kind: 'morning', date, ...s.morning })
    if (s.evening.on) out.push({ kind: 'evening', date, ...s.evening })
    if (s.weekly.on && dow(date) === s.weekly.dow) out.push({ kind: 'weekly', date, ...s.weekly })
    if (s.monthly.on && (D(date) === s.monthly.dom || (date === eom(date) && D(date) < s.monthly.dom))) out.push({ kind: 'monthly', date, ...s.monthly })
  }
  return out
}
export interface Section { title: string; lines: string[] }
export interface Briefing { title: string; short: string; intro: string; sections: Section[] }
const names = (l: string[], n = 2) => l.length <= n ? l.join(' and ') : `${l.slice(0, n).join(', ')} and ${l.length - n} more`
export function briefing(d: Data, kind: BriefKind, date: ISODate): Briefing {
  const s = d.settings, has = (p: string) => s.briefParts.includes(p), who = s.name ? `, ${s.name}` : '', tm = (m: number) => fmtMin(m, s.h24)
  const span: [ISODate, ISODate] = kind === 'morning' ? [date, date] : kind === 'evening' ? [addDays(date, 1), addDays(date, 1)] : kind === 'weekly' ? [addDays(date, 1), addDays(date, 7)] : [som(date), eom(date)]
  const [a, b] = span, list = items(d, a, b, date, s.tz, { money: false, tasks: false, holidays: s.showHolidays })
  const evs = list.filter(i => i.src === 'event'), timed = evs.filter(i => i.s !== undefined)
  const pays = payOccs(d, a, addDays(b, kind === 'morning' || kind === 'evening' ? 3 : 0), date).filter(open), bills = pays.filter(p => p.pay.kind !== 'income'), inc = pays.filter(p => p.pay.kind === 'income')
  const tasks = d.all('task').filter(t => !t.done && !t.someday), dated = (t: TaskRec) => t.plan ?? t.due
  const inSpan = tasks.filter(t => { const x = dated(t); return x && (x <= b && (kind === 'morning' ? true : x >= a)) }), late = tasks.filter(t => { const x = dated(t); return x && x <= (kind === 'evening' ? date : addDays(date, -1)) })
  const sec: Section[] = [], line = (i: Item) => `${kind === 'weekly' || kind === 'monthly' ? shortDay(i.date) + ' · ' : ''}${i.title}${i.s === undefined ? '' : ' at ' + tm(i.s)}`
  const money = (p: { cents: number; pay: { currency: string } }) => fmt(p.cents, p.pay.currency, s.hideAmounts)
  if (has('events')) sec.push({ title: kind === 'monthly' ? 'Major commitments' : 'Appointments', lines: (kind === 'monthly' ? evs.filter(i => !i.recurring || i.s === undefined) : evs).slice(0, 25).map(line) })
  if (has('tasks')) { sec.push({ title: 'Tasks', lines: inSpan.slice(0, 20).map(t => t.title) }); if (kind !== 'morning' && late.length) sec.push({ title: 'Unfinished', lines: late.slice(0, 12).map(t => t.title) }) }
  if (has('payments')) { sec.push({ title: kind === 'monthly' ? 'Expenses and renewals' : 'Upcoming payments', lines: bills.slice(0, 25).map(p => `${p.pay.name} ${kind === 'monthly' ? shortDay(p.date) : rel(p.date, date)} · ${money(p)}`) }); if (inc.length) sec.push({ title: 'Expected income', lines: inc.map(p => `${p.pay.name} ${shortDay(p.date)} · ${money(p)}`) }) }
  const fm = [] as number[]; for (let x = a; x <= b && fm.length < 7; x = addDays(x, 1)) fm.push(freeMin(items(d, x, x, date, s.tz, { money: false }), x, s))
  const free = fm.reduce((x, y) => x + y, 0), hrs = `${Math.round(free / 30) / 2} hours`
  if (has('free') && kind !== 'monthly') sec.push({ title: 'Open time', lines: [`About ${hrs} free ${kind === 'weekly' ? 'this coming week' : kind === 'evening' ? 'tomorrow' : 'today'}`] })
  const adm = d.all('admin').filter(x => !x.done).flatMap(x => expand(x.date, x.rule, a, addDays(b, kind === 'monthly' ? 30 : 14)).map(o => ({ x, o })))
  const dl = tasks.filter(t => t.due && t.due > b && t.due <= addDays(b, 7))
  if (has('deadlines')) sec.push({ title: 'Important dates and deadlines', lines: [...adm.map(({ x, o }) => `${x.title} ${rel(o, date)}`), ...dl.map(t => `${t.title} due ${rel(t.due!, date)}`)].slice(0, 12) })
  if (has('habits') && kind === 'weekly') { const w = sow(date, s.weekStart), log = d.all('habitlog').filter(l => l.state === 'done' && l.date >= w && l.date <= date); sec.push({ title: 'Habits this week', lines: d.all('habit').filter(h => !h.paused).map(h => `${h.title}: ${plural(log.filter(l => l.hid === h.id).length, 'time')}`) }) }
  if (has('goals') && kind === 'monthly') sec.push({ title: 'Goals', lines: d.all('goal').filter(g => !g.done).map(g => `${g.title}${g.milestones?.length ? `: ${g.milestones.filter(m => m.done).length} of ${g.milestones.length} steps` : ''}`) })
  if (kind === 'evening' || kind === 'weekly') { const prep = evs.filter(i => i.ev?.checklist?.some(c => !c.done)); if (prep.length) sec.push({ title: 'Prepare', lines: prep.map(i => `${i.title}: ${plural(i.ev!.checklist!.filter(c => !c.done).length, 'thing')} to get ready`) }) }
  const sections = sec.filter(x => x.lines.length), first = timed[0]
  const counts = [evs.length && plural(evs.length, 'appointment'), inSpan.length && plural(inSpan.length, 'task'), bills.length && plural(bills.length, 'payment')].filter(Boolean).join(', ')
  if (kind === 'morning') return { title: `Good morning${who}`, short: (counts ? counts + '.' : 'Nothing scheduled today.') + (first ? ` First: ${first.title} at ${tm(first.s!)}.` : '') + (bills[0] ? ` ${bills[0].pay.name} is due ${rel(bills[0].date, date)}.` : ''), intro: first ? `Your first appointment is ${first.title} at ${tm(first.s!)}.` : 'No timed appointments today.', sections }
  if (kind === 'evening') return { title: 'Your plan for tomorrow', short: (evs.length ? names(evs.map(line), 3) + '.' : 'Tomorrow is open.') + (late.length ? ` ${plural(late.length, 'unfinished task')} from today.` : ''), intro: evs.length ? 'Here is what tomorrow looks like.' : 'Nothing is scheduled tomorrow.', sections }
  if (kind === 'weekly') return { title: 'Your week ahead', short: counts ? counts + ' coming up.' : 'A quiet week ahead.', intro: conflictsIn(d, a, b) || 'Here is what is coming up.', sections }
  const o = overview(d, date)
  return { title: 'Your month ahead', short: counts ? counts + ' this month.' : 'Nothing scheduled this month yet.', intro: `Expected expenses this month: ${fmt(o.expenses, o.cur, s.hideAmounts)}.`, sections }
}
const shortDay = (s: ISODate) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow(s)] + ' ' + +s.slice(5, 7) + '/' + D(s)
function conflictsIn(d: Data, a: ISODate, b: ISODate) {
  let n = 0
  const l = items(d, a, b, a, d.settings.tz, { money: false })
  for (let x = a; x <= b; x = addDays(x, 1)) n += conflicts(l, x).length
  return n ? `${plural(n, 'overlap')} to sort out this week.` : ''
}

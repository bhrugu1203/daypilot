// Builds the calendar feed for Apple Calendar and the small summary for widgets and Siri.
import { addDays, addMonths, fmtMin, local, plural, rel } from '../core/dates'
import { toIcs, type IcsExtra } from '../core/ics'
import { items } from '../core/items'
import { fmt } from '../core/money'
import { open, payOccs } from '../core/pay'
import type { Data } from '../core/types'
export function feedText(d: Data): string {
  const s = d.settings, off = new Set(s.feedOff || []), today = local(Date.now(), s.tz).date
  const ok = (c?: string) => !off.has(c || 'cat:other')
  const extra: IcsExtra[] = d.all('admin').filter(a => !a.done && ok(a.cat)).map(a => ({ uid: a.id, title: a.title, date: a.date, rule: a.rule, updated: a.updated }))
  if (s.feedTasks !== false) for (const t of d.all('task')) if (!t.done && !t.someday && (t.due || t.plan) && ok(t.cat)) extra.push({ uid: t.id, title: '☐ ' + t.title, date: (t.plan ?? t.due)!, updated: t.updated })
  if (s.feedMoney) for (const o of payOccs(d, addDays(today, -31), addMonths(today, 6), today)) if (ok(o.pay.cat) && open(o)) extra.push({ uid: o.key.replace('|', '-'), title: `${o.pay.name}${s.feedAmounts ? ' ' + fmt(o.cents, o.pay.currency) : ''}${o.pay.kind === 'income' ? ' (income)' : ' due'}`, date: o.date, updated: o.pay.updated })
  return toIcs(d.all('event').filter(e => ok(e.cat)), extra, s.tz)
}
export function widgetText(d: Data): string {
  const s = d.settings, today = local(Date.now(), s.tz).date, hide = !s.widgetMoney
  const days = Array.from({ length: 14 }, (_, n) => {
    const date = addDays(today, n), l = items(d, date, date, today, s.tz, { money: false, holidays: s.showHolidays }).filter(i => !i.done)
    const ev = l.filter(i => i.src === 'event' || i.src === 'admin' || i.src === 'holiday').slice(0, 8).map(i => ({ t: i.title, s: i.date < date ? undefined : i.s, e: i.e, at: i.s === undefined ? 'All day' : fmtMin(i.s, s.h24), c: i.color || (d.get(i.cat || '') as { color?: string })?.color || '#70798A', id: i.id }))
    const tk = d.all('task').filter(t => !t.done && !t.someday && ((t.plan ?? t.due) === date || (n === 0 && (t.plan ?? t.due ?? '9') < date))).slice(0, 8).map(t => ({ t: t.title, late: !!t.due && t.due < date }))
    const pay = payOccs(d, date, addDays(date, 6), today).filter(o => open(o) && o.pay.kind !== 'income').slice(0, 6).map(o => ({ t: o.pay.name, d: rel(o.date, date), a: hide ? undefined : fmt(o.cents, o.pay.currency) }))
    const f = ev.find(e => e.s !== undefined), names = ev.slice(0, 4).map(e => e.at === 'All day' ? e.t : `${e.t} at ${e.at}`)
    const say = [ev.length ? `You have ${plural(ev.length, 'appointment')}: ${names.join(', ')}.` : 'Nothing is scheduled.', tk.length ? `${plural(tk.length, 'task')}: ${tk.slice(0, 4).map(t => t.t).join(', ')}.` : '', pay.length ? `Coming up to pay: ${pay.slice(0, 3).map(p => `${p.t} ${p.d}`).join(', ')}.` : ''].filter(Boolean).join(' ')
    return { date, ev, tk, pay, first: f?.t, say }
  })
  return JSON.stringify({ v: 1, tz: s.tz, h24: s.h24, accent: s.accent, name: s.name, days })
}

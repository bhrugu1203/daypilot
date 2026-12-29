import { addDays, cap, diff, dow, eom, fmtDur, fmtMin, plural, rel, sow, DAYS, D, mon } from './dates'
import { expand } from './recur'
import { conflicts, items, on, type ExtEvent } from './items'
import { open, payOccs, type PayOcc } from './pay'
import { free, load } from './plan'
import { fmt } from './money'
import type { Data, ISODate } from './types'
export type ActKind = 'paid' | 'done' | 'open' | 'reschedule' | 'go' | 'plan' | 'week' | 'find' | 'adminDone' | 'tomorrow'
export interface Insight { key: string; icon: string; tone: 'urgent' | 'warn' | 'info' | 'good'; text: string; sub?: string; acts: { kind: ActKind; label: string; id?: string; occ?: string; go?: string }[]; rank: number }

const day = (d: ISODate, today: ISODate) => { const n = diff(today, d); return n > 1 && n < 7 ? `on ${DAYS[dow(d)]}` : n >= 7 && n < 45 ? `on ${mon(d)} ${D(d)}` : rel(d, today) }
export function insights(d: Data, today: ISODate, now: number, tz: string, ext: ExtEvent[] = [], all = false): Insight[] {
  const s = d.settings, out: Insight[] = [], nowMs = Date.now()
  const add = (i: Insight) => out.push(i)
  const pays = payOccs(d, addDays(today, -90), addDays(today, 30), today).filter(open), bills = pays.filter(p => p.pay.kind !== 'income')
  const money = (o: PayOcc) => fmt(o.cents, o.pay.currency, s.hideAmounts) + (o.est ? ' est.' : '')
  for (const o of bills) {
    const n = diff(today, o.date), id = o.pay.id, occ = o.date, acts: Insight['acts'] = [{ kind: 'paid', label: 'Mark paid', id, occ }, { kind: 'open', label: 'Details', id, occ }]
    if (o.status === 'overdue') add({ key: 'od' + o.key, icon: 'alert', tone: 'urgent', text: `${o.pay.name} is overdue`, sub: `${money(o)}, was due ${rel(o.date, today)}`, acts, rank: 0 })
    else if (o.status === 'pending') add({ key: 'pc' + o.key, icon: 'check', tone: 'warn', text: `Did ${o.pay.name} go through?`, sub: `${money(o)}, expected ${rel(o.date, today)}`, acts, rank: 12 })
    else if (n <= (o.pay.kind === 'subscription' ? 2 : 5)) add({ key: 'p' + o.key, icon: o.pay.kind === 'subscription' ? 'repeat' : 'wallet', tone: n <= 1 ? 'warn' : 'info', text: `${o.pay.name} ${o.pay.kind === 'subscription' ? 'renews' : o.pay.auto ? 'will be charged' : 'is due'} ${day(o.date, today)}`, sub: money(o), acts, rank: 10 + n })
  }
  for (const o of pays) if (o.pay.kind === 'income' && o.date < today && diff(o.date, today) < 30) add({ key: 'in' + o.key, icon: 'wallet', tone: 'info', text: `Did you receive ${o.pay.name}?`, sub: `${money(o)}, expected ${rel(o.date, today)}`, acts: [{ kind: 'paid', label: 'Received', id: o.pay.id, occ: o.date }], rank: 15 })
  for (const p of d.all('payment')) if (p.state === 'active') for (const [k, dt, t] of [['tr', p.trialEnd, 'free trial ends'], ['cb', p.cancelBy, 'should be cancelled by'], ['pr', p.priceDate, 'changes price']] as const) {
    const n = dt ? diff(today, dt) : -1
    if (dt && n >= 0 && n <= 7) add({ key: k + p.id + dt, icon: 'clock', tone: n <= 2 ? 'urgent' : 'warn', text: k === 'cb' ? `Last chance to cancel ${p.name} is ${day(dt, today)}` : `${p.name} ${t} ${day(dt, today)}`, acts: [{ kind: 'open', label: 'Review', id: p.id }], rank: 4 + n })
  }
  const week = bills.filter(o => o.date >= today && diff(today, o.date) < 7 && o.pay.currency === s.currency)
  if (week.length > 1) add({ key: 'wk' + today, icon: 'wallet', tone: 'info', text: `${fmt(week.reduce((a, o) => a + o.cents, 0), s.currency, s.hideAmounts)} in payments over the next 7 days`, sub: week.slice(0, 3).map(o => o.pay.name).join(', '), acts: [{ kind: 'go', label: 'See money', go: 'money' }], rank: 24 })
  const list = items(d, today, addDays(today, 8), today, tz, { ext, holidays: true, money: false })
  for (let i = 0; i < (all ? 7 : 3); i++) {
    const x = addDays(today, i), c = conflicts(list, x)
    c.slice(0, 2).forEach(([a, b]) => { if (i || (on(b, x)?.[1] ?? 0) > now) add({ key: `cf${a.key}${b.key}`, icon: 'layers', tone: 'warn', text: `${a.title} and ${b.title} overlap ${day(x, today)}`, sub: `${fmtMin(on(b, x)![0], s.h24)} to ${fmtMin(Math.min(on(a, x)![1], on(b, x)![1]), s.h24)}`, acts: [{ kind: 'reschedule', label: `Move ${b.title}`, id: b.id, occ: b.occ }], rank: 6 + i }) })
  }
  const tom = addDays(today, 1)
  for (const i of list) if (i.src === 'event' && i.date === tom && !i.recurring) add({ key: 't' + i.key, icon: 'calendar', tone: 'info', text: `${i.title} is tomorrow${i.s === undefined ? '' : ' at ' + fmtMin(i.s, s.h24)}`, sub: i.ev?.location, acts: [{ kind: 'open', label: 'Details', id: i.id, occ: i.occ }], rank: 18 })
  const tasks = d.all('task').filter(t => !t.done && !t.someday)
  const late = tasks.filter(t => t.due && t.due < today), left = tasks.filter(t => !t.due && t.plan && t.plan < today)
  for (const t of late.slice(0, all ? 50 : 3)) add({ key: 'l' + t.id + t.due, icon: 'alert', tone: 'urgent', text: `${t.title} is overdue`, sub: `Was due ${rel(t.due!, today)}`, acts: [{ kind: 'done', label: 'Done', id: t.id }, { kind: 'reschedule', label: 'Reschedule', id: t.id }], rank: 1 })
  if (left.length === 1 || all) left.forEach(t => add({ key: 'u' + t.id + t.plan, icon: 'check', tone: 'info', text: `Unfinished from ${rel(t.plan!, today)}: ${t.title}`, acts: [{ kind: 'done', label: 'Done', id: t.id }, { kind: 'reschedule', label: 'Reschedule', id: t.id }], rank: 9 }))
  else if (left.length) add({ key: 'un' + today, icon: 'check', tone: 'info', text: `${plural(left.length, 'unfinished task')} from earlier days`, sub: left.slice(0, 3).map(t => t.title).join(', '), acts: [{ kind: 'plan', label: 'Find new times' }], rank: 9 })
  for (const t of tasks) if (t.due && t.due >= today && diff(today, t.due) <= (all ? 21 : 10) && ((t.priority || 0) >= 2 || diff(today, t.due) <= 2 || (t.est || 0) >= 60 || all)) add({ key: 'dl' + t.id + t.due, icon: 'flag', tone: diff(today, t.due) <= 1 ? 'warn' : 'info', text: `${t.title} is due ${day(t.due, today)}`, sub: t.est ? `About ${fmtDur(t.est)} of work` : undefined, acts: [{ kind: 'done', label: 'Done', id: t.id }, { kind: 'find', label: 'Find time', id: t.id }], rank: 14 + diff(today, t.due) })
  // is there enough open time before each deadline?
  let need = 0
  for (const t of tasks.filter(t => t.due && t.est && t.due >= today && diff(today, t.due) < 7).sort((a, b) => a.due! < b.due! ? -1 : 1)) {
    need += t.est!
    let have = 0
    for (let x = today; x <= t.due!; x = addDays(x, 1)) have += free(list.filter(i => i.src !== 'task'), x, s, x === today ? now : 0).reduce((a, f) => a + f.e - f.s, 0)
    if (need > have) { add({ key: 'im' + t.id + today, icon: 'alert', tone: 'urgent', text: `Not enough open time before ${t.title} is due`, sub: `You need ${fmtDur(need)} and have ${fmtDur(have)} free`, acts: [{ kind: 'week', label: 'Plan my week' }], rank: 3 }); break }
  }
  for (const a of d.all('admin')) if (!a.done) {
    if (!a.rule && a.date < today) { add({ key: 'ao' + a.id, icon: 'alert', tone: 'urgent', text: a.kind === 'expires' ? `${a.title} (date has passed)` : `${a.title} is past due`, sub: rel(a.date, today), acts: [{ kind: 'adminDone', label: 'Done', id: a.id }, { kind: 'open', label: 'Details', id: a.id }], rank: 5 }); continue }
    const o = expand(a.date, a.rule, today, addDays(today, a.kind === 'expires' || a.kind === 'renewal' ? 90 : 14), undefined, 1)[0]
    if (o) add({ key: 'ad' + a.id + o, icon: a.kind === 'birthday' ? 'gift' : 'star', tone: diff(today, o) <= 3 ? 'warn' : 'info', text: `${a.title} ${a.kind === 'expires' && !/expir/i.test(a.title) ? 'expires' : 'is'} ${day(o, today)}`.replace(/(expires|expiration) is /i, '$1 '), sub: a.checklist?.some(c => !c.done) ? `${plural(a.checklist.filter(c => !c.done).length, 'step')} left` : undefined, acts: [{ kind: 'open', label: 'Details', id: a.id }], rank: 16 + diff(today, o) / 7 })
  }
  if (now < 18 * 60) {
    const l = list.filter(i => i.date <= today && i.endDate >= today), aft = now < 720 ? 720 : now
    const f = free(l, today, s, aft, 30, false).filter(x => x.s < 1020).map(x => ({ s: x.s, e: Math.min(x.e, 1080) })).filter(x => x.e - x.s >= 30), t = f.reduce((a, x) => a + x.e - x.s, 0)
    if (t >= 60) add({ key: 'fr' + today, icon: 'sun', tone: 'good', text: `You have ${fmtDur(Math.round(t / 30) * 30)} free this afternoon`, sub: f.map(x => `${fmtMin(x.s, s.h24)} to ${fmtMin(x.e, s.h24)}`).slice(0, 2).join(', '), acts: [{ kind: 'plan', label: 'Plan it' }], rank: 26 })
  }
  const nw = addDays(sow(today, s.weekStart), 7), l2 = items(d, nw, addDays(nw, 6), today, tz, { ext, money: false }), tot = Array.from({ length: 7 }, (_, i) => load(l2, addDays(nw, i))).reduce((a, b) => a + b, 0)
  if (tot > 2100) add({ key: 'bw' + nw, icon: 'layers', tone: 'warn', text: 'Next week looks busy', sub: `${plural(l2.filter(i => i.src === 'event').length, 'appointment')} and ${plural(l2.filter(i => i.src === 'task').length, 'task')}`, acts: [{ kind: 'week', label: 'Plan my week' }], rank: 25 })
  if ((s.lastBackup || 0) < nowMs - 45 * 864e5 && d.all('event').length + d.all('task').length > 25) add({ key: 'bk' + eom(today), icon: 'shield', tone: 'info', text: 'Time to save a backup', sub: 'It takes one tap', acts: [{ kind: 'go', label: 'Back up', go: 'backups' }], rank: 40 })
  const hid = new Map(d.all('dismiss').map(x => [x.key, x.until]))
  return out.filter(i => all || !((hid.get(i.key) ?? 0) > nowMs)).map(i => ({ ...i, text: cap(i.text) })).sort((a, b) => a.rank - b.rank)
}

// Everything a button can do to your data, in one place.
import { addDays, addMonths, diff, fmtDate, hm, mins, rel } from '../core/dates'
import { completeTask, editEvent, removeEvent, type Scope } from '../core/edit'
import type { ActKind } from '../core/insights'
import { at, spanDays, type Item } from '../core/items'
import { addMin, drop, uid } from '../core/make'
import { payOccs, psId } from '../core/pay'
import type { Proposal } from '../core/plan'
import type { AnyRec, EventRec, HabitLogRec, ISODate, PayStatus, PayStatusRec, PaymentRec, RemStateRec, TaskRec } from '../core/types'
import { ask, choose, go, sheet, shutAll } from './nav'
import { all, change, data, get, now, rows, say, type Tx } from './store'
export const stamp = <T extends object>(o: T) => ({ id: uid(), created: Date.now(), updated: Date.now(), ...o })
export const titleOf = (r?: AnyRec) => !r ? '' : 'title' in r ? r.title as string : 'name' in r ? (r as { name: string }).name : ''
const KIND: Record<string, string> = { event: 'event', task: 'task', payment: 'pay', admin: 'admin', goal: 'goal', note: 'note', habit: 'habit', someday: 'someday' }
export function openRec(id: string, occ?: string) { const r = get(id); if (!r || r.deleted) return say('That item is no longer here.'); if (r.type === 'txn') return go('money', { tab: 'bank' }); sheet(KIND[r.type] || 'event', { id, occ }) }
export const openItem = (i: Item) => { if (i.src === 'holiday') return; if (i.src === 'ext') return sheet('ext', { item: i }); openRec(i.id, i.occ) }

export async function scopeOf(ev: EventRec, verb: string, danger = false): Promise<Scope | undefined> {
  if (!ev.rule) return 'all'
  return choose<Scope>(`${verb} repeating event`, 'This event repeats. What should change?', [{ label: 'Only this one', value: 'one', danger }, { label: 'This and all later ones', value: 'next', danger }, { label: 'Every one', value: 'all', danger }])
}
export async function saveEvent(ev: EventRec, occ: ISODate, to: EventRec, label = 'Event saved', scope?: Scope) {
  const s = scope ?? await scopeOf(ev, 'Change'); if (!s) return false
  change(label, t => editEvent(ev, occ, to, s).forEach(t.put)); return true
}
/** Drag and drop, or a quick move to another day or time. */
export async function moveItem(i: Item, date: ISODate, s?: number, dur?: number) {
  const h24 = data.settings.h24
  if (i.src === 'task') { const t = get(i.id) as TaskRec; if (t.due && date > t.due && !await ask('Later than the deadline', `${t.title} is due ${fmtDate(t.due)}. Plan it for ${fmtDate(date)} anyway?`, 'Plan it anyway')) return; return change('Task moved', x => x.patch<TaskRec>(t.id, { plan: date, planTime: s === undefined ? undefined : hm(s), est: dur ?? t.est })) }
  if (i.src === 'admin') { const a = get(i.id); if (a?.type === 'admin') { if (a.rule) return say('Open this item to change a repeating date.'); return change('Date moved', x => x.patch(a.id, { date })) } }
  if (i.src === 'payment') return say('Open the payment to change its date.')
  if (i.src !== 'event') return say('This comes from another calendar, so change it there.')
  const ev = get(i.id) as EventRec, was = at(ev, i.occ)
  if (was.locked && !await ask('This event is locked', `Move ${was.title} anyway?`, 'Move it')) return
  const to: EventRec = { ...was, date, endDate: addDays(date, spanDays(was)) }
  if (s !== undefined) { const len = dur ?? (was.start && was.end ? mins(was.end) - mins(was.start) + diff(was.date, was.endDate) * 1440 : 60); to.allDay = false; to.start = hm(s); to.end = hm(s + len); to.endDate = addDays(date, Math.floor((s + len) / 1440)); to.tz = data.settings.tz }
  await saveEvent(ev, i.occ, to, `Moved to ${fmtDate(date)}${s !== undefined ? ', ' + fmt12(s, h24) : ''}`)
}
const fmt12 = (m: number, h24: boolean) => { const h = Math.floor(m / 60) % 24, x = String(m % 60).padStart(2, '0'); return h24 ? `${h}:${x}` : `${h % 12 || 12}:${x} ${h < 12 ? 'AM' : 'PM'}` }

/** Move a task to another day. A date you had already reached or passed moves with it, and a repeating task keeps its rhythm. */
export function moveTask(id: string, date: ISODate, time?: string, keep = false) {
  const t = get(id) as TaskRec, d = now().date, dl = !!t.due && !(t.due >= d && date <= t.due)
  change(`${dl ? 'Now due' : 'Moved to'} ${rel(date, d)}`, x => x.patch<TaskRec>(id, dl ? { due: date, dueTime: keep ? t.dueTime : time, plan: undefined, planTime: undefined, ...(t.rule ? { anchor: t.anchor ?? t.due } : {}) } : { plan: date, planTime: time }))
}
/** Finished, paid or deleted things should not keep ringing. */
export function finishTask(id: string) {
  const t = get(id) as TaskRec; if (!t) return
  if (t.done) return change('Task reopened', x => x.patch<TaskRec>(id, { done: undefined }))
  const out = completeTask(t, now().date), later = out.length > 1 ? out[1].due : undefined
  change(later ? `Done. Next one ${rel(later, now().date)}` : 'Task done', x => out.forEach(x.put))
}
export const setPay = (pid: string, date: ISODate, status: PayStatus | null, cents?: number, label?: string) => {
  const p = get(pid) as PaymentRec, id = psId(pid, date), old = get(id) as PayStatusRec | undefined, live = old && !old.deleted ? old : undefined
  if (status === null) return change(label || 'Marked as not paid', x => x.del(id))
  const occ = payOccs(data, date, date, now().date, p)[0]
  change(label || (status === 'paid' ? p.kind === 'income' ? `${p.name} received` : `${p.name} marked paid` : status === 'skipped' ? `Skipped ${p.name} this time` : 'Payment updated'), x => {
    x.put(drop({ ...(live || stamp({})), id, type: 'paystatus', pid, date, status, cents: cents ?? live?.cents ?? occ?.cents ?? p.cents, paidOn: status === 'paid' ? now().date : undefined, deleted: undefined }) as PayStatusRec)
    if (status === 'paid' && !p.rule && p.kind !== 'subscription') return
  })
}
export const logHabit = (hid: string, date: ISODate, state: HabitLogRec['state']) => change(state === 'done' ? 'Nice, habit done' : state === 'skip' ? 'Skipped for today' : 'Habit cleared', x => x.put({ ...stamp({}), id: `${hid}:${date}`, type: 'habitlog', hid, date, state }), { quiet: true })
export async function removeItem(id: string, occ?: string) {
  const r = get(id); if (!r) return false
  if (r.type === 'event' && r.rule && occ) {
    const s = await scopeOf(r, 'Delete', true); if (!s) return false
    const k = removeEvent(r, occ, s); change('Event deleted', x => k ? x.put(k) : x.del(id)); return true
  }
  change(`${titleOf(r) || 'Item'} deleted`, x => { x.del(id); if (r.type === 'habit') all('habitlog').filter(l => l.hid === id).forEach(l => x.del(l.id)); if (r.type === 'payment') all('paystatus').filter(l => l.pid === id).forEach(l => x.del(l.id)) })
  return true
}
export const restore = (id: string) => { const r = rows.get(id)?.rec; if (!r) return; change(`${titleOf(r) || 'Item'} restored`, x => { x.put({ ...r, deleted: undefined } as AnyRec); if (r.type === 'payment' || r.type === 'habit') for (const q of rows.values()) if (q.rec.deleted && r.deleted && Math.abs(q.rec.deleted - r.deleted) < 1000 && ((q.rec.type === 'paystatus' && q.rec.pid === id) || (q.rec.type === 'habitlog' && q.rec.hid === id))) x.put({ ...q.rec, deleted: undefined } as AnyRec) }) }

const copyOf = (e: EventRec, date: ISODate): EventRec => drop({ ...e, ...stamp({}), date, endDate: addDays(date, spanDays(e)), rule: undefined, exdates: undefined, overrides: undefined, doneOn: undefined, uid: undefined, importId: undefined, checklist: e.checklist?.map(c => ({ ...c, done: undefined })) })
export function duplicate(id: string, occ?: string) { const r = get(id); if (!r) return; if (r.type === 'event') { const c = copyOf(at(r, occ || r.date), at(r, occ || r.date).date); change('Copy made', x => x.put(c), { act: { label: 'Open', run: () => sheet('event', { id: c.id, occ: c.date }) } }) } else { const c = { ...r, ...stamp({}), done: undefined } as AnyRec; change('Copy made', x => x.put(c)) } }
export const clip = { events: [] as { ev: EventRec; off: number; }[], text: '' }
export function copyEvent(id: string, occ: string) { const e = at(get(id) as EventRec, occ); clip.events = [{ ev: e, off: 0 }]; clip.text = e.title; say(`Copied ${e.title}. Choose a day, then Paste.`) }
export function copyDays(items: Item[], from: ISODate, label: string) { clip.events = items.filter(i => i.src === 'event' && i.date >= from).map(i => ({ ev: at(get(i.id) as EventRec, i.occ), off: diff(from, i.date) })); clip.text = label; say(clip.events.length ? `Copied ${clip.events.length} event${clip.events.length > 1 ? 's' : ''}. Open another date and choose Paste.` : 'There are no events to copy.') }
export function paste(date: ISODate) { if (clip.events.length) change(`Pasted ${clip.text}`, x => clip.events.forEach(c => x.put(copyOf(c.ev, addDays(date, c.off))))) }

export function applyPlan(l: Proposal[]) {
  change(`Planned ${l.length} item${l.length === 1 ? '' : 's'}`, x => {
    const by = new Map<string, Proposal[]>(); for (const p of l) { const g = by.get(p.taskId); g ? g.push(p) : by.set(p.taskId, [p]) }
    for (const [id, ps] of by) { const t = get(id) as TaskRec
      if (ps.length === 1) x.patch<TaskRec>(id, { plan: ps[0].date, planTime: hm(ps[0].s), est: t.est ?? ps[0].e - ps[0].s })
      else ps.forEach((p, i) => x.put({ ...stamp({}), type: 'event', title: `${t.title} (${i + 1} of ${ps.length})`, date: p.date, endDate: p.date, start: hm(p.s), end: hm(p.e), tz: data.settings.tz, cat: t.cat, taskId: id, reminders: [{ m: 0 }] })) }
  })
}
export function runAct(a: { kind: ActKind; id?: string; occ?: string; go?: string }) {
  switch (a.kind) {
    case 'paid': { const p = get(a.id!) as PaymentRec; return p.variable ? sheet('pay', { id: a.id, occ: a.occ }) : setPay(a.id!, a.occ!, 'paid') }
    case 'done': return finishTask(a.id!)
    case 'open': return openRec(a.id!, a.occ)
    case 'reschedule': return sheet('move', { id: a.id, occ: a.occ })
    case 'go': return go(a.go!)
    case 'plan': return sheet('plan', { days: 1 })
    case 'week': return sheet('plan', { days: 7 })
    case 'find': return sheet('find', { taskId: a.id })
    case 'tomorrow': return sheet('tomorrow')
    case 'adminDone': return finishAdmin(a.id!)
  }
}
export function finishAdmin(id: string) { const r = get(id); if (r?.type !== 'admin') return; if (r.rule) { const n = r.rule.freq === 'year' ? addMonths(r.date, 12 * (r.rule.interval || 1)) : undefined; return change('Done for this time', x => x.patch(id, n ? { date: n, checklist: r.checklist?.map(c => ({ ...c, done: undefined })) } : { done: Date.now() })) } change(r.done ? 'Reopened' : `${r.title} done`, x => x.patch(id, { done: r.done ? undefined : Date.now() })) }
export const dismissInsight = (key: string, until: number, label = 'Hidden') => change(label, x => x.put({ ...stamp({}), id: 'dis:' + key, type: 'dismiss', key, until }))
export const remState = (key: string, status: RemStateRec['status'], extra: Partial<RemStateRec> = {}, label = '') => change(label, x => x.put(drop({ ...stamp({}), id: 'rs:' + key, type: 'remstate', key, status, ...extra }) as RemStateRec), { quiet: !label })
/** Moves unfinished planned tasks to today, only when the person turned that on. Deadlines never move. */
export function rollover() { const t = now().date, l = all('task').filter(x => !x.done && !x.due && x.plan && x.plan < t); if (data.settings.rollover && l.length) change('', x => l.forEach(k => x.patch<TaskRec>(k.id, { plan: t, planTime: undefined }))) }
export type { Tx }
export { addMin, shutAll }

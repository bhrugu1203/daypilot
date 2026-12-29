// Rules for changing repeating items: just this one, this and later ones, or all of them.
import { addDays, D, diff, dow } from './dates'
import { at, spanDays } from './items'
import { drop, uid } from './make'
import { eq } from './merge'
import { expand, next } from './recur'
import type { EventRec, ISODate, Rule, TaskRec } from './types'
export type Scope = 'one' | 'next' | 'all'
const FIELDS: (keyof EventRec)[] = ['title', 'date', 'endDate', 'start', 'end', 'allDay', 'tz', 'cat', 'color', 'location', 'notes', 'priority', 'reminders', 'checklist', 'url', 'prep', 'travel', 'tentative', 'locked', 'links']
const shiftRule = (r: Rule | undefined, n: number, to: ISODate): Rule | undefined => {
  if (!r || !n) return r
  const x = { ...r }
  if (x.byDay) x.byDay = [...new Set(x.byDay.map(d => ((d + n) % 7 + 7) % 7))].sort()
  if (x.byMonthDay?.length === 1 && x.byMonthDay[0] > 0) x.byMonthDay = [D(to)]
  if (x.nth) { x.nth = { n: D(to) > 28 ? -1 : Math.ceil(D(to) / 7), dow: dow(to) } }
  return x
}
const keysFrom = <T>(o: Record<ISODate, T> | undefined, ok: (k: ISODate) => boolean, n = 0) => { const e = Object.entries(o || {}).filter(([k]) => ok(k)).map(([k, v]) => [addDays(k, n), v] as const); return e.length ? Object.fromEntries(e) : undefined }
const list = (l: ISODate[] | undefined, ok: (k: ISODate) => boolean, n = 0) => { const r = (l || []).filter(ok).map(k => addDays(k, n)); return r.length ? r : undefined }

/** `to` is the event exactly as the person wants to see it on this repeat. */
export function editEvent(ev: EventRec, occ: ISODate, to: EventRec, scope: Scope): EventRec[] {
  if (!ev.rule) return [drop({ ...to, id: ev.id, exdates: undefined, overrides: undefined })]
  const was = at(ev, occ)
  if (scope === 'one') {
    const o: Record<string, unknown> = {}, base = { ...ev, date: occ, endDate: addDays(occ, spanDays(ev)) } as unknown as Record<string, unknown>
    for (const k of FIELDS) { const v = (to as unknown as Record<string, unknown>)[k]; if (!eq(v, base[k])) o[k] = v === undefined ? null : v }
    if (o.date && !o.endDate) o.endDate = to.endDate
    const overrides = { ...ev.overrides, [occ]: o as Partial<EventRec> }
    if (!Object.keys(o).length) delete overrides[occ]
    return [drop({ ...ev, overrides: Object.keys(overrides).length ? overrides : undefined })]
  }
  const first = expand(ev.date, ev.rule, ev.date, occ, undefined, 2)[0]
  const n = diff(was.date, to.date), ruleChanged = !eq(to.rule, ev.rule)
  const patch: Record<string, unknown> = {}
  for (const k of FIELDS) if (k !== 'date' && k !== 'endDate' && !eq((to as never)[k], (was as never)[k])) patch[k] = (to as never)[k]
  if (scope === 'next' && first !== undefined && occ > first) {
    const before = expand(ev.date, ev.rule, ev.date, addDays(occ, -1)).length, { count: _c, ...r } = ev.rule
    const old = drop({ ...ev, rule: { ...r, until: addDays(occ, -1) }, overrides: keysFrom(ev.overrides, k => k < occ), exdates: list(ev.exdates, k => k < occ), doneOn: list(ev.doneOn, k => k < occ) })
    let rule = ruleChanged ? to.rule : shiftRule(ev.rule, n, to.date)
    if (rule?.count && !ruleChanged) rule = { ...rule, count: Math.max(1, rule.count - before) }
    const start = addDays(occ, n)
    return [old, drop({ ...ev, ...patch, id: uid(), uid: undefined, created: Date.now(), date: start, endDate: addDays(start, spanDays(to)), rule, overrides: keysFrom(ev.overrides, k => k > occ, n), exdates: list(ev.exdates, k => k > occ, n), doneOn: undefined })]
  }
  const start = addDays(ev.date, n)
  const rec = drop({ ...ev, ...patch, date: start, endDate: addDays(start, spanDays(to)), rule: ruleChanged ? to.rule : shiftRule(ev.rule, n, to.date), overrides: keysFrom(ev.overrides, () => true, n), exdates: list(ev.exdates, () => true, n), doneOn: list(ev.doneOn, () => true, n) })
  if (rec.overrides?.[addDays(occ, n)]) { const o = { ...rec.overrides }, k = addDays(occ, n), x = { ...o[k] } as Record<string, unknown>; for (const f in patch) delete x[f]; delete x.date; delete x.endDate; if (Object.keys(x).length) o[k] = x; else delete o[k]; rec.overrides = Object.keys(o).length ? o : undefined; if (!rec.overrides) delete rec.overrides }
  if (!rec.rule) { delete rec.overrides; delete rec.exdates; rec.date = to.date; rec.endDate = to.endDate }
  return [rec]
}
/** Returns the event to save, or null when the whole thing should be deleted. */
export function removeEvent(ev: EventRec, occ: ISODate, scope: Scope): EventRec | null {
  if (!ev.rule || scope === 'all') return null
  if (scope === 'one') { const o = { ...ev.overrides }; delete o[occ]; const r = drop({ ...ev, exdates: [...(ev.exdates || []), occ].sort(), overrides: Object.keys(o).length ? o : undefined }); return next(r.date, r.rule, r.date, r.exdates) || r.overrides ? r : null }
  if (occ <= (expand(ev.date, ev.rule, ev.date, occ, undefined, 1)[0] ?? ev.date)) return null
  const { count: _c, ...r } = ev.rule
  return drop({ ...ev, rule: { ...r, until: addDays(occ, -1) }, overrides: keysFrom(ev.overrides, k => k < occ), exdates: list(ev.exdates, k => k < occ) })
}
/** Finishing a repeating task keeps a finished copy for the history and moves the task to its next date. */
export function completeTask(t: TaskRec, today: ISODate, now = Date.now()): TaskRec[] {
  if (!t.rule) return [{ ...t, done: now }]
  const due = t.due ?? t.plan ?? today, anchor = t.anchor ?? due
  const nx = next(anchor, t.rule, addDays(due > today ? due : due < today ? addDays(today, -1) : today, 1))
  const { rule: _r, anchor: _a, reminders: _m, ...copy } = t
  const past: TaskRec = { ...copy, id: `${t.id}:${due}`, created: now, done: now }
  if (!nx) return [{ ...t, done: now }]
  return [past, drop({ ...t, due: nx, anchor, plan: undefined, planTime: undefined, checklist: t.checklist?.map(c => ({ ...c, done: undefined })) })]
}

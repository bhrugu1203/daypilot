import { useState } from 'react'
import { addDays, addMonths, diff, fmtDate, fmtDur, fmtTime, hm, mins, rel } from '../core/dates'
import { at, conflicts, items, spanDays, type Item } from '../core/items'
import { addMin, drop } from '../core/make'
import { fmt } from '../core/money'
import { priceOn, payOccs, open as isOpen } from '../core/pay'
import { findTime } from '../core/plan'
import type { AdminRec, EventRec, GoalRec, HabitRec, NoteRec, PaymentRec, PayStatus, SomedayRec, TaskRec, TemplateRec } from '../core/types'
import { copyEvent, duplicate, finishAdmin, finishTask, openRec, removeItem, saveEvent, setPay, stamp } from '../app/ops'
import { sheet, shut, type SheetState } from '../app/nav'
import { all, change, data, extEvents, get, now } from '../app/store'
import { Btn, CatPick, Checklist, Color, cx, DateIn, day, DaysPick, Dur, hide, Ic, Links, Money, More, Notes, Pick, Prio, Rems, Repeat, Row, RowBtn, Rows, safeUrl, Seg, Sheet, Switch, TimeIn, Title, Txt, useDraft } from '../ui/kit'
type P = { s: SheetState }
const round30 = () => { const n = now(); return hm(Math.min(1410, Math.ceil((n.min + 1) / 30) * 30)) }
const Actions = ({ children }: { children: React.ReactNode }) => <div className="acts">{children}</div>
const OpenLink = ({ url }: { url?: string }) => { const u = safeUrl(url); return u ? <a className="btn soft sm" href={u} target="_blank" rel="noopener noreferrer"><Ic n="link" s={16} />Open link</a> : null }
const Del = ({ id, occ, s }: { id: string; occ?: string; s: SheetState }) => <Btn kind="ghost sm danger" icon="trash" onClick={async () => { if (await removeItem(id, occ)) shut(s.id) }}>Delete</Btn>
function useTemplate(of: 'event' | 'task', set: (p: any) => void, isNew: boolean) {
  const l = all('template').filter(t => t.of === of); if (!isNew || !l.length) return null
  return <Rows><Row label="Use a template" icon="copy"><select value="" onChange={e => { const t = l.find(x => x.id === e.target.value); if (t) set(t.data) }}><option value="">Choose</option>{l.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Row></Rows>
}
const saveTemplate = (of: 'event' | 'task', v: any) => { const { id: _i, created: _c, updated: _u, type: _t, date: _d, endDate: _e, due: _du, plan: _p, done: _dn, exdates: _x, overrides: _o, doneOn: _do, rule: _r, ...d } = v; change('Template saved', x => x.put({ ...stamp({}), type: 'template', name: v.title, of, data: d } as TemplateRec)) }

export function EventForm({ s }: P) {
  const st = data.settings, t = now().date, ev = s.p.id ? get(s.p.id) as EventRec | undefined : undefined, occ: string = s.p.occ || ev?.date || t
  const d = useDraft<EventRec>(() => {
    if (ev) return at(ev, occ)
    const date = s.p.date || s.p.preset?.date || t, start = s.p.allDay ? undefined : s.p.start || (s.p.preset ? s.p.preset.start : round30())
    return drop({ ...stamp({}), type: 'event', title: '', date, endDate: date, start, end: s.p.end || (start ? addMin(start, 60) : undefined), allDay: !start, tz: st.tz, ...s.p.preset } as EventRec)
  }), v = d.v
  if (s.p.id && (!ev || ev.deleted)) return null
  const len = v.start && v.end ? diff(v.date, v.endDate) * 1440 + mins(v.end) - mins(v.start) : 60, bad = v.endDate < v.date || (!v.allDay && len < 0)
  const clash = !v.allDay && v.start && !bad ? conflicts([{ key: 'me', id: v.id, src: 'event', occ: v.date, title: v.title, date: v.date, endDate: v.endDate, s: mins(v.start), e: mins(v.end!) } as Item, ...items(data, v.date, v.date, t, st.tz, { money: false, ext: extEvents() }).filter(i => i.id !== v.id)], v.date).filter(c => c[0].key === 'me' || c[1].key === 'me').map(c => c[0].key === 'me' ? c[1] : c[0]) : []
  const setStart = (x?: string) => { if (!x) return; const e = mins(x) + Math.max(len, 0); d.set({ start: x, end: hm(e), endDate: addDays(v.date, Math.floor(e / 1440)) }) }
  const setEnd = (x?: string) => { if (!x) return; const same = v.date === v.endDate || diff(v.date, v.endDate) === 1; d.set({ end: x, endDate: same ? mins(x) < mins(v.start!) ? addDays(v.date, 1) : v.date : v.endDate }) }
  const save = async () => {
    const r = drop({ ...v, title: v.title.trim(), start: v.allDay ? undefined : v.start, end: v.allDay ? undefined : v.end, allDay: v.allDay || undefined, tz: v.allDay ? undefined : v.tz || st.tz }) as EventRec
    if (v.allDay) r.allDay = true
    if (ev) { if (await saveEvent(ev, occ, r)) shut(s.id) } else { change(`${r.title} added`, x => { x.put(r); if (s.p.from) x.del(s.p.from) }); shut(s.id) }
  }
  const doneNow = ev?.doneOn?.includes(occ)
  return <Sheet id={s.id} title={ev ? 'Appointment' : 'New appointment'} save={{ run: save, off: !v.title.trim() || bad }} dirty={d.dirty}>
    {ev && <Actions><Btn kind="soft sm" icon="check" onClick={() => { change(doneNow ? 'Marked as not done' : 'Marked as done', x => x.patch<EventRec>(ev.id, { doneOn: doneNow ? ev.doneOn!.filter(o => o !== occ) : [...(ev.doneOn || []), occ] })); shut(s.id) }}>{doneNow ? 'Not done' : 'Done'}</Btn>
      {v.tentative && <Btn kind="soft sm" icon="checkc" onClick={async () => { if (await saveEvent(ev, occ, { ...v, tentative: undefined }, 'Confirmed')) shut(s.id) }}>Confirm</Btn>}
      <Btn kind="soft sm" icon="clock" onClick={() => { shut(s.id); sheet('move', { id: ev.id, occ }) }}>Move</Btn><Btn kind="soft sm" icon="copy" onClick={() => { copyEvent(ev.id, occ); shut(s.id) }}>Copy</Btn><Btn kind="soft sm" icon="calplus" onClick={() => { duplicate(ev.id, occ); shut(s.id) }}>Duplicate</Btn><OpenLink url={v.url} /></Actions>}
    <Title v={v.title} set={title => d.set({ title })} ph="Appointment name" auto={!ev} />
    {useTemplate('event', d.set, !ev)}
    <Rows>
      <Switch label="All day" on={!!v.allDay} set={a => d.set(a ? { allDay: true } : { allDay: false, start: v.start || '09:00', end: v.end || '10:00' })} />
      <DateIn label={v.allDay ? 'First day' : 'Date'} v={v.date} set={x => d.set({ date: x!, endDate: addDays(x!, Math.max(0, spanDays(v))) })} />
      {!v.allDay && <><TimeIn label="Starts" v={v.start} set={setStart} /><TimeIn label="Ends" v={v.end} set={setEnd} sub={bad ? 'The end is before the start' : v.endDate > v.date ? `Ends ${fmtDate(v.endDate)}` : fmtDur(Math.max(len, 0))} /></>}
      {(v.allDay || v.endDate > v.date) && <DateIn label="Last day" v={v.endDate} set={x => d.set({ endDate: x! })} min={v.date} />}
    </Rows>
    {clash.length > 0 && <p className="warn" role="status"><Ic n="layers" s={16} />Overlaps with {clash.map(c => c.title).slice(0, 3).join(', ')}</p>}
    <Rows><CatPick v={v.cat} set={c => d.set({ cat: c })} /><Txt label="Location" v={v.location} set={x => d.set({ location: x })} ph="Address or room" /></Rows>
    <Repeat v={v.rule} set={rule => d.set({ rule })} date={v.date} />
    <Rems v={v.reminders} set={reminders => d.set({ reminders })} days={!!v.allDay} def={v.allDay ? st.remAllDay : st.remEvent} travel={v.travel} />
    <Notes v={v.notes} set={notes => d.set({ notes })} />
    <More open={!!(v.checklist || v.url || v.prep || v.travel || v.tentative || v.links || v.locked)}>
      <Rows><Dur label="Travel time" v={v.travel} set={x => d.set({ travel: x })} /><Dur label="Time to prepare" v={v.prep} set={x => d.set({ prep: x })} /><Prio v={v.priority} set={x => d.set({ priority: x })} /><Txt label="Web link" type="url" v={v.url} set={x => d.set({ url: x })} ph="https://" /><Switch label="Not confirmed yet" sub="Shown with a dashed outline" on={!!v.tentative} set={x => d.set({ tentative: x || undefined })} /><Switch label="Lock" sub="Asks before this can be moved" on={!!v.locked} set={x => d.set({ locked: x || undefined })} /><Color label="Color" v={v.color} set={x => d.set({ color: x })} none /></Rows>
      <Checklist v={v.checklist} set={checklist => d.set({ checklist })} /><Links v={v.links} set={links => d.set({ links })} self={v.id} />
      {v.tz && v.tz !== st.tz && <p className="note">Saved in {v.tz.replace(/_/g, ' ')} time.</p>}
    </More>
    {ev && <Actions><Btn kind="ghost sm" icon="star" onClick={() => saveTemplate('event', v)}>Save as template</Btn><Del id={ev.id} occ={occ} s={s} /></Actions>}
  </Sheet>
}

export function TaskForm({ s }: P) {
  const st = data.settings, r = s.p.id ? get(s.p.id) as TaskRec | undefined : undefined
  const d = useDraft<TaskRec>(() => r ?? drop({ ...stamp({}), type: 'task', title: '', plan: s.p.date, planTime: s.p.start, listId: s.p.listId, someday: s.p.someday, ...s.p.preset } as TaskRec)), v = d.v
  const [when, setWhen] = useState<'none' | 'due' | 'flex'>(v.due ? 'due' : v.plan ? 'flex' : s.p.kind === 'deadline' ? 'due' : 'none')
  if (s.p.id && (!r || r.deleted)) return null
  const save = () => { const x = drop({ ...v, title: v.title.trim(), rule: v.due || v.plan ? v.rule : undefined }); if (x.rule && (!r?.rule || r.due !== x.due)) x.anchor = x.due ?? x.plan; if (x.rule && !x.due) { x.due = x.plan; delete x.plan } if (x.due || x.plan) delete x.someday; change(r ? 'Task saved' : `${x.title} added`, k => { k.put(drop(x)); if (s.p.from) k.del(s.p.from) }); shut(s.id) }
  return <Sheet id={s.id} title={r ? 'Task' : 'New task'} save={{ run: save, off: !v.title.trim() }} dirty={d.dirty}>
    {r && <Actions><Btn kind="soft sm" icon="check" onClick={() => { finishTask(r.id); shut(s.id) }}>{r.done ? 'Reopen' : 'Done'}</Btn><Btn kind="soft sm" icon="clock" onClick={() => { shut(s.id); sheet('find', { taskId: r.id }) }}>Find a time</Btn><Btn kind="soft sm" icon="copy" onClick={() => { duplicate(r.id); shut(s.id) }}>Duplicate</Btn><OpenLink url={v.url} /></Actions>}
    <Title v={v.title} set={title => d.set({ title })} ph="What needs doing?" auto={!r} />
    {useTemplate('task', d.set, !r)}
    <div className="group"><Seg label="When" value={when} onChange={w => { setWhen(w); d.set(w === 'none' ? { due: undefined, dueTime: undefined, plan: undefined, planTime: undefined, rule: undefined } : w === 'due' ? { due: v.due || v.plan || now().date } : { plan: v.plan || v.due || now().date, due: undefined, dueTime: undefined }) }} options={[['none', 'No date'], ['flex', 'Flexible day'], ['due', 'Deadline']]} />
      <p className="note">{when === 'due' ? 'A deadline never moves unless you change it.' : when === 'flex' ? 'A day you would like to do it. DayPilot can suggest a better one.' : 'It stays in your inbox until you plan it.'}</p></div>
    {when !== 'none' && <Rows>
      {when === 'due' && <><DateIn label="Due" v={v.due} set={x => d.set({ due: x })} /><TimeIn label="Due time" v={v.dueTime} set={x => d.set({ dueTime: x })} clear /></>}
      <DateIn label={when === 'due' ? 'Work on it' : 'Day'} v={v.plan} set={x => d.set({ plan: x, planTime: x ? v.planTime : undefined })} clear={when === 'due'} />
      {v.plan && <TimeIn label="Time" v={v.planTime} set={x => d.set({ planTime: x })} clear />}
    </Rows>}
    <Rows><Dur label="How long" v={v.est} set={x => d.set({ est: x })} none="Not sure" /><Prio v={v.priority} set={x => d.set({ priority: x })} /><CatPick v={v.cat} set={x => d.set({ cat: x })} /><Row label="List"><select value={v.listId || ''} onChange={e => d.set({ listId: e.target.value || undefined })}><option value="">Inbox</option>{all('list').map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Row></Rows>
    <Checklist v={v.checklist} set={checklist => d.set({ checklist })} title="Steps" />
    {when !== 'none' && <><Repeat v={v.rule} set={rule => d.set({ rule })} date={v.due || v.plan || now().date} /><Rems v={v.reminders} set={reminders => d.set({ reminders })} days={!(v.due ? v.dueTime : v.planTime)} def={v.due ? st.remTask : v.planTime ? [{ m: 0 }] : []} /></>}
    <Notes v={v.notes} set={notes => d.set({ notes })} />
    <More open={!!(v.url || v.links || v.goalId)}><Rows><Txt label="Web link" type="url" v={v.url} set={x => d.set({ url: x })} ph="https://" /><Row label="Goal"><select value={v.goalId || ''} onChange={e => d.set({ goalId: e.target.value || undefined })}><option value="">None</option>{all('goal').filter(g => !g.done).map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></Row></Rows><Links v={v.links} set={links => d.set({ links })} self={v.id} /></More>
    {r && <Actions><Btn kind="ghost sm" icon="star" onClick={() => saveTemplate('task', v)}>Save as template</Btn><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}

export const STATUS: Record<PayStatus, string> = { upcoming: 'Upcoming', scheduled: 'Scheduled', paid: 'Paid', unpaid: 'Not paid', overdue: 'Overdue', skipped: 'Skipped', cancelled: 'Cancelled', estimated: 'Estimated', pending: 'Needs confirming' }
export function PayForm({ s }: P) {
  const st = data.settings, t = now().date, r = s.p.id ? get(s.p.id) as PaymentRec | undefined : undefined
  const d = useDraft<PaymentRec>(() => { if (r) return r; const kind = s.p.kind === 'subscription' || s.p.kind === 'income' ? s.p.kind : 'bill'; return drop({ ...stamp({}), type: 'payment', kind, name: '', cents: 0, currency: st.currency, date: s.p.date || t, rule: { freq: 'month' }, state: 'active', cat: kind === 'income' ? 'cat:finance' : kind === 'subscription' ? 'cat:subs' : 'cat:bills', auto: kind === 'subscription' || undefined, keep: kind === 'subscription' ? 'keep' : undefined, ...s.p.preset } as PaymentRec) }), v = d.v
  const occ: string | undefined = s.p.occ && r ? s.p.occ : r ? payOccs(data, addDays(t, -60), addDays(t, 370), t, r).find(isOpen)?.date : undefined
  const o = r && occ ? payOccs(data, occ, occ, t, r)[0] : undefined, [amt, setAmt] = useState<number | undefined>(o?.cents)
  if (s.p.id && (!r || r.deleted)) return null
  const inc = v.kind === 'income', sub = v.kind === 'subscription', hist = r ? all('paystatus').filter(p => p.pid === r.id).sort((a, b) => a.date < b.date ? 1 : -1) : []
  const save = () => { let x = drop({ ...v, name: v.name.trim() }); if (r && x.rule && x.date !== r.date) { x.exdates = undefined } if (x.state !== 'active' && (!r || r.state === 'active')) x.stoppedOn = t; if (x.state === 'active') x.stoppedOn = undefined; if (x.trialEnd && !r && x.date < x.trialEnd) x.date = x.trialEnd; x = drop(x); change(r ? 'Saved' : `${x.name} added`, k => k.put(x)); shut(s.id) }
  const status = (z: PayStatus | null) => { setPay(r!.id, occ!, z, z === 'paid' ? amt : undefined); shut(s.id) }
  const method = [...new Set([...st.methods, ...all('payment').map(p => p.method).filter((x): x is string => !!x)])]
  const setCancelRem = (n: number) => { const by = v.cancelBy || v.trialEnd || (r && occ) || v.date, on = addDays(by, -n); change(`Reminder set for ${fmtDate(on, t)}`, x => x.put(drop({ ...stamp({}), type: 'task', title: `Cancel ${v.name}`, due: on < t ? t : on, priority: 2, url: v.url, cat: 'cat:subs', links: r ? [r.id] : undefined, reminders: [{ d: 0, t: '09:00' }, { d: 0, t: '18:00' }] } as TaskRec))) }
  return <Sheet id={s.id} title={inc ? 'Income' : sub ? 'Subscription' : r ? 'Payment' : 'New payment'} save={{ run: save, off: !v.name.trim() || (!v.cents && !v.variable) }} dirty={d.dirty}>
    {o && <div className="payhead"><div><b>{fmt(o.cents, r!.currency, hide())}{o.est && ' estimated'}</b><span>{inc ? 'Expected' : r!.auto ? 'Charges' : 'Due'} {rel(occ!, t)}, {fmtDate(occ!, t)}</span><span className={'st ' + o.status}>{STATUS[o.status]}</span></div>
      {isOpen(o) ? <>{r!.variable && <Rows><Money label="Actual amount" cents={amt} set={setAmt} /></Rows>}<Actions><Btn kind="pri sm" icon="check" onClick={() => status('paid')}>{inc ? 'Received' : 'Mark paid'}</Btn>{!inc && <Btn kind="soft sm" onClick={() => status('scheduled')}>I scheduled it</Btn>}<Btn kind="soft sm" icon="skip" onClick={() => status('skipped')}>Skip this one</Btn></Actions></> : <Actions><Btn kind="soft sm" icon="undo" onClick={() => status(null)}>Undo “{STATUS[o.status]}”</Btn></Actions>}</div>}
    <Title v={v.name} set={name => d.set({ name })} ph={inc ? 'Paycheck, refund…' : sub ? 'Netflix, gym…' : 'Rent, phone bill…'} auto={!r} label="Name" />
    {!r && <div className="group"><Seg label="Kind" value={v.kind} onChange={kind => d.set({ kind, cat: kind === 'income' ? 'cat:finance' : kind === 'subscription' ? 'cat:subs' : 'cat:bills', auto: kind === 'subscription' || undefined, keep: kind === 'subscription' ? 'keep' : undefined })} options={[['bill', 'Bill'], ['subscription', 'Subscription'], ['income', 'Income']]} /></div>}
    <Rows><Money label="Amount" cents={v.cents || undefined} set={c => d.set({ cents: c ?? 0 })} /><DateIn label={r ? 'First date' : inc ? 'Next payday' : sub ? 'Next charge' : 'Next due date'} v={v.date} set={x => d.set({ date: x! })} /></Rows>
    <Repeat v={v.rule} set={rule => d.set({ rule })} date={v.date} money />
    <Rows>{!inc && <Row label="Paid with"><input list="methods" value={v.method || ''} placeholder="Not selected" onChange={e => { const m = e.target.value || undefined; d.set({ method: m, institution: m && /wells/i.test(m) ? 'Wells Fargo' : m && /fidelity/i.test(m) ? 'Fidelity' : v.institution }) }} maxLength={60} /><datalist id="methods">{method.map(m => <option key={m} value={m} />)}</datalist></Row>}
      {!inc && <Switch label="Charged automatically" on={!!v.auto} set={x => d.set({ auto: x || undefined })} />}</Rows>
    <p className="note">Use a nickname like “Visa”. Never enter a full card or account number.</p>
    <Rems v={v.reminders} set={reminders => d.set({ reminders })} days def={inc ? [] : sub ? st.remSub : st.remBill} />
    {sub && <Rows title="Subscription"><DateIn label="Free trial ends" v={v.trialEnd} set={x => d.set({ trialEnd: x })} clear /><DateIn label="Cancel before" v={v.cancelBy} set={x => d.set({ cancelBy: x })} clear /><Pick label="Plan to keep it?" v={v.keep || 'unsure'} set={x => d.set({ keep: x })} options={[['keep', 'Yes, keep it'], ['unsure', 'Not sure'], ['cancel', 'I want to cancel']]} />
      {r && <Row label="Remind me to cancel"><select value="" onChange={e => e.target.value && setCancelRem(+e.target.value)}><option value="">Choose</option>{[1, 2, 3, 5, 7, 14].map(n => <option key={n} value={n}>{n} day{n > 1 ? 's' : ''} before</option>)}</select></Row>}</Rows>}
    {(r || v.state !== 'active') && <Rows><Pick label="Status" v={v.state} set={x => d.set({ state: x })} options={[['active', 'Active'], ['paused', 'Paused'], ['cancelled', 'Cancelled']]} /></Rows>}
    <Notes v={v.notes} set={notes => d.set({ notes })} />
    <More open={!!(v.url || v.payee || v.variable || v.priceDate)}><Rows><Switch label="Amount changes each time" sub="Uses your number as an estimate" on={!!v.variable} set={x => d.set({ variable: x || undefined })} /><CatPick v={v.cat} set={x => d.set({ cat: x })} />{!inc && <Txt label="Paid to" v={v.payee} set={x => d.set({ payee: x })} />}<Pick label="Institution" v={v.institution || ''} set={x => d.set({ institution: x || undefined })} options={[['', 'Not set'], ['Wells Fargo', 'Wells Fargo'], ['Fidelity', 'Fidelity'], ['Cash', 'Cash'], ['Other', 'Other']]} /><Pick label="Currency" v={v.currency} set={x => d.set({ currency: x })} options={['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'INR'].map(c => [c, c])} /><Txt label="Website" type="url" v={v.url} set={x => d.set({ url: x })} ph="https://" /></Rows>
      {!inc && <Rows title="Price change"><DateIn label="New price from" v={v.priceDate} set={x => d.set({ priceDate: x, priceCents: x ? v.priceCents : undefined })} clear />{v.priceDate && <Money label="New price" cents={v.priceCents} set={c => d.set({ priceCents: c })} />}</Rows>}<Links v={v.links} set={links => d.set({ links })} self={v.id} /></More>
    {hist.length > 0 && <Rows title="History">{hist.slice(0, 24).map(h => <Row key={h.id} label={fmtDate(h.date, t)} sub={h.paidOn && h.paidOn !== h.date ? `Marked ${fmtDate(h.paidOn, t)}` : undefined}><span>{STATUS[h.status]} {fmt(h.cents ?? priceOn(r!, h.date), r!.currency, hide())}</span></Row>)}</Rows>}
    {r && <Actions><OpenLink url={v.url} /><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}

const ADMIN: [string, AdminRec['kind'], number[]][] = [['Passport expires', 'expires', [180, 90, 30, 7]], ['Driver’s license expires', 'expires', [60, 30, 7]], ['Visa expires', 'expires', [180, 90, 30, 7]], ['Car registration', 'renewal', [30, 7, 1]], ['Car service', 'other', [14, 3]], ['Insurance renewal', 'renewal', [30, 7]], ['Medical checkup', 'other', [14, 1]], ['Dental checkup', 'other', [14, 1]], ['Medication refill', 'renewal', [7, 2]], ['Taxes due', 'deadline', [60, 30, 7, 1]], ['Birthday', 'birthday', [7, 1, 0]], ['Anniversary', 'birthday', [14, 1, 0]], ['Warranty ends', 'expires', [30, 7]], ['Membership renewal', 'renewal', [30, 7]], ['University deadline', 'deadline', [14, 7, 1]], ['Lease ends', 'expires', [90, 60, 30]], ['Home inspection', 'other', [14, 2]]]
export function AdminForm({ s }: P) {
  const r = s.p.id ? get(s.p.id) as AdminRec | undefined : undefined, t = now().date
  const d = useDraft<AdminRec>(() => r ?? { ...stamp({}), type: 'admin', title: '', date: s.p.date || addDays(t, 30), cat: 'cat:important', ...s.p.preset }), v = d.v
  if (s.p.id && (!r || r.deleted)) return null
  return <Sheet id={s.id} title={r ? 'Important date' : 'New important date'} save={{ run: () => { change(r ? 'Saved' : `${v.title} added`, x => { x.put(drop({ ...v, title: v.title.trim() })); if (s.p.from) x.del(s.p.from) }); shut(s.id) }, off: !v.title.trim() }} dirty={d.dirty}>
    {r && <Actions><Btn kind="soft sm" icon="check" onClick={() => { finishAdmin(r.id); shut(s.id) }}>{r.done ? 'Reopen' : r.rule ? 'Done for now' : 'Done'}</Btn><OpenLink url={v.url} /></Actions>}
    <Title v={v.title} set={title => d.set({ title })} ph="Passport expires, Mom’s birthday…" auto={!r} />
    {!r && !v.title && <div className="ex">{ADMIN.map(([n, k, l]) => <button type="button" key={n} onClick={() => d.set({ title: n, kind: k, reminders: l.map(x => ({ d: x, t: '09:00' })), rule: k === 'birthday' ? { freq: 'year' } : undefined })}>{n}</button>)}</div>}
    <Rows><DateIn label="Date" v={v.date} set={x => d.set({ date: x! })} /><Pick label="Kind" v={v.kind || 'other'} set={k => d.set({ kind: k })} options={[['expires', 'Expires'], ['renewal', 'Renewal'], ['birthday', 'Birthday or anniversary'], ['deadline', 'Deadline'], ['other', 'Other']]} /><CatPick v={v.cat} set={c => d.set({ cat: c })} /><Txt label="Website" type="url" v={v.url} set={x => d.set({ url: x })} ph="https://" /></Rows>
    <Repeat v={v.rule} set={rule => d.set({ rule })} date={v.date} />
    <Rems v={v.reminders} set={reminders => d.set({ reminders })} days def={data.settings.remAdmin} />
    <Checklist v={v.checklist} set={checklist => d.set({ checklist })} title="Get ready" />
    <Notes v={v.notes} set={notes => d.set({ notes })} /><p className="note">Please do not store passport, license or policy numbers here.</p>
    {r && <Actions><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}
export function HabitForm({ s }: P) {
  const r = s.p.id ? get(s.p.id) as HabitRec | undefined : undefined
  const d = useDraft<HabitRec>(() => r ?? drop({ ...stamp({}), type: 'habit', title: '', routine: s.p.routine, ...s.p.preset } as HabitRec)), v = d.v, mode = v.perWeek ? 'n' : v.days?.length ? 'days' : 'day'
  if (s.p.id && (!r || r.deleted)) return null
  const routines = [...new Set(all('habit').map(h => h.routine).filter((x): x is string => !!x))]
  return <Sheet id={s.id} title={r ? 'Habit' : 'New habit'} save={{ run: () => { change(r ? 'Saved' : `${v.title} added`, x => x.put(drop({ ...v, title: v.title.trim() }))); shut(s.id) }, off: !v.title.trim() }} dirty={d.dirty}>
    <Title v={v.title} set={title => d.set({ title })} ph="Walk, read, take vitamins…" auto={!r} />
    <div className="group"><Seg label="How often" value={mode} onChange={m => d.set(m === 'n' ? { perWeek: 3, days: undefined } : m === 'days' ? { days: [1, 3, 5], perWeek: undefined } : { days: undefined, perWeek: undefined })} options={[['day', 'Every day'], ['days', 'Some days'], ['n', 'Times a week']]} />{mode === 'days' && <DaysPick v={v.days!} set={x => d.set({ days: x.length ? x : [1] })} />}</div>
    <Rows>{mode === 'n' && <Pick label="Times a week" v={v.perWeek!} set={n => d.set({ perWeek: n })} options={[1, 2, 3, 4, 5, 6, 7].map(n => [n, String(n)])} />}<TimeIn label="Time" v={v.time} set={x => d.set({ time: x, remind: x ? v.remind : undefined })} clear /><Switch label="Remind me" sub={v.time ? undefined : 'Pick a time first'} disabled={!v.time} on={!!v.remind} set={x => d.set({ remind: x || undefined })} /><Switch label="Count streaks" on={!!v.streaks} set={x => d.set({ streaks: x || undefined })} /><Switch label="Paused" on={!!v.paused} set={x => d.set({ paused: x || undefined })} /><CatPick v={v.cat} set={c => d.set({ cat: c })} /><Row label="Routine"><input list="routines" value={v.routine || ''} placeholder="None" onChange={e => d.set({ routine: e.target.value || undefined })} maxLength={60} /><datalist id="routines">{['Morning', 'Evening', ...routines].map(x => <option key={x} value={x} />)}</datalist></Row></Rows>
    {r && <Actions><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}
export function GoalForm({ s }: P) {
  const r = s.p.id ? get(s.p.id) as GoalRec | undefined : undefined, d = useDraft<GoalRec>(() => r ?? { ...stamp({}), type: 'goal', title: '', span: 'year', ...s.p.preset }), v = d.v
  if (s.p.id && (!r || r.deleted)) return null
  const linked = r ? all('task').filter(x => x.goalId === r.id) : []
  return <Sheet id={s.id} title={r ? 'Goal' : 'New goal'} save={{ run: () => { change(r ? 'Saved' : `${v.title} added`, x => x.put(drop({ ...v, title: v.title.trim() }))); shut(s.id) }, off: !v.title.trim() }} dirty={d.dirty}>
    {r && <Actions><Btn kind="soft sm" icon="check" onClick={() => { change(r.done ? 'Reopened' : 'Goal reached', x => x.patch<GoalRec>(r.id, { done: r.done ? undefined : Date.now() })); shut(s.id) }}>{r.done ? 'Reopen' : 'Reached'}</Btn><Btn kind="soft sm" icon="plus" onClick={() => sheet('task', { preset: { goalId: r.id, title: '' } })}>Add a task</Btn></Actions>}
    <Title v={v.title} set={title => d.set({ title })} ph="What do you want to reach?" auto={!r} />
    <Rows><Pick label="Kind" v={v.span} set={x => d.set({ span: x })} options={[['short', 'Short term'], ['month', 'This month'], ['year', 'This year'], ['long', 'Long term'], ['savings', 'Savings goal'], ['project', 'Project']]} /><DateIn label="Target date" v={v.target} set={x => d.set({ target: x })} clear />{v.span === 'savings' && <><Money label="Save up to" cents={v.saveCents} set={c => d.set({ saveCents: c })} /><Money label="Saved so far" cents={v.savedCents} set={c => d.set({ savedCents: c })} /></>}</Rows>
    <Checklist v={v.milestones} set={milestones => d.set({ milestones })} title="Milestones" ph="Add a milestone" /><Notes v={v.notes} set={notes => d.set({ notes })} />
    {linked.length > 0 && <Rows title="Tasks for this goal">{linked.map(x => <RowBtn key={x.id} label={x.title} value={x.done ? 'Done' : x.due ? fmtDate(x.due) : ''} onClick={() => openRec(x.id)} />)}</Rows>}
    {r && <Actions><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}
export function NoteForm({ s }: P) {
  const r = s.p.id ? get(s.p.id) as NoteRec | undefined : undefined, d = useDraft<NoteRec>(() => r ?? { ...stamp({}), type: 'note', title: '', list: s.p.list || 'note', ...s.p.preset }), v = d.v, isList = v.list !== 'note'
  if (s.p.id && (!r || r.deleted)) return null
  const turn = (k: 'task' | 'event') => { shut(s.id); sheet(k, { preset: drop({ title: v.title || v.body?.split('\n')[0] || '', notes: v.body, ...(k === 'event' ? { date: now().date, endDate: now().date, allDay: true } : {}) }), from: r?.id }) }
  return <Sheet id={s.id} title={isList ? 'List' : 'Note'} save={{ run: () => { change(r ? 'Saved' : 'Added', x => x.put(drop({ ...v, title: v.title.trim() || v.body?.split('\n')[0].slice(0, 60) || 'Untitled' }))); shut(s.id) }, off: !v.title.trim() && !v.body?.trim() && !v.items?.length }} dirty={d.dirty}>
    <Title v={v.title} set={title => d.set({ title })} ph={isList ? 'List name' : 'Title'} auto={!r} />
    <Rows><Pick label="Kind" v={v.list || 'note'} set={x => d.set({ list: x })} options={[['note', 'Note'], ['shopping', 'Shopping list'], ['packing', 'Packing list'], ['bucket', 'Bucket list'], ['list', 'Other list']]} /><Switch label="Keep at the top" on={!!v.pinned} set={x => d.set({ pinned: x || undefined })} /></Rows>
    {isList && <><Checklist v={v.items} set={items => d.set({ items })} title="Items" ph="Add an item" />{v.items?.some(i => i.done) && <Btn kind="ghost sm" onClick={() => d.set({ items: v.items!.filter(i => !i.done) })}>Clear checked items</Btn>}{v.items?.some(i => i.done) && <Btn kind="ghost sm" onClick={() => d.set({ items: v.items!.map(i => ({ ...i, done: undefined })) })}>Uncheck all</Btn>}</>}
    <Notes v={v.body} set={body => d.set({ body })} ph={isList ? 'Notes' : 'Write anything'} />
    <Links v={v.links} set={links => d.set({ links })} self={v.id} />
    {r && <Actions><Btn kind="soft sm" icon="tasks" onClick={() => turn('task')}>Make it a task</Btn><Btn kind="soft sm" icon="calendar" onClick={() => turn('event')}>Make it an appointment</Btn><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}
export const SOME = ['Places', 'Things to buy', 'People', 'Activities', 'Projects', 'Appointments', 'Ideas']
export function SomedayForm({ s }: P) {
  const r = s.p.id ? get(s.p.id) as SomedayRec | undefined : undefined, d = useDraft<SomedayRec>(() => r ?? { ...stamp({}), type: 'someday', title: '', group: s.p.group || 'Ideas', ...s.p.preset }), v = d.v
  if (s.p.id && (!r || r.deleted)) return null
  const turn = (k: 'task' | 'event') => { shut(s.id); sheet(k, { preset: drop({ title: v.title, notes: v.notes, ...(k === 'event' ? { date: now().date, endDate: now().date, allDay: true } : {}) }), from: r!.id }) }
  return <Sheet id={s.id} title="Someday" save={{ run: () => { change(r ? 'Saved' : 'Added to Someday', x => x.put(drop({ ...v, title: v.title.trim() }))); shut(s.id) }, off: !v.title.trim() }} dirty={d.dirty}>
    <Title v={v.title} set={title => d.set({ title })} ph="Something for later" auto={!r} /><Rows><Pick label="Group" v={v.group || 'Ideas'} set={x => d.set({ group: x })} options={SOME.map(x => [x, x])} /></Rows><Notes v={v.notes} set={notes => d.set({ notes })} />
    {r && <Actions><Btn kind="soft sm" icon="calendar" onClick={() => turn('event')}>Put it on the calendar</Btn><Btn kind="soft sm" icon="tasks" onClick={() => turn('task')}>Make it a task</Btn><Del id={r.id} s={s} /></Actions>}
  </Sheet>
}
/** Move anything to another day in one or two taps. */
export function MoveSheet({ s }: P) {
  const r = get(s.p.id), t = now().date, st = data.settings, ev = r?.type === 'event' ? at(r, s.p.occ || r.date) : undefined, [d, setD] = useState<string>(ev?.date && ev.date > t ? ev.date : t), [tm, setTm] = useState<string | undefined>(ev ? ev.start : r?.type === 'task' ? r.planTime || r.dueTime : undefined)
  if (!r) return null
  const len = ev?.start && ev.end ? diff(ev.date, ev.endDate) * 1440 + mins(ev.end) - mins(ev.start) : r.type === 'task' ? r.est || 30 : 60
  const free = findTime(items(data, t, addDays(t, 7), t, st.tz, { money: false, ext: extEvents() }).filter(i => i.id !== r.id), st, t, now().min, len, addDays(t, 7), 5)
  const move = async (date: string, time?: string) => {
    if (r.type === 'task') change(`Moved to ${day(date, t)}`, x => x.patch<TaskRec>(r.id, r.due && !(r.due >= t && date <= r.due) ? { due: date, dueTime: time, plan: undefined, planTime: undefined } : { plan: date, planTime: time }))
    else if (ev) { const e = time ? mins(time) + len : 0; if (!await saveEvent(r as EventRec, s.p.occ || (r as EventRec).date, { ...ev, date, start: time, end: time ? hm(e) : undefined, allDay: !time, endDate: time ? addDays(date, Math.floor(e / 1440)) : addDays(date, spanDays(ev)), tz: time ? st.tz : undefined }, `Moved to ${day(date, t)}`)) return }
    else if (r.type === 'admin') change('Date moved', x => x.patch<AdminRec>(r.id, { date }))
    shut(s.id)
  }
  return <Sheet id={s.id} title={`Move ${ev?.title || ('title' in r ? r.title : '')}`} save={{ label: 'Move', run: () => move(d, tm) }}>
    <div className="chips">{[['Today', t], ['Tomorrow', addDays(t, 1)], ['In 2 days', addDays(t, 2)], ['Next week', addDays(ev?.date && ev.date > t ? ev.date : t, 7)], ['Next month', addMonths(t, 1)]].map(([l, x]) => <Btn key={l} kind={cx('soft sm', d === x && 'on')} onClick={() => setD(x)}>{l}</Btn>)}</div>
    <Rows><DateIn label="Day" v={d} set={x => setD(x!)} />{r.type !== 'admin' && <TimeIn label="Time" v={tm} set={setTm} clear />}</Rows>
    {r.type !== 'admin' && free.length > 0 && <Rows title={`Open times for ${fmtDur(len)}`}>{free.map(f => <RowBtn key={f.date + f.s} label={day(f.date, t)} value={`${fmtTime(hm(f.s), st.h24)} – ${fmtTime(hm(f.e), st.h24)}`} onClick={() => move(f.date, hm(f.s))} />)}</Rows>}
  </Sheet>
}
export function AskSheet({ s }: P) {
  const end = (v: unknown) => { shut(s.id); s.p.done(v) }
  return <Sheet id={s.id} title={s.p.title} onClose={() => s.p.done(undefined)}><p className="ask">{s.p.text}</p><div className="stack">{s.p.options.map((o: any, i: number) => <Btn key={o.label} full kind={o.danger ? 'bad' : i === 0 ? 'pri' : 'soft'} onClick={() => end(o.value)}>{o.label}</Btn>)}</div></Sheet>
}
export function ExtSheet({ s }: P) {
  const i: Item = s.p.item, st = data.settings, c = get(i.calId || '') as { name?: string } | undefined
  return <Sheet id={s.id} title={i.title}><Rows><Row label="When"><span>{day(i.date, now().date)}{i.s === undefined ? ', all day' : `, ${fmtTime(hm(i.s), st.h24)} – ${fmtTime(hm(i.e!), st.h24)}`}</span></Row>{i.ev?.location && <Row label="Where"><span>{i.ev.location}</span></Row>}<Row label="From"><span>{c?.name || 'Another calendar'}</span></Row></Rows><p className="note">This event comes from another calendar. Change it there, and DayPilot will update within about an hour.</p>
    <Btn icon="copy" kind="soft" onClick={() => { const { calId: _c, ...e } = i.ev as EventRec & { calId?: string }; change('Copied into DayPilot', x => x.put(drop({ ...e, ...stamp({}), type: 'event', date: i.date, endDate: i.endDate, rule: undefined, exdates: undefined, overrides: undefined } as EventRec))); shut(s.id) }}>Copy into DayPilot</Btn></Sheet>
}

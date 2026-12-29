import { useMemo, useState } from 'react'
import { addDays, addMonths, fmtDate, fmtDur, fmtMin, isDate, plural } from '../core/dates'
import { insights, type Insight } from '../core/insights'
import { items } from '../core/items'
import { fmt } from '../core/money'
import { open as isOpen, payOccs } from '../core/pay'
import { findTime, freeMin, plan as makePlan, type Proposal } from '../core/plan'
import { briefing, type BriefKind } from '../core/remind'
import type { AnyRec, CatRec, TaskRec } from '../core/types'
import { applyPlan, dismissInsight, openItem, openRec, runAct, titleOf } from '../app/ops'
import { go, sheet, shut, type SheetState } from '../app/nav'
import { all, cat, catColor, change, data, extEvents, get, now, setPrefs } from '../app/store'
import { Btn, Card, cvar, cx, DateIn, day, Dur, Empty, hide, Ic, Row, RowBtn, Rows, Sheet, Switch, Tick, Txt } from '../ui/kit'
import { STATUS } from './forms'
type P = { s: SheetState }
const between = (p: { s: number; e: number }) => `${fmtMin(p.s, data.settings.h24)} – ${fmtMin(p.e, data.settings.h24)}`
export const listFor = (a: string, b: string, money = false) => items(data, a, b, now().date, data.settings.tz, { money, ext: extEvents() })

export function PlanSheet({ s }: P) {
  const t = now(), st = data.settings, days: number = s.p.days, end = addDays(t.date, days - 1)
  const pool = all('task').filter(x => !x.done && !x.someday && !(x.planTime && x.plan && x.plan >= t.date) && !(x.rule && x.due && x.due > end) && (days > 1 || !x.plan || x.plan <= t.date || (x.due && x.due <= addDays(t.date, 3))))
  const [on, setOn] = useState(() => new Set(pool.map(x => x.id))), [skip, setSkip] = useState(new Set<string>())
  const list = useMemo(() => listFor(t.date, end), [t.date, end]), p = useMemo(() => makePlan(pool.filter(x => on.has(x.id)), list, st, t.date, t.min, days), [on, list, t.date])
  const key = (x: Proposal) => x.taskId + x.date + x.s, keep = p.items.filter(x => !skip.has(key(x))), dates = [...new Set(p.items.map(x => x.date))]
  return <Sheet id={s.id} title={days > 1 ? 'Plan my week' : 'Plan my day'} save={{ label: 'Use plan', off: !keep.length, run: () => { applyPlan(keep); shut(s.id) } }}>
    {!pool.length ? <Empty icon="checkc" title="Nothing waiting to be planned" text="Add a few tasks, and DayPilot will suggest when to do them." act={<Btn kind="soft" icon="plus" onClick={() => { shut(s.id); sheet('task') }}>Add a task</Btn>} /> : <>
      <p className="note top">{fmtDur(Math.max(0, freeMin(list.filter(i => i.src !== 'task'), t.date, st, t.min)))} free today. These are suggestions. Your appointments stay where they are.</p>
      {dates.map(d => <Rows key={d} title={day(d, t.date)}>{p.items.filter(x => x.date === d).map(x => { const k = key(x), tk = get(x.taskId) as TaskRec; return <div className={cx('row', skip.has(k) && 'off')} key={k}><Tick on={!skip.has(k)} label={`Include ${x.title}`} set={() => { const n = new Set(skip); n.has(k) ? n.delete(k) : n.add(k); setSkip(n) }} /><span className="row-l">{x.title}{x.part ? ` (part ${x.part})` : ''}{tk?.due && <small>Due {day(tk.due, t.date)}</small>}</span><span className="time">{between(x)}</span></div> })}</Rows>)}
      {p.left.length > 0 && <div className="warnbox"><b>Not enough room for {plural(p.left.length, 'task')}</b>{p.left.slice(0, 5).map(l => <p key={l.task.id}>{l.task.title}: {fmtDur(l.missing)} still needed{l.late ? ', and the deadline is close' : ''}</p>)}{days === 1 && <Btn kind="soft sm" onClick={() => { shut(s.id); sheet('plan', { days: 7 }) }}>Try the whole week</Btn>}</div>}
      <details className="more"><summary>Choose tasks<Ic n="down" s={17} /></summary><Rows>{pool.map(x => <div className="row" key={x.id}><Tick on={on.has(x.id)} label={x.title} set={() => { const n = new Set(on); n.has(x.id) ? n.delete(x.id) : n.add(x.id); setOn(n) }} /><button type="button" className="txt grow" onClick={() => openRec(x.id)}>{x.title}</button><span className="mut">{x.est ? fmtDur(x.est) : '30 min?'}</span></div>)}</Rows></details></>}
  </Sheet>
}
export function FindSheet({ s }: P) {
  const t = now(), task = s.p.taskId ? get(s.p.taskId) as TaskRec : undefined, st = data.settings
  const [dur, setDur] = useState<number>(s.p.dur || task?.est || 60), [by, setBy] = useState<string>(isDate(s.p.by) ? s.p.by : task?.due && task.due >= t.date ? task.due : addDays(t.date, 7)), [title, setTitle] = useState<string>(s.p.title || '')
  const l = findTime(listFor(t.date, by), st, t.date, t.min, dur, by, 12)
  return <Sheet id={s.id} title={task ? `Find time for ${task.title}` : 'Find free time'}>
    <Rows>{!task && <Txt label="What for?" v={title} set={v => setTitle(v || '')} ph="Optional" />}<Dur label="How long" v={dur} set={v => setDur(v || 30)} /><DateIn label="Between now and" v={by} set={v => setBy(v!)} min={t.date} /></Rows>
    {l.length ? <Rows title="Open times">{l.map(x => <RowBtn key={x.date + x.s} label={day(x.date, t.date)} value={between(x)} onClick={() => { shut(s.id); const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; if (task) applyPlan([{ taskId: task.id, title: task.title, date: x.date, s: x.s, e: x.e }]); else sheet('event', { date: x.date, start: hm(x.s), end: hm(x.e), preset: { title, date: x.date, endDate: x.date, start: hm(x.s), end: hm(x.e) } }) }} />)}</Rows> : <Empty icon="clock" title={`No open ${fmtDur(dur)} slot before ${fmtDate(by)}`} text="Try a shorter time or a later date." />}
  </Sheet>
}
export function InsightRow({ i, small }: { i: Insight; small?: boolean }) {
  const main = i.acts[0]
  return <div className={cx('ins', i.tone)}><span className="ins-i"><Ic n={i.icon} s={17} /></span><div className="ins-t"><b>{i.text}</b>{i.sub && <span>{i.sub}</span>}
    <div className="ins-a">{i.acts.map(a => <button type="button" key={a.label} className={cx('txt', a === main && 'strong')} onClick={() => runAct(a)}>{a.label}</button>)}{!small && <><button type="button" className="txt mut" onClick={() => dismissInsight(i.key, Date.now() + 864e5, 'Hidden until tomorrow')}>Later</button><button type="button" className="txt mut" onClick={() => dismissInsight(i.key, Date.now() + 864e5 * 400)}>Dismiss</button></>}</div></div></div>
}
export function ForgotSheet({ s }: P) {
  const t = now(), l = insights(data, t.date, t.min, data.settings.tz, extEvents(), true), noDate = all('task').filter(x => !x.done && !x.someday && !x.due && !x.plan)
  const lists = all('event').flatMap(e => e.date >= t.date && e.date <= addDays(t.date, 14) && e.checklist?.some(c => !c.done) ? [e] : [])
  const quiet = !l.length && !noDate.length && !lists.length
  return <Sheet id={s.id} title="What am I forgetting?">{quiet ? <Empty icon="checkc" title="Nothing is slipping" text="No overdue items, open payments or tasks without a date." /> : <>
    {([['Needs attention', l.filter(i => i.tone === 'urgent')], ['Coming up', l.filter(i => i.tone === 'warn')], ['Good to know', l.filter(i => i.tone === 'info')]] as const).map(([n, g]) => g.length > 0 && <Card key={n} title={n}>{g.map(i => <InsightRow key={i.key} i={i} small />)}</Card>)}
    {lists.length > 0 && <Rows title="Unfinished preparation">{lists.map(e => <RowBtn key={e.id} label={e.title} sub={`${plural(e.checklist!.filter(c => !c.done).length, 'step')} left`} value={fmtDate(e.date)} onClick={() => openRec(e.id, e.date)} />)}</Rows>}
    {noDate.length > 0 && <Rows title="Tasks with no date">{noDate.slice(0, 30).map(x => <RowBtn key={x.id} label={x.title} value="Plan" onClick={() => sheet('find', { taskId: x.id })} />)}</Rows>}</>}</Sheet>
}
export function TomorrowSheet({ s }: P) {
  const t = now(), d = addDays(t.date, 1), b = briefing(data, 'evening', t.date), left = all('task').filter(x => !x.done && !x.due && x.plan && x.plan <= t.date), l = listFor(d, d), first = l.find(i => i.src === 'event' && i.s !== undefined)
  return <Sheet id={s.id} title="Prepare for tomorrow">
    {first && <Card title="First thing"><button type="button" className="big" onClick={() => openItem(first)}><b>{fmtMin(first.s!, data.settings.h24)}</b><span>{first.title}{first.ev?.travel ? `, leave by ${fmtMin(first.s! - first.ev.travel, data.settings.h24)}` : ''}</span></button></Card>}
    {b.sections.map(x => <Rows key={x.title} title={x.title}>{x.lines.map((y, i) => <div className="row" key={i}><span className="row-l">{y}</span></div>)}</Rows>)}
    {left.length > 0 && <Rows title="Not finished today">{left.map(x => <div className="row" key={x.id}><span className="row-l">{x.title}</span><Btn kind="soft sm" onClick={() => change('Moved to tomorrow', k => k.patch<TaskRec>(x.id, { plan: d, planTime: undefined }))}>Tomorrow</Btn></div>)}</Rows>}
    <Btn full kind="pri" icon="plus" onClick={() => sheet('quick', { date: d })}>Add something for tomorrow</Btn></Sheet>
}
export function BriefSheet({ s }: P) {
  const b = briefing(data, s.p.kind as BriefKind, isDate(s.p.on) ? s.p.on : now().date)
  return <Sheet id={s.id} title={b.title}><p className="ask">{b.intro}</p>{b.sections.map(x => <Rows key={x.title} title={x.title}>{x.lines.map((y, i) => <div className="row" key={i}><span className="row-l">{y}</span></div>)}</Rows>)}{!b.sections.length && <Empty icon="sun" title="A clear day" />}
    <div className="acts">{s.p.kind === 'morning' && <Btn kind="soft" icon="spark" onClick={() => sheet('plan', { days: 1 })}>Plan my day</Btn>}{s.p.kind === 'weekly' && <Btn kind="soft" icon="spark" onClick={() => sheet('plan', { days: 7 })}>Plan my week</Btn>}{s.p.kind === 'evening' && <Btn kind="soft" icon="moon" onClick={() => sheet('tomorrow')}>Prepare for tomorrow</Btn>}</div></Sheet>
}

const TYPES: [string, string][] = [['event', 'Appointments'], ['task', 'Tasks'], ['payment', 'Payments'], ['admin', 'Important dates'], ['note', 'Notes'], ['habit', 'Habits'], ['goal', 'Goals'], ['someday', 'Someday'], ['txn', 'Transactions'], ['category', 'Categories']]
const ICON: Record<string, string> = { event: 'calendar', task: 'tasks', payment: 'wallet', admin: 'star', note: 'note', habit: 'repeat', goal: 'target', someday: 'idea', txn: 'receipt', category: 'tag' }
const textOf = (r: AnyRec) => { const o = r as unknown as Record<string, unknown>; return ['title', 'name', 'notes', 'body', 'location', 'payee', 'desc', 'method', 'institution', 'url', 'group'].map(k => o[k] || '').concat(((o.checklist || o.items || o.milestones || []) as { text: string }[]).map(c => c.text)).join(' ').toLowerCase() }
export function SearchSheet({ s }: P) {
  const [q, setQ] = useState(''), [ty, setTy] = useState(''), [c, setC] = useState(''), [from, setFrom] = useState<string>(), [to, setTo] = useState<string>(), [pr, setPr] = useState(0), [state, setState] = useState(''), t = now().date
  const w = q.toLowerCase().trim().split(/\s+/).filter(Boolean), on = w.length || ty || c || from || to || pr || state
  const res = useMemo(() => !on ? [] : TYPES.filter(x => !ty || x[0] === ty).flatMap(([k]) => {
    let l: { r: AnyRec; date?: string; note?: string }[] = (all(k as 'event') as AnyRec[]).filter(r => (!w.length || (x => w.every(y => x.includes(y)))(textOf(r) + ' ' + (cat((r as { cat?: string }).cat)?.name || '').toLowerCase())) && (!c || (r as { cat?: string }).cat === c) && (!pr || ((r as { priority?: number }).priority || 0) >= pr)).map(r => ({ r, date: 'date' in r ? r.date : r.type === 'task' ? r.due ?? r.plan : undefined }))
    if (k === 'payment' && (state || from || to)) { const occ = payOccs(data, from || addMonths(t, -12), to || addMonths(t, 12), t).filter(o => !state || (state === 'done' ? !isOpen(o) : state === 'open' ? isOpen(o) : o.status === state)); const ids = new Set(l.map(x => x.r.id)); return occ.filter(o => ids.has(o.pay.id)).slice(0, 60).map(o => ({ r: o.pay as AnyRec, date: o.date, note: STATUS[o.status] })) }
    if (state === 'done') l = l.filter(x => !!(x.r as { done?: number }).done); else if (state === 'open') l = l.filter(x => 'done' in x.r ? !x.r.done : ['task', 'goal', 'admin'].includes(x.r.type)); else if (state) l = []
    if (from || to) l = l.filter(x => x.r.type === 'event' && x.r.rule ? listFor(from || t, to || addMonths(from || t, 1)).some(i => i.id === x.r.id) : x.date && (!from || x.date >= from) && (!to || x.date <= to))
    return l.sort((a, b) => (b.date || '') < (a.date || '') ? -1 : 1).slice(0, 60)
  }), [q, ty, c, from, to, pr, state])
  const openIt = (r: AnyRec, d?: string) => { if (r.type === 'category') { setC(r.id); setQ(''); return } if (r.type === 'txn') { shut(s.id); return go('money', { tab: 'bank' }) } openRec(r.id, r.type === 'event' && r.rule ? undefined : d) }
  return <Sheet id={s.id} title="Search" wide>
    <div className="search"><Ic n="search" s={18} /><input autoFocus data-af type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Appointments, tasks, bills, notes" aria-label="Search" /></div>
    <details className="more"><summary>Filters{(ty || c || from || to || pr || state) ? ' on' : ''}<Ic n="down" s={17} /></summary><Rows>
      <Row label="Type"><select value={ty} onChange={e => setTy(e.target.value)}><option value="">Everything</option>{TYPES.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></Row>
      <Row label="Category"><select value={c} onChange={e => setC(e.target.value)}><option value="">Any</option>{all('category').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Row>
      <DateIn label="From" v={from} set={setFrom} clear /><DateIn label="To" v={to} set={setTo} clear />
      <Row label="Priority"><select value={pr} onChange={e => setPr(+e.target.value)}><option value={0}>Any</option><option value={1}>Medium or higher</option><option value={2}>High or higher</option><option value={3}>Urgent</option></select></Row>
      <Row label="Status"><select value={state} onChange={e => setState(e.target.value)}><option value="">Any</option><option value="open">Not done</option><option value="done">Done or paid</option><option value="overdue">Payment overdue</option><option value="pending">Payment to confirm</option><option value="skipped">Payment skipped</option></select></Row></Rows></details>
    {!on ? <p className="note top">Search names, notes, places, lists and categories.</p> : res.length ? <Rows title={plural(res.length, 'result')}>{res.slice(0, 150).map(({ r, date, note }, i) => <button type="button" className="row" key={r.id + (date || '') + i} onClick={() => openIt(r, date)}><span className="ci" style={cvar(r.type === 'category' ? (r as CatRec).color : catColor((r as { cat?: string }).cat))}><Ic n={ICON[r.type] || 'tag'} s={16} /></span><span className={cx('row-l', (r as { done?: number }).done && 'struck')}>{r.type === 'txn' ? r.desc : titleOf(r)}<small>{[TYPES.find(x => x[0] === r.type)?.[1].replace(/ies$/, 'y').replace(/s$/, ''), note].filter(Boolean).join(', ')}</small></span><span className="row-v">{r.type === 'txn' || r.type === 'payment' ? fmt(r.cents, 'currency' in r ? r.currency : 'USD', hide()) + (date ? ', ' : '') : ''}{date && fmtDate(date, t)}</span></button>)}</Rows> : <Empty icon="search" title="No matches" text="Try fewer words or clear the filters." />}
  </Sheet>
}
/** What the calendar shows. */
export function FilterSheet({ s }: P) {
  const st = data.settings, cs = all('category'), cals = all('calendar')
  return <Sheet id={s.id} title="Show on calendar">
    <Rows><Switch icon="tasks" label="Tasks" on={st.showTasks} set={x => setPrefs({ showTasks: x })} /><Switch icon="wallet" label="Money" sub="Bills, subscriptions and paydays" on={st.showMoney} set={x => setPrefs({ showMoney: x })} /><Switch icon="flag" label="US federal holidays" on={st.showHolidays} set={x => setPrefs({ showHolidays: x })} />{st.showHolidays && <Switch icon="gift" label="Other observances" sub="Valentine’s Day, Mother’s Day and more" on={st.showObservances} set={x => setPrefs({ showObservances: x })} />}</Rows>
    {cals.length > 0 && <Rows title="Other calendars">{cals.map(c => <Switch key={c.id} label={<><i className="dot" style={cvar(c.color)} /> {c.name}</>} on={!c.hidden} set={x => change('', k => k.patch(c.id, { hidden: x ? undefined : true }))} />)}</Rows>}
    <Rows title="Categories"><div className="row"><Btn kind="soft sm" onClick={() => change('', k => cs.forEach(c => c.hidden && k.patch<CatRec>(c.id, { hidden: undefined })))}>Show all</Btn><Btn kind="soft sm" onClick={() => change('', k => cs.forEach(c => k.patch<CatRec>(c.id, { hidden: true })))}>Hide all</Btn></div>{cs.map(c => <Switch key={c.id} label={<><i className="dot" style={cvar(c.color)} /> {c.name}</>} on={!c.hidden} set={x => change('', k => k.patch<CatRec>(c.id, { hidden: x ? undefined : true }))} />)}</Rows>
  </Sheet>
}

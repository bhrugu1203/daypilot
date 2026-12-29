import { useMemo, useRef, useState } from 'react'
import { addDays, DAYS, dow, fmtDate, fmtDur, fmtTime } from '../core/dates'
import { make } from '../core/make'
import { parse, type Kind, type Parsed } from '../core/parse'
import { remLabel } from '../core/remind'
import { describe } from '../core/recur'
import { sheet, shut, type SheetState } from '../app/nav'
import { change, data, now } from '../app/store'
import { Btn, CatPick, DateIn, Money, Pick, Rows, Row, Sheet, TimeIn, Txt } from '../ui/kit'
const KINDS: [Kind, string][] = [['event', 'Appointment'], ['task', 'Task'], ['deadline', 'Task with a deadline'], ['reminder', 'Reminder'], ['bill', 'Bill'], ['subscription', 'Subscription'], ['income', 'Income'], ['habit', 'Habit'], ['important', 'Important date'], ['someday', 'Someday idea'], ['note', 'Note']]
const EX = ['Dentist Tuesday 3pm for 1 hour', 'Rent $1,200 every month on the 1st', 'Finish paper by Friday, 2 hours', 'Gym every Mon Wed Fri at 6pm', 'Netflix $15.49 monthly on the 12th', 'Paid $1,800 every other Friday']
export const formFor = (k: Kind) => ({ event: 'event', bill: 'pay', subscription: 'pay', income: 'pay', habit: 'habit', important: 'admin', note: 'note', someday: 'someday' } as Record<string, string>)[k] || 'task'
export function Quick({ s }: { s: SheetState }) {
  const [t, setT] = useState<string>(s.p.text || ''), [fix, setFix] = useState<Partial<Parsed>>({}), [edit, setEdit] = useState(false), ref = useRef<HTMLInputElement>(null), st = data.settings
  const p = useMemo<Parsed | null>(() => { if (t.trim().length < 2) return null; try { const r = { ...parse(t, now()), ...fix }; if (s.p.date && !r.date && !r.by && r.kind === 'event') r.date = s.p.date; return r } catch { return { kind: 'note', title: t, text: t, sure: false } } }, [t, fix])
  const rec = p && p.kind !== 'find' ? make({ ...p, title: p.title || t }, st) : null
  const need = p && !rec && p.kind !== 'find' ? p.kind === 'event' || p.kind === 'important' ? 'Which day?' : p.cents === undefined ? 'How much is it?' : 'What is the next date?' : ''
  const up = (x: Partial<Parsed>) => setFix({ ...fix, ...x })
  const full = () => { shut(s.id); const base = p ? make({ ...p, title: p.title || t, date: p.date ?? now().date, cents: p.cents ?? 0 }, st) : null; sheet(formFor(p?.kind || 'task'), { preset: base ?? { title: t }, kind: p?.kind }) }
  const finish = () => {
    if (!p) return
    if (p.kind === 'find') { shut(s.id); return sheet('find', { dur: p.dur, title: p.title, by: p.by ?? p.date }) }
    if (!rec) return full()
    const r = rec, name = 'title' in r ? r.title : (r as { name: string }).name
    change(`Added ${name}`, x => x.put(r), { act: { label: 'Open', run: () => sheet(formFor(p.kind), { id: r.id, occ: 'date' in r ? r.date : undefined }) } }); shut(s.id)
  }
  return <Sheet id={s.id} title="Quick Add" save={{ label: p?.kind === 'find' ? 'Find' : need ? 'Next' : 'Add', run: finish, off: !p }} dirty={false}>
    <input ref={ref} className="quick-in" autoFocus data-af value={t} onChange={e => { setT(e.target.value); if (!e.target.value) setFix({}) }} placeholder="Type it like you would say it" aria-label="What do you want to add?" autoComplete="off" autoCapitalize="sentences" enterKeyHint="done" maxLength={500} />
    {!p && <><div className="chips">{([['event', 'Appointment', 'calendar'], ['task', 'Task', 'tasks'], ['bill', 'Bill', 'receipt'], ['subscription', 'Subscription', 'repeat'], ['income', 'Payday', 'wallet'], ['note', 'Note', 'note']] as const).map(([k, l, i]) => <Btn key={k} icon={i} kind="soft sm" onClick={() => { shut(s.id); sheet(formFor(k), { kind: k, date: s.p.date }) }}>{l}</Btn>)}</div>
      <div className="group"><h3>Try one of these</h3><div className="ex">{EX.map(e => <button type="button" key={e} onClick={() => { setT(e); ref.current?.focus() }}>{e}</button>)}</div></div></>}
    {p && p.kind !== 'find' && <div className="preview" aria-live="polite">
      <Rows>
        <Pick label="Type" v={p.kind} set={k => up({ kind: k })} options={KINDS} />
        {edit ? <Txt label="Name" v={p.title} set={v => up({ title: v || '' })} /> : <Row label="Name"><b>{p.title || t}</b></Row>}
        {(p.cents !== undefined || ['bill', 'subscription', 'income'].includes(p.kind)) && <Money key={'m' + p.kind + (fix.cents === undefined ? p.cents : '')} label="Amount" cents={p.cents} set={c => up({ cents: c })} />}
        {!['someday', 'note', 'habit'].includes(p.kind) && <DateIn label={p.kind === 'task' && !p.by ? 'Do it on' : ['task', 'deadline'].includes(p.kind) ? 'Due' : 'Date'} v={p.by && p.kind !== 'event' ? p.by : p.date} set={d => up(p.by && p.kind !== 'event' ? { by: d } : { date: d })} />}
        {p.alt && p.date && <div className="row"><span className="row-l">Did you mean {DAYS[dow(p.alt)]}, {fmtDate(p.alt, now().date).split(', ').slice(1).join(', ')}?</span><Btn kind="soft sm" onClick={() => up({ date: p.alt, alt: undefined })}>Use that</Btn></div>}
        {['event', 'task', 'reminder', 'deadline', 'habit'].includes(p.kind) && <TimeIn label={p.kind === 'event' ? 'Starts' : 'Time'} v={p.start} set={v => up({ start: v, end: undefined })} clear />}
        {p.kind === 'event' && p.start && <Row label="Length"><span>{p.end ? `until ${fmtTime(p.end, st.h24)}` : fmtDur(p.dur || 60)}</span></Row>}
        {p.rule && <Row label="Repeats"><span>{describe(p.rule, p.date || p.by || now().date)}</span><button type="button" className="x" aria-label="Do not repeat" onClick={() => up({ rule: undefined })}>×</button></Row>}
        {p.location && <Row label="Place"><span>{p.location}</span></Row>}
        {p.trialEnd && <Row label="Trial ends"><span>{fmtDate(p.trialEnd, now().date)}</span></Row>}
        {!['someday', 'note', 'important'].includes(p.kind) && <CatPick v={p.cat} set={c => up({ cat: c })} />}
        {rec && (rec.type === 'payment' || rec.type === 'event') && <Row label="Reminders"><span>{(rec.reminders ?? (rec.type === 'event' ? rec.allDay ? st.remAllDay : st.remEvent : rec.kind === 'subscription' ? st.remSub : st.remBill)).map(remLabel).join(', ') || 'None'}</span></Row>}
        {rec?.type === 'payment' && rec.kind !== 'income' && <Row label="Payment method"><span>Not selected</span></Row>}
      </Rows>
      {need && <p className="need" role="status">{need} Fill it in above, or tap Next for the full form.</p>}
      {p.kind === 'event' && !p.date && <div className="chips">{[0, 1, 2].map(n => <Btn key={n} kind="soft sm" onClick={() => up({ date: addDays(now().date, n) })}>{n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : DAYS[dow(addDays(now().date, 2))]}</Btn>)}</div>}
      <div className="chips">{!edit && <Btn kind="ghost sm" icon="edit" onClick={() => setEdit(true)}>Change name</Btn>}<Btn kind="ghost sm" icon="filter" onClick={full}>All options</Btn></div>
    </div>}
    {p?.kind === 'find' && <p className="note">DayPilot will look for {fmtDur(p.dur || 60)} of open time{p.title ? ` for ${p.title}` : ''}.</p>}
  </Sheet>
}

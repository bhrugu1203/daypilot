import { useMemo, useState } from 'react'
import { addDays, addMonths, D, diff, dow, eom, fmtDate, M, mk, MONTHS, plural, som, Y } from '../core/dates'
import { byDay, items, type Item } from '../core/items'
import { load } from '../core/plan'
import type { SomedayRec } from '../core/types'
import { openItem, saveEvent } from '../app/ops'
import { at } from '../core/items'
import { sheet } from '../app/nav'
import { all, catColor, change, data, extEvents, get, now } from '../app/store'
import { Btn, Card, cvar, cx, Empty, Seg } from '../ui/kit'
import type { EventRec } from '../core/types'
export function convert(r: SomedayRec, to: 'event' | 'task') { sheet(to, { from: r.id, preset: { title: r.title, notes: r.notes }, date: to === 'event' ? now().date : undefined }) }
export function Someday() {
  const l = all('someday').filter(x => !x.done), g = [...new Set(l.map(x => x.group || 'Ideas'))].sort()
  return <Card title="Someday" act={<Btn kind="ghost sm" icon="plus" label="Add a someday idea" onClick={() => sheet('someday')} />}>{l.length ? g.map(n => <div key={n}><h3 className="sub">{n}</h3>{l.filter(x => (x.group || 'Ideas') === n).map(x => <div className="some" key={x.id}><button type="button" onClick={() => sheet('someday', { id: x.id })}>{x.title}</button><Btn kind="soft sm" onClick={() => convert(x, 'event')}>Schedule</Btn><Btn kind="ghost sm" onClick={() => convert(x, 'task')}>Task</Btn></div>)}</div>) : <Empty icon="idea" title="Somewhere to keep ideas" text="Places to go, things to buy, people to see. Give them a date when you are ready." act={<Btn kind="soft sm" onClick={() => sheet('someday')}>Add an idea</Btn>} />}</Card>
}
const big = (i: Item) => i.src === 'admin' || (i.src === 'event' && !i.recurring && (diff(i.date, i.endDate) > 0 || i.s === undefined || (i.ev?.priority || 0) >= 2 || i.tentative || ['cat:travel', 'cat:important', 'cat:appointments'].includes(i.cat || ''))) || (i.src === 'ext' && diff(i.date, i.endDate) > 0)
export function Planner({ open }: { open: (v: 'day' | 'month', d: string) => void }) {
  const t = now().date, s = data.settings, [span, setSpan] = useState(90), [year, setYear] = useState(Y(t)), ext = extEvents(), opt = { ext, money: false, holidays: false }
  const end = span === 180 ? addMonths(t, 6) : span === 365 ? addMonths(t, 12) : span === 1825 ? addMonths(t, 60) : addDays(t, span)
  const up = useMemo(() => items(data, t, end, t, s.tz, opt).filter(i => i.date >= t && big(i)), [t, end, all('event'), all('admin'), ext])
  const yr = useMemo(() => { const a = mk(year, 1, 1), b = mk(year, 12, 31); return byDay(items(data, a, b, t, s.tz, opt), a, b) }, [year, t, all('event'), all('task'), all('admin'), ext])
  const openW = useMemo(() => { const out: string[] = [], sat = addDays(t, (6 - dow(t) + 7) % 7), m = byDay(items(data, sat, addDays(sat, 7 * 26), t, s.tz, opt), sat, addDays(sat, 7 * 26)); for (let i = 0; i < 26 && out.length < 8; i++) { const d = addDays(sat, i * 7); if (load(m.get(d) || [], d) + load(m.get(addDays(d, 1)) || [], addDays(d, 1)) < 60) out.push(d) } return out }, [t, all('event'), ext])
  const maybe = up.filter(i => i.tentative), groups = new Map<string, Item[]>(); for (const i of up) { const k = i.date.slice(0, 7); groups.set(k, [...(groups.get(k) || []), i]) }
  const confirm = (i: Item) => { const ev = get(i.id) as EventRec; void saveEvent(ev, i.occ, { ...at(ev, i.occ), tentative: undefined }, `${ev.title} confirmed`) }
  return <div className="planner"><Card title={`${year}`} act={<span className="pair"><Btn icon="left" kind="ghost sm" label="Previous year" onClick={() => setYear(year - 1)} /><Btn icon="right" kind="ghost sm" label="Next year" onClick={() => setYear(year + 1)} /></span>}>
      <div className="heat">{MONTHS.map((n, m) => { const f = mk(year, m + 1, 1), last = D(eom(f)), w = Array.from({ length: 5 }, (_, k) => { let sum = 0, days = 0; for (let d = 1 + k * 7; d <= Math.min(last, 7 + k * 7); d++) { const x = mk(year, m + 1, d); sum += load(yr.get(x) || [], x); days++ } return days ? Math.min(4, Math.ceil(sum / days / 90)) : -1 }); return <div key={n}><button type="button" onClick={() => open('month', f)}>{n.slice(0, 3)}</button><div>{w.map((v, k) => v < 0 ? <i key={k} className="off" /> : <button type="button" key={k} className={cx('v' + v, som(t) === f && Math.floor((D(t) - 1) / 7) === k && 'now')} onClick={() => open('day', mk(year, m + 1, 1 + k * 7))} aria-label={`${n} ${1 + k * 7} to ${Math.min(last, 7 + k * 7)}: ${['open', 'light', 'steady', 'busy', 'very busy'][v]}`} />)}</div></div> })}</div><p className="note">Each square is a week. Darker means busier.</p></Card>
    <div className="cols even"><div><Card title="Coming up" act={<Btn kind="ghost sm" icon="plus" label="Add an important date" onClick={() => sheet('admin')} />}><Seg label="How far ahead" value={span} onChange={setSpan} options={[[7, '7 days'], [30, '30 days'], [90, '90 days'], [180, '6 months'], [365, '1 year'], [1825, '5 years']]} />
      {up.length ? [...groups].map(([k, l]) => <div key={k}><h3 className="sub">{MONTHS[+k.slice(5) - 1]}{k.slice(0, 4) !== t.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}</h3>{l.map(i => <button type="button" className="cd" key={i.key} style={cvar(catColor(i.cat, i.color))} onClick={() => openItem(i)}><i /><span><b>{i.title}</b><small>{fmtDate(i.date, t)}{i.endDate > i.date ? ` – ${fmtDate(i.endDate, t)}` : ''}{i.tentative ? ', not confirmed' : ''}</small></span><em>{diff(t, i.date) === 0 ? 'today' : plural(diff(t, i.date), 'day')}</em></button>)}</div>) : <Empty icon="flag" title="No milestones in this time" text="Trips, birthdays, all-day events and important dates show here with a countdown." />}</Card></div>
      <div>{maybe.length > 0 && <Card title="Waiting for confirmation">{maybe.map(i => <div className="some" key={i.key}><button type="button" onClick={() => openItem(i)}>{i.title}<small>{fmtDate(i.date, t)}</small></button><Btn kind="soft sm" onClick={() => confirm(i)}>Confirm</Btn></div>)}</Card>}
        <Card title="Open weekends">{openW.length ? <div className="chips pad">{openW.map(d => <Btn key={d} kind="soft sm" onClick={() => open('day', d)}>{`${MONTHS[M(d) - 1].slice(0, 3)} ${D(d)}–${D(addDays(d, 1))}`}</Btn>)}</div> : <p className="mut pad">No fully open weekends in the next six months.</p>}</Card><Someday /></div></div></div>
}

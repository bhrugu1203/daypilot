import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { addDays, addMonths, D, DAYS, diff, dow, eom, fmtDate, fmtMin, hm, M, mk, MONTHS, mins, plural, som, sow, Y } from '../core/dates'
import { byDay, conflicts, items, on, type Item } from '../core/items'
import { fmt } from '../core/money'
import { load } from '../core/plan'
import type { TaskRec } from '../core/types'
import { clip, copyDays, copyEvent, duplicate, finishTask, moveItem, openItem, paste, removeItem } from '../app/ops'
import { nav, sheet } from '../app/nav'
import { all, catColor, change, data, extEvents, now, setPrefs } from '../app/store'
import { Btn, Card, cvar, cx, Empty, hide, Ic, Seg } from '../ui/kit'
import { Planner } from './planner'
import { TaskRow, Timeline } from './today'
export type View = 'day' | '3day' | 'week' | 'month' | 'year' | 'agenda' | 'plan'
export const VIEWS: [View, string][] = [['day', 'Day'], ['3day', '3 days'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['agenda', 'Agenda'], ['plan', 'Long term']]
export const calState = { date: '' }
const color = (i: Item) => catColor(i.cat, i.color)
export const wide = () => innerWidth >= 900
export function useItems(from: string, to: string) { const s = data.settings, t = now().date, ext = extEvents(); return items(data, from, to, t, s.tz, { money: s.showMoney, tasks: s.showTasks, holidays: s.showHolidays, observances: s.showObservances, ext }) }
const label = (i: Item) => i.src === 'payment' ? `${i.title} ${fmt(i.cents!, i.currency, hide())}` : i.title

// ---- right-click menu ----
export const ctx = { now: null as null | { x: number; y: number; i?: Item; date: string; min?: number } }
export function Menu({ close, redraw }: { close: () => void; redraw: number }) {
  void redraw; const m = ctx.now, ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!m) return; ref.current?.querySelector('button')?.focus(); const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close() }, k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }; addEventListener('pointerdown', f); addEventListener('keydown', k, true); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k, true) } }, [m])
  if (!m) return null
  const i = m.i, B = (l: string, ic: string, f: () => void) => <button type="button" role="menuitem" key={l} onClick={() => { close(); f() }}><Ic n={ic} s={16} />{l}</button>
  return <div className="menu" role="menu" ref={ref} style={{ left: Math.min(m.x, innerWidth - 220), top: Math.min(m.y, innerHeight - 250) }}>{i ? [B('Open', 'edit', () => openItem(i)), i.src === 'task' && B(i.done ? 'Reopen' : 'Mark done', 'check', () => finishTask(i.id)), i.src === 'event' && B('Copy', 'copy', () => copyEvent(i.id, i.occ)), i.src === 'event' && B('Duplicate', 'calplus', () => duplicate(i.id, i.occ)), i.src === 'event' || i.src === 'task' ? B('Move to another day', 'clock', () => sheet('move', { id: i.id, occ: i.occ })) : null, i.src !== 'ext' && i.src !== 'holiday' && i.src !== 'payment' && B('Delete', 'trash', () => void removeItem(i.id, i.occ))] : [B('New appointment', 'calendar', () => sheet('event', { date: m.date, start: m.min === undefined ? undefined : hm(m.min), allDay: m.min === undefined })), B('New task', 'tasks', () => sheet('task', { date: m.date })), clip.events.length ? B(`Paste ${clip.text}`, 'copy', () => paste(m.date)) : null]}</div>
}

// ---- hour grid (day, 3 days, week) ----
interface Lay { i: Item; r: [number, number]; col: number; cols: number }
function layout(l: Item[], d: string): Lay[] {
  const t = l.map(i => ({ i, r: on(i, d) })).filter((x): x is { i: Item; r: [number, number] } => !!x.r).sort((a, b) => a.r[0] - b.r[0] || b.r[1] - a.r[1]), out: Lay[] = []; let grp: Lay[] = [], end = -1, cols: number[] = []
  const flush = () => { grp.forEach(g => { g.cols = cols.length }); out.push(...grp); grp = []; cols = [] }
  for (const x of t) { const vis = Math.max(x.r[1], x.r[0] + 25); if (x.r[0] >= end && grp.length) { flush(); end = -1 } let c = cols.findIndex(e => e <= x.r[0]); if (c < 0) { c = cols.length; cols.push(vis) } else cols[c] = vis; grp.push({ ...x, col: c, cols: 1 }); end = Math.max(end, vis) }
  flush(); return out
}
interface Drag { i?: Item; mode: 'move' | 'size' | 'new'; day: number; s: number; e: number; off: number }
export function Grid({ from, n, list, map, pick }: { from: string; n: number; list: Item[]; map: Map<string, Item[]>; pick: (d: string) => void }) {
  const st = data.settings, nw = now(), days = Array.from({ length: n }, (_, i) => addDays(from, i)), H = st.density === 'compact' ? 44 : 56, px = H / 60, box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<Drag | null>(null), dr = useRef<Drag | null>(null), moved = useRef(0), [, menu] = useState(0)
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = Math.max(0, (days.includes(nw.date) ? Math.max(0, nw.min - 90) : mins(st.wake)) * px - 8) }, [n])
  const at = (e: { clientX: number; clientY: number }) => { const b = body.current!.getBoundingClientRect(); return { day: Math.max(0, Math.min(n - 1, Math.floor((e.clientX - b.left) / b.width * n))), min: Math.max(0, Math.min(1439, (e.clientY - b.top) / px)) } }
  const q = (m: number) => Math.round(m / 15) * 15
  const put = (d: Drag | null) => { dr.current = d; setDrag(d) }
  /** Mouse drags start right away. Touch needs a short hold, so scrolling still works. */
  const begin = (e: React.PointerEvent, mode: Drag['mode'], i?: Item, r?: [number, number], dayN = 0) => {
    if (e.button || (i && (i.src === 'payment' || i.src === 'admin' || i.src === 'holiday' || i.src === 'ext'))) return
    e.stopPropagation(); const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY, p = at(e); let on = false, timer: ReturnType<typeof setTimeout> | undefined
    const start = () => { on = true; if (i && r) put({ i, mode, day: dayN, s: r[0], e: r[1], off: p.min - r[0] }); else put({ mode: 'new', day: p.day, s: Math.floor(p.min / 30) * 30, e: Math.floor(p.min / 30) * 30 + 30, off: 0 }) }
    if (touch) timer = setTimeout(() => { start(); navigator.vibrate?.(10) }, 380)
    const mv = (v: PointerEvent) => {
      if (!on) { const far = Math.hypot(v.clientX - x0, v.clientY - y0); if (touch) { if (far > 9) end() } else if (far > 5) start(); return }
      const c = at(v), d = dr.current!
      if (d.mode === 'move') { const len = d.e - d.s, s = Math.max(0, Math.min(1440 - 15, q(c.min - d.off))); put({ ...d, day: c.day, s, e: s + len }) } else put({ ...d, e: Math.max(d.s + 15, q(c.min)) })
      const b = box.current!.getBoundingClientRect(); if (v.clientY > b.bottom - 40) box.current!.scrollTop += 10; else if (v.clientY < b.top + 70) box.current!.scrollTop -= 10
    }
    const stop = (v: TouchEvent) => { if (on) v.preventDefault() }
    const end = () => { clearTimeout(timer); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('touchmove', stop) }
    const cancel = () => { end(); put(null) }
    const up = () => { const d = dr.current; end(); if (!on || !d) return; moved.current = Date.now(); put(null)
      const date = days[d.day]
      if (d.mode === 'new') return sheet('event', { date, start: hm(d.s), end: hm(Math.min(d.e, 1439)) })
      const it = d.i!; if (d.mode === 'size') { const o = r!; if (d.e !== o[1]) void moveItem(it, it.date, it.s!, (it.date === date ? d.e - it.s! : 1440 - it.s! + d.e)) } else if (d.day !== dayN || d.s !== r![0]) void moveItem(it, addDays(date, it.date < days[dayN] ? -diff(it.date, days[dayN]) : 0), it.date < days[dayN] ? it.s : d.s) }
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('touchmove', stop, { passive: false })
  }
  const allDay = list.filter(i => i.s === undefined || i.src === 'payment' || (diff(i.date, i.endDate) > 1)), lanes: Item[][] = []
  for (const i of allDay) { const l = lanes.find(x => x.every(y => y.endDate < i.date || y.date > i.endDate)); l ? l.push(i) : lanes.push([i]) }
  const [open, setOpen] = useState(false), max = open ? 99 : 3, right = (e: React.MouseEvent, i: Item | undefined, date: string, min?: number) => { e.preventDefault(); e.stopPropagation(); ctx.now = { x: e.clientX, y: e.clientY, i, date, min }; menu(k => k + 1) }
  const drop = (e: React.DragEvent, d: string, min?: number) => { const id = e.dataTransfer.getData('text/daypilot-task'); if (!id) return; e.preventDefault(); change('Task planned', x => x.patch<TaskRec>(id, { plan: d, planTime: min === undefined ? undefined : hm(min) })) }
  const over = (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/daypilot-task')) e.preventDefault() }
  return <div className={cx('grid', drag && 'dragging')} style={{ '--n': n, '--hr': H + 'px' } as React.CSSProperties}>
    <div className="g-head"><span />{days.map(d => <button type="button" key={d} className={cx(d === nw.date && 'now')} onClick={() => pick(d)} aria-label={fmtDate(d, undefined, true)}><small>{DAYS[dow(d)].slice(0, 3)}</small><b>{D(d)}</b></button>)}</div>
    {lanes.length > 0 && <div className="g-all"><span>all day</span><div className="g-lanes">{lanes.slice(0, max).map((l, r) => l.map(i => { const a = Math.max(0, diff(from, i.date)), b = Math.min(n - 1, diff(from, i.endDate)); return <button type="button" key={i.key} className={cx('chip', i.done && 'past', i.tentative && 'tent')} style={cvar(color(i), { gridColumn: `${a + 1} / ${b + 2}`, gridRow: r + 1 })} onClick={() => openItem(i)} onContextMenu={e => right(e, i, i.date)}>{label(i)}</button> }))}{lanes.length > 3 && <button type="button" className="txt sm" style={{ gridColumn: '1 / -1' }} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `${lanes.length - 3} more`}</button>}</div></div>}
    <div className="g-box" ref={box} tabIndex={-1}><div className="g-hours">{Array.from({ length: 24 }, (_, h) => <span key={h}>{h ? fmtMin(h * 60, st.h24).replace(':00', '') : ''}</span>)}</div>
      <div className="g-body" ref={body}>{days.map((d, k) => { const clash = new Set(conflicts(map.get(d) || [], d).flat().map(x => x.key)); return <div className={cx('g-day', d === nw.date && 'now', (dow(d) % 6 === 0) && 'we')} key={d} onPointerDown={e => begin(e, 'new', undefined, undefined, k)} onClick={e => { if (Date.now() - moved.current < 300) return; const m = Math.floor(at(e).min / 30) * 30; sheet('event', { date: d, start: hm(m) }) }} onContextMenu={e => right(e, undefined, d, Math.floor(at(e).min / 30) * 30)} onDragOver={over} onDrop={e => drop(e, d, q(at(e).min))}>
        {st.blocks.filter(b => b.show !== false && b.days.includes(dow(d))).map(b => <i className="g-block" key={b.id} style={{ top: mins(b.start) * px, height: Math.max(8, (mins(b.end) - mins(b.start)) * px) }}><span>{b.name}</span></i>)}
        {layout((map.get(d) || []).filter(i => i.src !== 'payment' && diff(i.date, i.endDate) <= 1), d).map(({ i, r, col, cols }) => <div role="button" tabIndex={0} key={i.key} className={cx('g-ev', (i.done || (d < nw.date || (d === nw.date && r[1] <= nw.min))) && 'past', i.tentative && 'tent', clash.has(i.key) && 'clash', r[1] - r[0] < 40 && 'short', drag?.i?.key === i.key && 'ghost')} style={cvar(color(i), { top: r[0] * px, height: Math.max(20, (r[1] - r[0]) * px - 2), left: `${col / cols * 100}%`, width: `calc(${100 / cols}% - 3px)` })} onPointerDown={e => begin(e, 'move', i, r, k)} onClick={e => { e.stopPropagation(); if (Date.now() - moved.current > 300) openItem(i) }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openItem(i) } }} onContextMenu={e => right(e, i, d)} aria-label={`${i.title}, ${fmtMin(r[0], st.h24)} to ${fmtMin(r[1], st.h24)}${clash.has(i.key) ? ', overlaps another event' : ''}`}><b className={cx(i.done && 'struck')}>{i.src === 'task' && <Ic n={i.done ? 'checkc' : 'ring'} s={11} />}{i.ev?.locked && <Ic n="lock" s={11} />}{i.title}</b><small>{fmtMin(r[0], st.h24)}{i.ev?.location ? `, ${i.ev.location}` : ''}</small>{(i.src === 'event' || i.src === 'task') && <i className="g-size" onPointerDown={e => begin(e, 'size', i, r, k)} />}</div>)}
        {drag?.day === k && <div className="g-ev drag" style={cvar(drag.i ? color(drag.i) : 'var(--acc)', { top: drag.s * px, height: Math.max(20, (drag.e - drag.s) * px - 2), left: 0, width: 'calc(100% - 3px)' })}><b>{drag.i?.title || 'New appointment'}</b><small>{fmtMin(drag.s, st.h24)} – {fmtMin(drag.e, st.h24)}</small></div>}
        {d === nw.date && <i className="g-now" style={{ top: nw.min * px }} />}</div> })}</div></div>
    <Menu close={() => { ctx.now = null; menu(k => k + 1) }} redraw={0} />
  </div>
}

// ---- month ----
function Month({ date, pick, setDate }: { date: string; pick: (d: string) => void; setDate: (d: string) => void }) {
  const s = data.settings, t = now().date, a = sow(som(date), s.weekStart), weeks = Math.ceil((diff(a, eom(date)) + 1) / 7), b = addDays(a, weeks * 7 - 1), list = useItems(a, b), map = useMemo(() => byDay(list, a, b), [list]), w = wide(), [over, setOver] = useState(''), [, menu] = useState(0), ref = useRef<HTMLDivElement>(null), [fit, setFit] = useState(3), sel = map.get(date) || []
  useLayoutEffect(() => { if (!w || !ref.current) return; const f = () => setFit(Math.max(1, Math.floor((ref.current!.clientHeight / weeks - 34) / 22) - 1)); f(); const o = new ResizeObserver(f); o.observe(ref.current); return () => o.disconnect() }, [weeks, w])
  const drop = (e: React.DragEvent, d: string) => { setOver(''); const k = e.dataTransfer.getData('text/daypilot-item'), id = e.dataTransfer.getData('text/daypilot-task'), i = list.find(x => x.key === k); if (!i && !id) return; e.preventDefault(); if (id) change('Task planned', x => x.patch<TaskRec>(id, { plan: d, planTime: undefined })); else void moveItem(i!, addDays(d, 0)) }
  const right = (e: React.MouseEvent, i: Item | undefined, d: string) => { e.preventDefault(); e.stopPropagation(); ctx.now = { x: e.clientX, y: e.clientY, i, date: d }; menu(k => k + 1) }
  return <div className={cx('month', w && 'wide')}><div className="m-wd">{Array.from({ length: 7 }, (_, i) => <span key={i}>{DAYS[(i + s.weekStart) % 7].slice(0, w ? 3 : 1)}</span>)}</div>
    <div className="m-g" ref={ref} style={{ gridTemplateRows: `repeat(${weeks}, 1fr)` }} role="grid" aria-label={`${MONTHS[M(date) - 1]} ${Y(date)}`}>{Array.from({ length: weeks }, (_, r) => <div role="row" className="m-r" key={r}>{Array.from({ length: 7 }, (_, c) => { const d = addDays(a, r * 7 + c), l = map.get(d) || [], out = M(d) !== M(date), room = l.length <= fit + 1 ? l.length : fit
      return <div role="gridcell" aria-selected={d === date} key={d} className={cx('m-d', out && 'out', d === t && 'now', d === date && 'sel', over === d && 'over', (dow(d) % 6 === 0) && 'we')} onClick={() => { if (!w) return setDate(d); setDate(d) }} onDoubleClick={() => w && sheet('event', { date: d })} onContextMenu={e => right(e, undefined, d)} onDragOver={e => { if (e.dataTransfer.types.some(x => x.startsWith('text/daypilot'))) { e.preventDefault(); setOver(d) } }} onDrop={e => drop(e, d)}>
        <button type="button" className="m-n" aria-label={`${fmtDate(d, t, true)}, ${plural(l.length, 'item')}`} onClick={e => { if (w) { e.stopPropagation(); pick(d) } }}>{D(d)}</button>
        {w ? <div className="m-l">{l.slice(0, room).map(i => <button type="button" key={i.key} draggable={i.src === 'event' || i.src === 'task'} onDragStart={e => e.dataTransfer.setData('text/daypilot-item', i.key)} className={cx('m-i', i.s === undefined && i.src !== 'payment' && 'solid', i.done && 'past', i.tentative && 'tent')} style={cvar(color(i))} onClick={e => { e.stopPropagation(); openItem(i) }} onContextMenu={e => right(e, i, d)}><i /><span className={cx(i.done && 'struck')}>{label(i)}</span>{i.s !== undefined && i.date === d && <small>{fmtMin(i.s, s.h24).replace(' AM', 'a').replace(' PM', 'p')}</small>}</button>)}{l.length > room && <button type="button" className="m-more" onClick={e => { e.stopPropagation(); setDate(d); pick(d) }}>{l.length - room} more</button>}</div>
          : <div className="m-dots">{[...new Set(l.filter(i => i.src !== 'holiday').map(color))].slice(0, 4).map(c => <i key={c} style={cvar(c)} />)}</div>}</div> })}</div>)}</div>
    {!w && <Card className="m-day" title={date === t ? 'Today' : fmtDate(date, t, true)} act={<Btn kind="ghost sm" icon="plus" label="Add on this day" onClick={() => sheet('quick', { date })} />}>{sel.length ? <><Timeline list={sel} date={date} /><Pays l={sel} /></> : <p className="mut pad">Nothing on this day.</p>}<button type="button" className="txt block" onClick={() => pick(date)}>Open full day</button></Card>}
    <Menu close={() => { ctx.now = null; menu(k => k + 1) }} redraw={0} /></div>
}
export const Pays = ({ l }: { l: Item[] }) => <>{l.filter(i => i.src === 'payment').map(i => <button type="button" className={cx('paychip', i.done && 'past')} key={i.key} style={cvar(color(i))} onClick={() => openItem(i)}><Ic n={i.income ? 'piggy' : 'wallet'} s={16} /><span>{i.title}</span><b>{i.income ? '+' : ''}{fmt(i.cents!, i.currency, hide())}</b></button>)}</>
function Year({ date, pick, month }: { date: string; pick: (d: string) => void; month: (d: string) => void }) {
  const y = Y(date), s = data.settings, a = mk(y, 1, 1), b = mk(y, 12, 31), t = now().date, list = useItems(a, b), map = useMemo(() => byDay(list, a, b), [list])
  return <div className="year">{MONTHS.map((n, m) => { const f = mk(y, m + 1, 1), st = sow(f, s.weekStart), k = diff(st, eom(f)) + 1; return <div className="y-m" key={n}><button type="button" className="y-h" onClick={() => month(f)}>{n}</button><div className="y-g">{Array.from({ length: Math.ceil(k / 7) * 7 }, (_, i) => { const d = addDays(st, i), x = M(d) === m + 1, l = x ? (map.get(d) || []).filter(z => z.src !== 'holiday') : [], v = Math.min(4, Math.ceil(load(l, d) / 110)); return x ? <button type="button" key={d} className={cx('v' + v, d === t && 'now')} aria-label={`${fmtDate(d)}, ${plural(l.length, 'item')}`} onClick={() => pick(d)}>{D(d)}</button> : <span key={d} /> })}</div></div> })}<p className="note">Darker days are busier.</p></div>
}
function Agenda({ date }: { date: string }) {
  const [n, setN] = useState(30), list = useItems(date, addDays(date, n)), map = byDay(list, date, addDays(date, n)), t = now().date, ds = [...map.keys()].sort()
  return <div className="agenda">{ds.length ? ds.map(d => <section key={d} className={cx(d === t && 'now')}><h2><b>{D(d)}</b><span>{d === t ? 'Today' : DAYS[dow(d)].slice(0, wide() ? 9 : 3)}<small>{MONTHS[M(d) - 1].slice(0, wide() ? 9 : 3)}{Y(d) !== Y(t) ? ` ${Y(d)}` : ''}</small></span></h2><div><Timeline list={map.get(d)!} date={d} /><Pays l={map.get(d)!} /></div></section>) : <Empty icon="calendar" title="Nothing coming up" text="Tap the plus button to add something." />}<Btn full kind="soft" onClick={() => setN(n + 60)}>Show more days</Btn></div>
}

export function Calendar() {
  const s = data.settings, t = now().date, [view, setV] = useState<View>(nav.p.view || (wide() || s.calView !== 'week' ? s.calView as View : '3day')), [date, setD] = useState<string>(nav.p.date || calState.date || t), [tasks, setTasks] = useState(() => localStorage.getItem('tasksPanel') === '1'), key = JSON.stringify(nav.p), first = useRef(key), touch = useRef<{ x: number; y: number } | null>(null), [, rz] = useState(0)
  useEffect(() => { if (first.current !== key) { first.current = key; if (nav.p.view) setV(nav.p.view); if (nav.p.date) setD(nav.p.date) } }, [key])
  useEffect(() => { let w = wide(); const f = () => { if (w !== wide()) { w = wide(); rz(k => k + 1) } }; addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  const setDate = (d: string) => { if (d < '1950-01-01' || d > '2100-12-31') return; calState.date = d; setD(d) }, setView = (v: View) => { setV(v); if (v !== s.calView) setPrefs({ calView: v }) }
  const n = view === 'day' ? 1 : view === '3day' ? 3 : 7, from = view === 'week' ? sow(date, s.weekStart) : date, grid = view === 'day' || view === '3day' || view === 'week'
  const step = (k: number) => setDate(view === 'year' ? addMonths(date, 12 * k) : view === 'month' ? (d => k && M(d) === M(t) && Y(d) === Y(t) ? t : som(d))(addMonths(date, k)) : addDays(date, k * (view === 'agenda' ? 30 : n)))
  const list = useItems(grid ? addDays(from, -1) : date, grid ? addDays(from, n) : date), map = byDay(list, from, addDays(from, n - 1)), to = addDays(from, n - 1), pick = (d: string) => { setDate(d); setV('day') }
  const title = view === 'year' ? String(Y(date)) : view === 'plan' ? 'Long term' : view === 'day' ? fmtDate(date, t, wide()) : grid ? M(from) === M(to) ? `${MONTHS[M(from) - 1]} ${Y(from)}` : `${MONTHS[M(from) - 1].slice(0, 3)} – ${MONTHS[M(to) - 1].slice(0, 3)} ${Y(to)}` : `${MONTHS[M(date) - 1]} ${Y(date)}`
  const vis = list.filter(i => i.endDate >= from && i.date <= to), inbox = all('task').filter(x => !x.done && !x.someday && !x.planTime).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 60)
  const inView = view === 'month' ? date.slice(0, 7) === t.slice(0, 7) : view === 'year' ? Y(date) === Y(t) : from <= t && t <= to
  return <div className={cx('page cal', grid && 'fixed', view === 'month' && 'fixm')} data-view={view}><header className="cal-h"><div className="cal-t"><h1>{title}</h1>{view !== 'plan' && <><Ic n="down" s={17} /><label className="jump"><span className="sr">Jump to a date</span><input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></label></>}</div><div className="cal-n">{view !== 'plan' && <><Btn icon="left" kind="ghost" label="Previous" onClick={() => step(-1)} /><Btn kind={cx('soft sm c-today', inView && (view !== 'agenda' || date === t) && 'at')} disabled={inView && view !== 'agenda'} onClick={() => setDate(t)}>Today</Btn><Btn icon="right" kind="ghost" label="Next" onClick={() => step(1)} /></>}</div>
      <div className="cal-v"><Seg label="Calendar view" value={view} onChange={setView} options={VIEWS} /></div>
      <div className="cal-a"><Btn icon="filter" kind="ghost" label="Choose what shows" onClick={() => sheet('filter')} />{grid && <Btn icon="copy" kind="ghost c-copy" label={view === 'day' ? 'Copy this day' : 'Copy these days'} onClick={() => copyDays(vis, from, view === 'day' ? fmtDate(from) : `${n} days`)} />}{clip.events.length > 0 && <Btn kind="soft sm c-paste" onClick={() => paste(view === 'week' && clip.events.length > 1 ? from : date)}>Paste</Btn>}<Btn icon="tasks" kind={cx('ghost desk', tasks && 'on')} label="Tasks panel" onClick={() => { localStorage.setItem('tasksPanel', tasks ? '0' : '1'); setTasks(!tasks) }} /><Btn icon="more" kind="ghost phone" label="Menu" onClick={() => sheet('menu')} /></div></header>
    <div className="cal-w"><div className="cal-m" onTouchStart={e => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }} onTouchEnd={e => { const a = touch.current, b = e.changedTouches[0]; if (!a || view === 'plan' || view === 'agenda' || document.querySelector('.grid.dragging')) return; const dx = b.clientX - a.x, dy = b.clientY - a.y; if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1) }}>
      {grid ? <Grid key={view} from={from} n={n} list={vis} map={map} pick={pick} /> : view === 'month' ? <Month date={date} setDate={setDate} pick={pick} /> : view === 'year' ? <Year date={date} pick={pick} month={d => { setDate(d); setView('month') }} /> : view === 'agenda' ? <Agenda date={date} /> : <Planner open={(v, d) => { setDate(d); setView(v) }} />}</div>
      {tasks && wide() && view !== 'plan' && <aside className="side-t"><header><h2>Tasks</h2><Btn icon="plus" kind="ghost" label="New task" onClick={() => sheet('task')} /></header><p className="note">Drag a task onto the calendar.</p>{inbox.length ? inbox.map(x => <TaskRow key={x.id} t={x} drag />) : <Empty icon="checkc" title="Nothing to plan" />}</aside>}</div></div>
}

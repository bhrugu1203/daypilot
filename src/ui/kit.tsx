import { useId, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { addDays, D, DAYS, dow, fmtDate, fmtDur } from '../core/dates'
import { uid } from '../core/make'
import { toCents } from '../core/money'
import { remLabel } from '../core/remind'
import { describe } from '../core/recur'
import type { Check, ISODate, Reminder, Rule } from '../core/types'
import { openRec, titleOf } from '../app/ops'
import { sheet, shut } from '../app/nav'
import { all, cat, catColor, data, get, now } from '../app/store'
import { Ic } from './icons'
export { Ic }
export const cx = (...a: unknown[]) => a.filter(Boolean).join(' ')
export const cvar = (c: string, x: CSSProperties = {}) => ({ '--c': c, ...x }) as CSSProperties
type Kids = { children?: ReactNode }

export function Btn({ children, icon, kind = '', onClick, label, disabled, type = 'button', full }: Kids & { icon?: string; kind?: string; onClick?: (e: React.MouseEvent) => void; label?: string; disabled?: boolean; type?: 'button' | 'submit'; full?: boolean }) {
  return <button type={type} className={cx('btn', kind, full && 'full', !children && 'icon')} onClick={onClick} aria-label={label} title={label} disabled={disabled}>{icon && <Ic n={icon} s={children ? 18 : 20} />}{children}</button>
}
export const Card = ({ children, title, act, className }: Kids & { title?: ReactNode; act?: ReactNode; className?: string }) => <section className={cx('card', className)}>{(title || act) && <header className="card-h"><h2>{title}</h2>{act}</header>}{children}</section>
export const Empty = ({ icon, title, text, act }: { icon: string; title: string; text?: string; act?: ReactNode }) => <div className="empty"><span className="empty-i"><Ic n={icon} s={24} /></span><b>{title}</b>{text && <p>{text}</p>}{act}</div>
export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null), fade = () => { const e = ref.current; if (e) { e.dataset.l = String(+(e.scrollLeft > 4)); e.dataset.r = String(+(e.scrollWidth - e.clientWidth - e.scrollLeft > 4)) } }
  // On a narrow screen the choices scroll: keep the chosen one in sight and fade the edge that hides more.
  useLayoutEffect(() => { const e = ref.current!, b = e.querySelector<HTMLElement>('[aria-pressed=true]'); if (b) e.scrollLeft = b.offsetLeft - e.offsetLeft - (e.clientWidth - b.offsetWidth) / 2; fade() }, [value, options.length])
  useEffect(() => { const o = new ResizeObserver(fade); o.observe(ref.current!); return () => o.disconnect() }, [])
  return <div className="seg" role="group" aria-label={label} ref={ref} onScroll={fade}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>
}
export function Sheet({ id, title, children, foot, onClose, wide, save, dirty }: Kids & { id: number; title: string; foot?: ReactNode; onClose?: () => void; wide?: boolean; save?: { label?: string; run: () => void; off?: boolean }; dirty?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), tid = useId(), [sure, setSure] = useState(false)
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); (d.querySelector<HTMLElement>('[data-af]') ?? d).focus(); return () => d.close() }, [])
  const close = () => { if (dirty && !sure) { setSure(true); return } onClose?.(); shut(id) }
  return <dialog ref={ref} tabIndex={-1} className={cx('sheet', wide && 'wide')} aria-labelledby={tid} onCancel={e => { e.preventDefault(); close() }} onMouseDown={e => { if (e.target !== ref.current) return
    // While typing on a phone, a tap outside puts the keyboard away. The next one closes.
    const a = document.activeElement; if (matchMedia('(pointer: coarse)').matches && a instanceof HTMLElement && a.matches('input,textarea') && ref.current!.contains(a)) { e.preventDefault(); a.blur(); return } close() }}>
    <form className="sheet-in" onSubmit={e => { e.preventDefault(); if (save && !save.off) save.run() }}>
      <header className="sheet-h"><button type="button" className="txt" onClick={close}>{save ? 'Cancel' : 'Close'}</button><h2 id={tid}>{title}</h2>{save ? <button className="txt strong" disabled={save.off}>{save.label || 'Save'}</button> : <span />}</header>
      {sure && <div className="warnbar" role="alert"><span>Leave without saving?</span><button type="button" className="txt danger" onClick={() => { onClose?.(); shut(id) }}>Discard</button><button type="button" className="txt strong" onClick={() => setSure(false)}>Keep editing</button></div>}
      <div className="sheet-b">{children}</div>
      {foot && <footer className="sheet-f">{foot}</footer>}
    </form>
  </dialog>
}
export function useDraft<T extends object>(init: () => T) { const [v, set] = useState(init), [dirty, setDirty] = useState(false); return { v, dirty, set: (p: Partial<T>) => { set(o => ({ ...o, ...p })); setDirty(true) } } }

// ---- form rows ----
export const Rows = ({ children, title, note }: Kids & { title?: string; note?: ReactNode }) => <div className="group">{title && <h3>{title}</h3>}<div className="rows">{children}</div>{note && <p className="note">{note}</p>}</div>
export const Row = ({ label, children, sub, icon }: Kids & { label: ReactNode; sub?: ReactNode; icon?: string }) => <label className="row">{icon && <Ic n={icon} s={18} />}<span className="row-l">{label}{sub && <small>{sub}</small>}</span><span className="row-c">{children}</span></label>
export const RowBtn = ({ label, sub, icon, onClick, danger, value, disabled }: { label: ReactNode; sub?: ReactNode; icon?: string; onClick: () => void; danger?: boolean; value?: ReactNode; disabled?: boolean }) => <button type="button" className={cx('row', danger && 'danger')} onClick={onClick} disabled={disabled}>{icon && <Ic n={icon} s={18} />}<span className="row-l">{label}{sub && <small>{sub}</small>}</span>{value && <span className="row-v">{value}</span>}{!danger && <Ic n="right" s={16} />}</button>
export const Switch = ({ on, set, label, sub, icon, disabled }: { on: boolean; set: (v: boolean) => void; label: ReactNode; sub?: ReactNode; icon?: string; disabled?: boolean }) => <Row label={label} sub={sub} icon={icon}><input type="checkbox" role="switch" className="switch" checked={on} disabled={disabled} onChange={e => set(e.target.checked)} /></Row>
export const Title = ({ v, set, ph, auto, label = 'Title' }: { v: string; set: (s: string) => void; ph: string; auto?: boolean; label?: string }) => <input className="title-in" aria-label={label} value={v} onChange={e => set(e.target.value)} placeholder={ph} autoFocus={auto} data-af={auto || undefined} enterKeyHint="done" maxLength={300} />
export const Txt = ({ label, v, set, ph, type = 'text', mode }: { label: string; v?: string; set: (s: string | undefined) => void; ph?: string; type?: string; mode?: 'url' | 'numeric' | 'decimal' }) => <Row label={label}><input type={type} inputMode={mode} value={v || ''} onChange={e => set(e.target.value || undefined)} placeholder={ph} maxLength={2000} /></Row>
export const Notes = ({ v, set, ph = 'Notes' }: { v?: string; set: (s: string | undefined) => void; ph?: string }) => <textarea className="notes" aria-label={ph} value={v || ''} onChange={e => set(e.target.value || undefined)} placeholder={ph} rows={3} maxLength={20000} />
export const DateIn = ({ label, v, set, clear, min }: { label: string; v?: string; set: (s: string | undefined) => void; clear?: boolean; min?: string }) => <Row label={label}>{clear && !v ? <button type="button" className="txt" aria-label={`Add ${label}`} onClick={() => set(min && min > now().date ? min : now().date)}>Add</button> : <input type="date" value={v || ''} min={min} max="2100-12-31" onChange={e => { if (e.target.value || clear) set(e.target.value || undefined) }} />}{clear && v && <button type="button" className="x" aria-label={`Clear ${label}`} onClick={() => set(undefined)}><Ic n="x" s={15} /></button>}</Row>
export const TimeIn = ({ label, v, set, clear, sub }: { label: string; v?: string; set: (s: string | undefined) => void; clear?: boolean; sub?: string }) => <Row label={label} sub={sub}>{clear && !v ? <button type="button" className="txt" aria-label={`Add ${label}`} onClick={() => set(`${String(Math.min(23, Math.floor(now().min / 60) + 1)).padStart(2, '0')}:00`)}>Add</button> : <input type="time" value={v || ''} onChange={e => { if (e.target.value || clear) set(e.target.value || undefined) }} />}{clear && v && <button type="button" className="x" aria-label={`Clear ${label}`} onClick={() => set(undefined)}><Ic n="x" s={15} /></button>}</Row>
export function Pick<T extends string | number>({ label, v, set, options, sub }: { label: string; v: T; set: (v: T) => void; options: [T, string][]; sub?: string }) { return <Row label={label} sub={sub}><select value={String(v)} onChange={e => set(options.find(o => String(o[0]) === e.target.value)![0])}>{options.map(([k, t]) => <option key={String(k)} value={String(k)}>{t}</option>)}</select></Row> }
export function Money({ label, cents, set, auto }: { label: string; cents?: number; set: (c: number | undefined) => void; auto?: boolean }) {
  const show = (c?: number) => c === undefined ? '' : (c / 100).toFixed(2).replace(/\.00$/, ''), [t, setT] = useState(show(cents)), bad = !!t && toCents(t) === null
  return <Row label={label} sub={bad ? 'Enter a number, like 1200 or 12.99' : undefined}><span className="money">$<input inputMode="decimal" autoFocus={auto} data-af={auto || undefined} aria-label={label} aria-invalid={bad} value={t} placeholder="0.00" onChange={e => { setT(e.target.value); const c = toCents(e.target.value); set(c === null ? undefined : Math.abs(c)) }} onBlur={() => { if (!bad) setT(show(cents)) }} /></span></Row>
}
const DUR = [5, 10, 15, 20, 25, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480]
export const Dur = ({ label, v, set, none = 'None', sub }: { label: string; v?: number; set: (n: number | undefined) => void; none?: string; sub?: string }) => <Row label={label} sub={sub}><select value={v ?? ''} onChange={e => set(e.target.value ? +e.target.value : undefined)}><option value="">{none}</option>{[...new Set([...DUR, ...(v ? [v] : [])])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{fmtDur(n)}</option>)}</select></Row>
export const CatPick = ({ v, set }: { v?: string; set: (s: string | undefined) => void }) => <Row label="Category"><span className="dot" style={cvar(catColor(v))} /><select className="fit"  value={cat(v) ? v : ''} onChange={e => set(e.target.value || undefined)}><option value="">None</option>{all('category').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Row>
export const Prio = ({ v, set }: { v?: number; set: (n: number | undefined) => void }) => <Pick label="Priority" v={v || 0} set={n => set(n || undefined)} options={[[0, 'Normal'], [1, 'Medium'], [2, 'High'], [3, 'Urgent']]} />
export const SWATCH = ['#2F6FDE', '#5457D6', '#8A4FD0', '#D9478F', '#D23B3B', '#CC5A2B', '#C07F0A', '#2F9A55', '#12908E', '#2E9CCB', '#70798A']
export const Color = ({ label, v, set, none }: { label: string; v?: string; set: (s: string | undefined) => void; none?: boolean }) => <div className="row col"><span className="row-l">{label}</span><div className="swatches" role="group" aria-label={label}>{none && <button type="button" className="sw none" aria-pressed={!v} aria-label="Use category color" onClick={() => set(undefined)} />}{SWATCH.map(c => <button type="button" key={c} className="sw" style={cvar(c)} aria-pressed={v === c} aria-label={'Color ' + c} onClick={() => set(c)} />)}<input type="color" aria-label="Custom color" value={v || '#2457D6'} onChange={e => set(e.target.value)} /></div></div>

const EV: Reminder[] = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 4320, 10080, 43200].map(m => ({ m }))
const DT: Reminder[] = [0, 1, 2, 3, 5, 7, 14, 30, 90, 180].map(d => ({ d, t: '09:00' }))
const same = (a: Reminder, b: Reminder) => a.m === b.m && a.d === b.d && a.t === b.t && a.at === b.at
/** As many reminders as you like. `days` is for things that happen on a date and have no time. */
export function Rems({ v, set, days, travel, def }: { v?: Reminder[]; set: (r: Reminder[]) => void; days?: boolean; travel?: number; def: Reminder[] }) {
  const [mode, setMode] = useState(''), [at, setAt] = useState(''), [n, setN] = useState('1'), [tm, setTm] = useState('09:00'), list = v ?? def
  const add = (r: Reminder) => { if (!list.some(x => same(x, r))) set([...list, r]); setMode('') }
  return <div className="group"><h3>Reminders</h3><div className="rows">
    {list.map((r, i) => <div className="row" key={i}><Ic n="bell" s={17} /><span className="row-l">{travel && r.m === travel ? `Time to leave (${travel} min before)` : remLabel(r)}</span><button type="button" className="x" aria-label={'Remove reminder ' + remLabel(r)} onClick={() => set(list.filter((_, j) => j !== i))}><Ic n="x" s={15} /></button></div>)}
    <Row label={list.length ? 'Add another' : 'Add a reminder'} icon="plus"><select value={mode} onChange={e => { const x = e.target.value; if (x[0] === 'p') add((days ? DT : EV)[+x.slice(1)]); else if (x === 'travel') add({ m: travel }); else setMode(x) }}><option value="">Choose</option>{travel ? <option value="travel">Time to leave</option> : null}{(days ? DT : EV).map((r, i) => <option key={i} value={'p' + i}>{remLabel(r)}</option>)}<option value="days">Days before, at a time…</option><option value="at">Exact date and time…</option></select></Row>
    {mode === 'at' && <div className="row"><input type="datetime-local" aria-label="Reminder date and time" value={at} onChange={e => setAt(e.target.value)} /><Btn kind="soft sm" disabled={!at} onClick={() => add({ at: at.slice(0, 16) })}>Add</Btn></div>}
    {mode === 'days' && <div className="row"><input type="number" min="0" max="365" aria-label="Days before" value={n} onChange={e => setN(e.target.value)} /><span>days before, at</span><input type="time" aria-label="Reminder time" value={tm} onChange={e => setTm(e.target.value || '09:00')} /><Btn kind="soft sm" onClick={() => add({ d: Math.max(0, Math.min(365, Math.round(+n || 0))), t: tm })}>Add</Btn></div>}
  </div></div>
}
/** Repeat choices in plain words, with a custom form behind "Custom". */
export function Repeat({ v, set, date, money }: { v?: Rule; set: (r: Rule | undefined) => void; date: ISODate; money?: boolean }) {
  const wd = dow(date), dd = D(date), n = Math.ceil(dd / 7)
  const P: [string, Rule][] = [['Every day', { freq: 'day' }], ['Every weekday', { freq: 'week', byDay: [1, 2, 3, 4, 5] }], [`Every week on ${DAYS[wd]}`, { freq: 'week', byDay: [wd] }], ['Every 2 weeks', { freq: 'week', interval: 2, byDay: [wd] }], [`Every month on day ${dd}`, { freq: 'month', byMonthDay: [dd] }], ['Twice a month, 1st and 15th', { freq: 'month', byMonthDay: [1, 15] }], ['Last day of every month', { freq: 'month', byMonthDay: [-1] }], [`${n > 4 ? 'Last' : ['First', 'Second', 'Third', 'Fourth'][n - 1]} ${DAYS[wd]} of the month`, { freq: 'month', nth: { n: n > 4 ? -1 : n, dow: wd } }], ['Every 3 months', { freq: 'month', interval: 3, byMonthDay: [dd] }], ['Every 6 months', { freq: 'month', interval: 6, byMonthDay: [dd] }], ['Every year', { freq: 'year' }]]
  if (money) P.splice(0, 2)
  const { until: _u, count: _c, short: _s, ...core } = v || { freq: 'day' as const }, key = (r: Rule) => JSON.stringify([r.freq, r.interval || 1, r.byDay || (r.freq === 'week' ? [wd] : 0), r.byMonthDay || (r.freq === 'month' && !r.nth ? [dd] : 0), r.nth || 0])
  const at = v ? P.findIndex(p => key(p[1]) === key(core)) : -1, [custom, setCustom] = useState(!!v && at < 0), up = (p: Partial<Rule>) => set({ ...v!, ...p })
  const end = v?.until ? 'until' : v?.count ? 'count' : 'never', keepEnd = { until: v?.until, count: v?.count, short: v?.short }
  return <div className="group"><div className="rows">
    <Row label="Repeat" icon="repeat"><select value={!v ? '' : custom ? 'c' : at} onChange={e => { const x = e.target.value; if (x === '') { set(undefined); setCustom(false) } else if (x === 'c') { setCustom(true); set(v ?? { freq: 'week', interval: 1, byDay: [wd] }) } else { setCustom(false); set({ ...P[+x][1], ...keepEnd }) } }}><option value="">{money ? 'One time' : 'Does not repeat'}</option>{P.map((p, i) => <option key={i} value={i}>{p[0]}</option>)}<option value="c">Custom…</option></select></Row>
    {v && custom && <>
      <div className="row"><span className="row-l">Every</span><input type="number" min="1" max="99" aria-label="Repeat every" value={v.interval || 1} onChange={e => up({ interval: Math.max(1, Math.min(99, Math.round(+e.target.value || 1))) })} /><select aria-label="Repeat unit" value={v.freq} onChange={e => { const f = e.target.value as Rule['freq']; set({ freq: f, interval: v.interval, ...(f === 'week' ? { byDay: [wd] } : f === 'month' ? { byMonthDay: [dd] } : {}), ...keepEnd }) }}><option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option></select></div>
      {v.freq === 'week' && <div className="row"><DaysPick v={v.byDay || [wd]} set={d => up({ byDay: d.length ? d : [wd] })} /></div>}
      {v.freq === 'month' && !v.nth && <Row label="On days" sub="Separate with commas. Use -1 for the last day."><input defaultValue={(v.byMonthDay || [dd]).join(', ')} onBlur={e => { const l = e.target.value.split(/[ ,]+/).map(Number).filter(x => Number.isInteger(x) && (x === -1 || (x > 0 && x < 32))); up({ byMonthDay: l.length ? [...new Set(l)] : [dd] }) }} /></Row>}
    </>}
    {v?.freq === 'month' && v.byMonthDay?.some(x => x > 28) && <Pick label="In shorter months" v={v.short || 'last'} set={s => up({ short: s })} options={[['last', 'Use the last day'], ['skip', 'Skip that month']]} />}
    {v && <><Pick label="Ends" v={end} set={e => up({ until: e === 'until' ? addDays(date, 90) : undefined, count: e === 'count' ? 10 : undefined })} options={[['never', 'Never'], ['until', 'On a date'], ['count', 'After a number of times']]} />
      {end === 'until' && <DateIn label="Last date" v={v.until} set={d => up({ until: d })} min={date} />}
      {end === 'count' && <Row label="Times"><input type="number" min="1" max="999" value={v.count} onChange={e => up({ count: Math.max(1, Math.min(999, Math.round(+e.target.value || 1))) })} /></Row>}</>}
  </div>{v && <p className="note">{describe(v, date)}</p>}</div>
}
export const DaysPick = ({ v, set }: { v: number[]; set: (d: number[]) => void }) => <div className="wd" role="group" aria-label="Days of the week">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={v.includes(i)} aria-label={d} onClick={() => set(v.includes(i) ? v.filter(x => x !== i) : [...v, i].sort())}>{d.slice(0, 2)}</button>)}</div>
export function Checklist({ v = [], set, title = 'Checklist', ph = 'Add a step' }: { v?: Check[]; set: (c: Check[] | undefined) => void; title?: string; ph?: string }) {
  const [t, setT] = useState(''), up = (l: Check[]) => set(l.length ? l : undefined)
  const add = () => { const l = t.split('\n').map(x => x.trim()).filter(Boolean); if (l.length) { up([...v, ...l.map(text => ({ id: uid(), text }))]); setT('') } }
  return <div className="group"><h3>{title}{v.length > 0 && <small>{v.filter(c => c.done).length} of {v.length}</small>}</h3><div className="rows">
    {v.map(c => <div className="row chk" key={c.id}><input type="checkbox" className="tick" checked={!!c.done} aria-label={c.text} onChange={e => up(v.map(x => x.id === c.id ? { ...x, done: e.target.checked || undefined } : x))} /><input className={cx('chk-t', c.done && 'struck')} aria-label="Step text" value={c.text} onChange={e => up(v.map(x => x.id === c.id ? { ...x, text: e.target.value } : x))} /><button type="button" className="x" aria-label={'Remove ' + c.text} onClick={() => up(v.filter(x => x.id !== c.id))}><Ic n="x" s={15} /></button></div>)}
    <div className="row chk"><Ic n="plus" s={18} /><input className="chk-t" value={t} aria-label={ph} placeholder={ph} onChange={e => setT(e.target.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} /></div>
  </div></div>
}
export function Links({ v = [], set, self }: { v?: string[]; set: (l: string[] | undefined) => void; self?: string }) {
  const [q, setQ] = useState(''), T = ['event', 'task', 'payment', 'note', 'goal', 'admin'] as const
  const hits = q.trim().length < 2 ? [] : T.flatMap(t => all(t) as import('../core/types').AnyRec[]).filter(r => r.id !== self && !v.includes(r.id) && titleOf(r).toLowerCase().includes(q.toLowerCase())).slice(0, 6)
  return <div className="group"><h3>Related items</h3><div className="rows">
    {v.map(id => get(id)).filter(r => r && !r.deleted).map(r => <div className="row" key={r!.id}><button type="button" className="txt grow" onClick={() => openRec(r!.id)}>{titleOf(r)}</button><button type="button" className="x" aria-label="Remove link" onClick={() => set(v.filter(x => x !== r!.id))}><Ic n="x" s={15} /></button></div>)}
    <div className="row chk"><Ic n="link" s={17} /><input className="chk-t" value={q} placeholder="Find a task, payment or note" aria-label="Find a related item" onChange={e => setQ(e.target.value)} /></div>
    {hits.map(r => <button type="button" className="row" key={r.id} onClick={() => { set([...v, r.id]); setQ('') }}><Ic n="plus" s={17} /><span className="row-l">{titleOf(r)}</span></button>)}
  </div></div>
}
export const More = ({ children, label = 'More options', open }: Kids & { label?: string; open?: boolean }) => <details className="more" open={open}><summary>{label}<Ic n="down" s={17} /></summary>{children}</details>
/** Swipe a row on a touch screen: right for one thing, left for another. */
export function Swipe({ right, left, children }: Kids & { right?: [string, () => void]; left?: [string, () => void] }) {
  const box = useRef<HTMLDivElement>(null), at = useRef<{ x: number; y: number; d: number; go?: boolean } | null>(null), last = useRef(0)
  const put = (d: number, ease = false) => { const b = box.current; if (!b) return; const r = b.lastElementChild as HTMLElement; r.style.transition = ease ? 'transform .2s' : 'none'; r.style.transform = d ? `translateX(${d}px)` : ''; b.dataset.side = d > 0 ? 'r' : d < 0 ? 'l' : ''; b.dataset.on = String(Math.abs(d) >= 80) }
  const end = (run: boolean) => { const a = at.current; at.current = null; if (!a?.go) return; last.current = Date.now(); const f = Math.abs(a.d) >= 80 && run ? a.d > 0 ? right : left : undefined; put(0, true); if (f) { localStorage.setItem('swiped', '1'); f[1]() } }
  return <div className="swp" ref={box} onTouchStart={e => { const t = e.touches[0]; at.current = e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 ? { x: t.clientX, y: t.clientY, d: 0 } : null }}
    onTouchMove={e => { const a = at.current; if (!a) return; const x = e.touches[0].clientX - a.x, y = e.touches[0].clientY - a.y; if (!a.go) { if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { at.current = null; return } if (Math.abs(x) < 10) return; a.go = true } a.d = (x > 0 ? right : left) ? Math.max(-150, Math.min(150, x)) : 0; put(a.d) }}
    onTouchEnd={() => end(true)} onTouchCancel={() => end(false)} onClickCapture={e => { if (Date.now() - last.current < 400) { e.preventDefault(); e.stopPropagation() } }}>
    {right && <span className="swp-r" aria-hidden="true"><Ic n="check" s={18} w={2.5} />{right[0]}</span>}{left && <span className="swp-l" aria-hidden="true">{left[0]}<Ic n="forward" s={18} /></span>}<div className="swp-in">{children}</div></div>
}
export const Tick = ({ on, set, label, color }: { on: boolean; set: () => void; label: string; color?: string }) => <button type="button" className="tickb" role="checkbox" aria-checked={on} aria-label={label} style={color ? cvar(color) : undefined} onClick={e => { e.stopPropagation(); set() }}><span>{on && <Ic n="check" s={14} w={3} />}</span></button>
export const safeUrl = (u?: string) => { if (!u) return undefined; const x = /^[a-z]+:/i.test(u) ? u : 'https://' + u; try { return /^https?:$/.test(new URL(x).protocol) ? x : undefined } catch { return undefined } }
export const Head = ({ title, sub, children, back }: Kids & { title: ReactNode; sub?: ReactNode; back?: () => void }) => <header className="head">{back && <Btn icon="back" label="Back" kind="ghost" onClick={back} />}<div className="head-t"><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="head-a">{children}{!back && <Btn icon="more" kind="ghost phone" label="Menu" onClick={() => sheet('menu')} />}</div></header>
export const day = (d: ISODate, today: ISODate) => { const n = d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : d === addDays(today, -1) ? 'Yesterday' : ''; return n ? `${n}, ${fmtDate(d, today).replace(/^\w+, /, '')}` : fmtDate(d, today) }
export const save = (name: string, text: string | Blob, type = 'text/plain') => { const b = text instanceof Blob ? text : new Blob([text], { type }), f = new File([b], name, { type }); if (navigator.canShare?.({ files: [f] }) && navigator.maxTouchPoints > 1) { void navigator.share({ files: [f] }).catch(() => {}); return } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) }
export const hide = () => data.settings.hideAmounts

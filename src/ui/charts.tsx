import { useRef, useState } from 'react'
import { fmtDate, mon, Y } from '../core/dates'
import { fmt } from '../core/money'
import { cx, hide } from './kit'
const nice = (n: number) => { if (n <= 0) return 100; const p = 10 ** Math.floor(Math.log10(n)), k = n / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p }
const tick = (c: number, cur: string) => hide() ? '•••' : Math.abs(c) >= 1e5 ? `${c < 0 ? '-' : ''}$${+(Math.abs(c) / 1e5).toFixed(1)}K` : fmt(c, cur, false, true)
type M = { month: string; in: number; out: number }
export function MonthBars({ data, cur }: { data: M[]; cur: string }) {
  const [at, setAt] = useState(-1), W = 600, H = 200, L = 54, B = 24, T = 12, top = nice(Math.max(1, ...data.flatMap(d => [d.in, d.out]))), y = (v: number) => T + (H - T - B) * (1 - v / top), w = (W - L) / data.length, bw = Math.min(22, w * .32), h = data[at]
  const bar = (x: number, v: number, c: string) => { if (!v) return null; const t = y(v), r = Math.min(4, H - B - t); return <path className={c} d={`M${x} ${H - B}V${t + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H - B}z`} /> }
  return <figure className="chart"><figcaption className="legend"><span><i className="s1" />Money in</span><span><i className="s2" />Money out</span></figcaption>
    <div className="plot" onMouseLeave={() => setAt(-1)}><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Money in and out by month. ${data.map(d => `${mon(d.month)}: in ${fmt(d.in, cur, hide())}, out ${fmt(d.out, cur, hide())}`).join('. ')}`}>{[0, .5, 1].map(f => <g key={f}><line x1={L} x2={W} y1={y(top * f)} y2={y(top * f)} className="gl" /><text x={L - 8} y={y(top * f) + 4} textAnchor="end">{tick(top * f, cur)}</text></g>)}
      {data.map((d, i) => { const x = L + w * i + w / 2; return <g key={d.month}><rect x={L + w * i} y={0} width={w} height={H} className={cx('hit', at === i && 'on')} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} />{bar(x - bw - 1, d.in, 's1')}{bar(x + 1, d.out, 's2')}<text x={x} y={H - 6} textAnchor="middle">{mon(d.month)}</text></g> })}</svg>
      {h && <div className="tip" style={{ left: `${Math.min(76, Math.max(12, (L + w * (at + .5)) / W * 100))}%` }}><b>{mon(h.month)} {Y(h.month)}</b><span>In {fmt(h.in, cur, hide())}</span><span>Out {fmt(h.out, cur, hide())}</span><span>Left {fmt(h.in - h.out, cur, hide())}</span></div>}</div></figure>
}
export interface Pt { date: string; cents: number; note?: string }
export function Line({ data, cur, days }: { data: Pt[]; cur: string; days: number }) {
  const [at, setAt] = useState(-1), ref = useRef<SVGSVGElement>(null), W = 600, H = 190, L = 58, B = 24, T = 12, R = 10, t0 = Date.parse(data[0].date), v = data.map(d => d.cents), lo0 = Math.min(0, ...v), hi0 = Math.max(100, ...v), hi = nice(hi0), lo = lo0 < 0 ? -nice(-lo0) : 0
  const x = (d: string) => L + (W - L - R) * Math.min(1, (Date.parse(d) - t0) / 864e5 / days), y = (c: number) => T + (H - T - B) * (1 - (c - lo) / (hi - lo)), end = data[data.length - 1]
  const p = data.map((d, i) => i ? `H${x(d.date)}V${y(d.cents)}` : `M${x(d.date)} ${y(d.cents)}`).join('') + `H${W - R}`, low = data.reduce((a, b) => b.cents < a.cents ? b : a)
  const move = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W; let k = 0; data.forEach((d, i) => { if (x(d.date) <= px + 4) k = i }); setAt(k) }
  const h = data[at]
  return <figure className="chart"><div className="plot" onPointerLeave={() => setAt(-1)}><svg ref={ref} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerDown={move} role="img" aria-label={`Estimated balance from ${fmt(data[0].cents, cur, hide())} today to ${fmt(end.cents, cur, hide())}. Lowest point ${fmt(low.cents, cur, hide())} on ${fmtDate(low.date)}.`}>
    {[...new Set([lo, 0, hi / 2, hi])].map(c => <g key={c}><line x1={L} x2={W - R} y1={y(c)} y2={y(c)} className="gl" /><text x={L - 8} y={y(c) + 4} textAnchor="end">{tick(c, cur)}</text></g>)}
    <path d={`${p}V${y(0)}H${x(data[0].date)}z`} className="area" /><path d={p} className="ln" />
    {[0, .5, 1].map(f => <text key={f} x={L + (W - L - R) * f} y={H - 6} textAnchor={f ? f === 1 ? 'end' : 'middle' : 'start'}>{f ? fmtDate(new Date(t0 + 864e5 * days * f).toISOString().slice(0, 10)).replace(/^\w+, /, '') : 'Today'}</text>)}
    {h && <><line x1={x(h.date)} x2={x(h.date)} y1={T} y2={H - B} className="cross" /><circle cx={x(h.date)} cy={y(h.cents)} r={5} className="pt" /></>}</svg>
    {h && <div className="tip" style={{ left: `${Math.min(76, Math.max(14, x(h.date) / W * 100))}%` }}><b>{fmt(h.cents, cur, hide())}</b><span>{fmtDate(h.date)}</span>{h.note && <span>{h.note}</span>}</div>}</div></figure>
}
/** One quantity per row, longest first. The value sits at the end, so no legend is needed. */
export function HBars({ rows, cur }: { rows: { id: string; name: string; cents: number; limit?: number }[]; cur: string }) {
  const top = Math.max(1, ...rows.map(r => Math.max(r.cents, r.limit || 0)))
  return <div className="hb">{rows.map(r => { const over = !!r.limit && r.cents > r.limit; return <div key={r.id} title={`${r.name}: ${fmt(r.cents, cur, hide())}${r.limit ? ` of ${fmt(r.limit, cur, hide())}` : ''}`}><span>{r.name}</span><div className="hb-t"><i className={cx(over && 'over')} style={{ width: `${Math.max(.8, Math.max(0, r.cents) / top * 100)}%` }} />{r.limit ? <em style={{ left: `${r.limit / top * 100}%` }} /> : null}</div><b>{fmt(r.cents, cur, hide())}{r.limit ? <small className={cx(over && 'late')}>{over ? 'Over the ' : 'of '}{fmt(r.limit, cur, hide(), true)}{over ? ' limit' : ''}</small> : null}</b></div> })}</div>
}
export const Meter = ({ v, label }: { v: number; label: string }) => <div className="meter" role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} /></div>

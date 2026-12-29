// Bank file import. Everything here runs on the device. The original file is never uploaded.
import { addDays, addMonths, diff, D, dow, isDate, mk, pad } from './dates'
import { toCents } from './money'
import { hash } from './ics'
import type { ISODate, PaymentRec, Rule, TxnClass } from './types'
export interface Row { date: ISODate; desc: string; cents: number; id: string; cls: TxnClass; account?: string }
export interface Mapping { date: number; desc: number; amount: number; debit: number; credit: number; order: 'mdy' | 'dmy' | 'ymd'; header: boolean; skip: number; flip: boolean }

export function csv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, ''), head = t.slice(0, 5000), sep = [',', ';', '\t'].map(c => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []; let r: string[] = [], f = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true
    else if (c === sep) { r.push(f.trim()); f = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f.trim()); if (r.some(Boolean)) rows.push(r); r = []; f = '' }
    else f += c
  }
  r.push(f.trim()); if (r.some(Boolean)) rows.push(r)
  return rows
}
export function pdate(s: string, order: Mapping['order']): ISODate | null {
  const m = s.trim().match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})/)
  if (!m) { const n = s.match(/^([A-Za-z]{3})[a-z]*[ -](\d{1,2}),?[ -](\d{4})$/); if (!n) return null; const k = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(n[1].toLowerCase()); return k < 0 ? null : mk(+n[3], k / 3 + 1, +n[2]) }
  let [y, a, b] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : order === 'dmy' ? [+m[3], +m[2], +m[1]] : [+m[3], +m[1], +m[2]]
  if (y < 100) y += 2000
  const v = `${y}-${pad(a)}-${pad(b)}`
  return isDate(v) ? v : null
}
export function detect(rows: string[][]): Mapping {
  const isD = (s?: string) => !!s && (!!pdate(s, 'mdy') || !!pdate(s, 'dmy')), isA = (s?: string) => !!s && /\d/.test(s) && !isD(s) && /^[-+$(]?[\s$-]*[\d,]*\.?\d*\)?$/.test(s) && toCents(s) !== null
  let hi = rows.slice(0, 25).findIndex(r => r.some(c => /date/i.test(c)) && r.some(c => /amount|debit|credit|withdraw/i.test(c)))
  const header = hi >= 0
  const first = header ? hi + 1 : Math.max(0, rows.findIndex(r => r.some(isD) && r.some(isA)))
  const body = rows.slice(first, first + 60).filter(r => r.some(isD)), H = header ? rows[hi].map(x => x.toLowerCase()) : []
  const w = Math.max(0, ...body.map(r => r.length)), cols = Array.from({ length: w }, (_, i) => i)
  const rate = (i: number, f: (s?: string) => boolean) => body.filter(r => f(r[i])).length / (body.length || 1)
  const h = (re: RegExp) => H.findIndex(x => re.test(x))
  const best = (f: (i: number) => number, min: number) => { const b = cols.map(i => [i, f(i)] as const).sort((a, b) => b[1] - a[1])[0]; return b && b[1] >= min ? b[0] : -1 }
  const date = [h(/run date|transaction date|posted date|post date/), h(/date/), best(i => rate(i, isD), .5)].find(i => i >= 0 && (!body.length || rate(i, isD) > .4)) ?? -1
  const debit = h(/debit|withdraw/), credit = h(/credit(?! card)|deposit/)
  const amount = debit >= 0 && credit >= 0 ? -1 : [h(/^amount|amount \(|^amount.*\$/), h(/amount/), best(i => i === date ? 0 : rate(i, isA), .6)].find(i => i >= 0) ?? -1
  const desc = [h(/^action$/), h(/description|payee|merchant|^name|memo/), best(i => i === date || i === amount ? 0 : body.reduce((a, r) => a + (/[a-z]{3}/i.test(r[i] || '') ? r[i].length : 0), 0) / (body.length || 1), 3)].find(i => i >= 0) ?? -1
  const parts = body.map(r => (r[date] || '').match(/^(\d{1,4})[/.-](\d{1,2})/)).filter(x => !!x)
  const order: Mapping['order'] = parts.some(p => p[1].length === 4) ? 'ymd' : parts.some(p => +p[1] > 12) && !parts.some(p => +p[2] > 12) ? 'dmy' : 'mdy'
  return { date, desc, amount, debit: amount < 0 ? debit : -1, credit: amount < 0 ? credit : -1, order, header, skip: first, flip: false }
}
export function classify(desc: string, cents: number, inst = ''): TxnClass {
  const d = desc.toLowerCase()
  if (/\b(you bought|you sold|bought|sold|reinvest\w*|dividend|redemption|mutual fund|etf|stock|brokerage|securit(?:y|ies)|core account|spaxx|fdrxx|exchange (?:in|out)|401k|ira contribution)\b/.test(d)) return 'investment'
  if (/\b(refund|reversal|returned|chargeback|merchandise return)\b/.test(d) && cents > 0) return 'refund'
  if (/\b(payment thank you|autopay payment|online payment|card payment|credit card (?:pmt|payment|bill)|crd ?pmt|cardmember serv|epay|e-payment|credit crd)\b/.test(d)) return 'cardpayment'
  if (/\b(transfer|xfer|zelle|venmo|cash ?app|wire|moneyline|electronic funds transfer|eft|to savings|from savings|way2save)\b/.test(d)) return 'transfer'
  if (/fidelity/i.test(inst) && /\b(contribution|conversion|journaled)\b/.test(d)) return 'transfer'
  return cents > 0 ? 'income' : 'expense'
}
const finish = (l: Omit<Row, 'id' | 'cls'>[], inst: string): Row[] => {
  // the count keeps two real identical purchases on one day, while a re-import still matches
  const seen = new Map<string, number>()
  return l.map(r => { const k = [inst, r.account || '', r.date, r.cents, r.desc.toLowerCase().replace(/\s+/g, ' ')].join('|'), n = (seen.get(k) || 0) + 1; seen.set(k, n); return { ...r, id: 'tx:' + hash(k + '|' + n), cls: classify(r.desc, r.cents, inst) } })
}
/** Long digit runs can be account or card numbers, so only the last 4 are kept. */
export const clean = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\b\d(?:[ -]?\d){7,}\b/g, x => '…' + x.replace(/\D/g, '').slice(-4)).replace(/\s+/g, ' ').trim().slice(0, 160)
export function mapRows(rows: string[][], m: Mapping, inst: string): { rows: Row[]; bad: number } {
  let bad = 0; const out: Omit<Row, 'id' | 'cls'>[] = []
  for (const r of rows.slice(m.skip)) {
    const date = pdate(r[m.date] || '', m.order)
    let c: number | null = null
    if (m.amount >= 0) c = toCents(r[m.amount] || '')
    else { const a = toCents(r[m.debit] || ''), b = toCents(r[m.credit] || ''); c = a ? -Math.abs(a) : b ? Math.abs(b) : null }
    if (!date || c === null) { if (r.length > 2) bad++; continue }
    out.push({ date, cents: m.flip ? -c : c, desc: clean(r[m.desc] || 'Transaction') })
  }
  return { rows: finish(out, inst), bad }
}
export function ofx(text: string, inst: string): Row[] {
  const out: Omit<Row, 'id' | 'cls'>[] = [], ids: (string | undefined)[] = []
  const tag = (b: string, t: string) => b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, 'i'))?.[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;|&#39;/g, "'")
  const acct = tag(text, 'ACCTID')?.slice(-4)
  for (const b of text.split(/<(?:STMTTRN|INVBANKTRAN)>/i).slice(1)) {
    const d = tag(b, 'DTPOSTED') || '', c = toCents(tag(b, 'TRNAMT') || ''), date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`
    if (!isDate(date) || c === null) continue
    const n = tag(b, 'NAME') || tag(b, 'PAYEE') || '', memo = tag(b, 'MEMO') || ''
    out.push({ date, cents: c, desc: clean(memo && !n.includes(memo) ? `${n} ${memo}` : n || 'Transaction'), account: acct }); ids.push(tag(b, 'FITID'))
  }
  return finish(out, inst).map((r, i) => ids[i] ? { ...r, id: 'tx:' + hash([inst, acct, ids[i]].join('|')) } : r)
}
/** The same purchase in a CSV and a QFX file has different ids, so also compare day, amount and name. */
export function dupes(rows: Row[], have: { id: string; date: ISODate; cents: number; desc: string; institution: string }[], inst: string): Set<string> {
  const ids = new Set(have.map(h => h.id)), k = (r: { date: string; cents: number; desc: string }) => `${r.date}|${r.cents}|${merchant(r.desc).slice(0, 8)}`, cnt = new Map<string, number>(), out = new Set<string>()
  for (const h of have) if (h.institution === inst) cnt.set(k(h), (cnt.get(k(h)) || 0) + 1)
  for (const r of rows) { const n = cnt.get(k(r)) || 0; if (ids.has(r.id)) { out.add(r.id); if (n) cnt.set(k(r), n - 1) } else if (n) { out.add(r.id); cnt.set(k(r), n - 1) } }
  return out
}
export function merchant(d: string): string {
  return d.toLowerCase().replace(/\b(recurring payment|recurring|purchase|authorized on|authorized|debit card|card|pos|ach|ppd|web|id|ref|bill ?pay|online|payment to|payment|autopay|direct deposit|direct dep|checkcard|sq \*|tst\*|paypal \*|inc|llc|co|corp|com|www|debit|credit|withdrawal|deposit|usa?)\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\b|[#*…]?\w*\d[\w-]*/g, ' ').replace(/[^a-z&+' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(?<=\w{3}.*) (?:a[klrz]|c[aot]|d[ce]|fl|ga|hi|i[adln]|k[sy]|la|m[adeinost]|n[cdehjmvy]|o[hkr]|pa|ri|s[cd]|t[nx]|ut|v[at]|w[aivy])$/, '').split(' ').slice(0, 3).join(' ')
}
export interface Guess { key: string; name: string; cents: number; variable: boolean; rule: Rule; label: string; date: ISODate; kind: PaymentRec['kind']; seen: number; sure: number; ids: string[]; last: ISODate }
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2) }
const SUBW = /netflix|spotify|hulu|disney|prime|openai|chatgpt|claude|anthropic|icloud|apple|youtube|hbo|max|peacock|paramount|audible|dropbox|google|adobe|canva|notion|github|xbox|playstation|gym|fitness|membership/i
/** Finds charges that repeat. These are only suggestions until the user approves them. */
export function recurring(txns: { id: string; date: ISODate; desc: string; cents: number; cls: TxnClass }[], today: ISODate, have: PaymentRec[] = []): Guess[] {
  const g = new Map<string, typeof txns>()
  for (const t of txns) if (t.cls === 'expense' || t.cls === 'income') { const k = (t.cents > 0 ? '+' : '-') + merchant(t.desc); if (k.length < 3) continue; const l = g.get(k); l ? l.push(t) : g.set(k, [t]) }
  const out: Guess[] = []
  for (const [k, all] of g) {
    // one shop can have two plans, so split by clearly different amounts first
    const by = new Map<number, typeof txns>(); for (const t of all) { const l = by.get(t.cents); l ? l.push(t) : by.set(t.cents, [t]) }
    const fixed = [...by.values()].filter(l => l.length >= 3), groups = fixed.length > 1 ? fixed : [all]
    for (const l0 of groups) {
      const l = [...l0].sort((a, b) => a.date < b.date ? -1 : 1), days = [...new Set(l.map(x => x.date))]
      if (days.length < 2) continue
      const gaps = days.slice(1).map((d, i) => diff(days[i], d)), gm = med(gaps), am = med(l.map(x => Math.abs(x.cents)))
      const last = days[days.length - 1], ld = D(last), fits = (a: number, b: number) => gaps.filter(x => x >= a && x <= b).length / gaps.length
      const T: [string, number, number, number, Rule, number][] = [['Weekly', 5, 9, 4, { freq: 'week', byDay: [dow(last)] }, 7], ['Every two weeks', 12, 16, 3, { freq: 'week', interval: 2, byDay: [dow(last)] }, 14], ['Monthly', 26, 35, 2, { freq: 'month' }, 30], ['Every three months', 84, 98, 2, { freq: 'month', interval: 3 }, 91], ['Every six months', 172, 192, 2, { freq: 'month', interval: 6 }, 183], ['Yearly', 350, 380, 2, { freq: 'year' }, 365]]
      const t = T.find(x => gm >= x[1] && gm <= x[2] && fits(x[1], x[2]) >= .7 && days.length >= x[3])
      if (!t) continue
      const spread = Math.max(...l.map(x => Math.abs(Math.abs(x.cents) - am))) / am, vary = spread > .03
      if (spread > (t[0] === 'Monthly' ? .7 : .35) || (days.length < 3 && vary && t[5] < 90)) continue
      if (diff(last, today) > t[5] * 1.6 + 10) continue // it has stopped
      const rule: Rule = { ...t[4] }; let day = ld
      if (rule.freq === 'month') { // weekends push charges later, so the most common early day is closest to the truth
        const c = days.map(D), f = new Map<number, number>(); c.forEach(x => f.set(x, (f.get(x) || 0) + 1))
        const top = [...f].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]; day = top[1] > 1 ? top[0] : Math.min(...c.filter(x => Math.abs(x - med(c)) < 8))
        const wrap = c.filter(x => x >= 28).length, one = c.filter(x => x <= 4).length; if (wrap && one) day = 1
        rule.byMonthDay = [day]
      }
      let nx = rule.freq === 'week' ? addDays(last, t[5]) : rule.freq === 'year' ? addMonths(last, 12) : addMonths(mk(+last.slice(0, 4), +last.slice(5, 7), 1), rule.interval || 1)
      if (rule.freq === 'month') { if (day === 1 && ld >= 28) nx = addMonths(nx, 1); nx = addDays(nx, Math.min(day, new Date(Date.UTC(+nx.slice(0, 4), +nx.slice(5, 7), 0)).getUTCDate()) - 1) }
      while (nx < today) nx = rule.freq === 'week' ? addDays(nx, t[5]) : addMonths(nx, rule.freq === 'year' ? 12 : rule.interval || 1)
      const name = k.slice(1).replace(/\b\w/g, c => c.toUpperCase()).trim(), inc = k[0] === '+'
      if (have.some(p => { const a = p.name.toLowerCase(), b = name.toLowerCase(); return (p.kind === 'income') === inc && (a.includes(b) || b.includes(a) || a.split(' ')[0] === b.split(' ')[0]) && Math.abs(p.cents - am) / am < .5 })) continue
      const amt = vary ? am : Math.abs(l[l.length - 1].cents)
      out.push({ key: k + am, name, cents: amt, variable: vary, rule, label: t[0], date: nx, kind: inc ? 'income' : SUBW.test(k) ? 'subscription' : 'bill', seen: days.length, sure: Math.min(.98, .45 + days.length * .08 + fits(t[1], t[2]) * .2 - (vary ? .15 : 0)), ids: l.map(x => x.id), last })
    }
  }
  return out.sort((a, b) => b.sure - a.sure)
}

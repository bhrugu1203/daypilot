import { addDays, addMonths, diff, eom, som, sow } from './dates'
import { expand, next } from './recur'
import type { Data, ISODate, PaymentRec, PayStatus, PayStatusRec, Rule } from './types'
export interface PayOcc { key: string; pay: PaymentRec; date: ISODate; cents: number; status: PayStatus; est: boolean; rec?: PayStatusRec }
export const psId = (pid: string, date: ISODate) => `ps:${pid}:${date}`
export const priceOn = (p: PaymentRec, date: ISODate) => p.priceDate && p.priceCents !== undefined && date >= p.priceDate ? p.priceCents : p.cents
/** Passing the due date never counts as paid. Only an explicit confirmation does. */
export function payOccs(d: Data, from: ISODate, to: ISODate, today: ISODate, only?: PaymentRec): PayOcc[] {
  const out: PayOcc[] = []
  for (const p of only ? [only] : d.all('payment')) {
    for (const date of expand(p.date, p.rule, from, to, p.exdates)) {
      const rec = d.get(psId(p.id, date)) as PayStatusRec | undefined
      const live = rec && !rec.deleted ? rec : undefined
      if (!live) {
        if (p.state !== 'active' && (!p.stoppedOn || date >= p.stoppedOn)) continue
        if (p.trialEnd && date < p.trialEnd) continue
      }
      let status: PayStatus = live?.status ?? 'upcoming'
      if (!live || ['upcoming', 'scheduled', 'unpaid', 'estimated'].includes(status)) {
        if (date < today) status = p.kind === 'income' || p.auto || live?.status === 'scheduled' ? 'pending' : 'overdue'
        else if (!live) status = p.auto ? 'scheduled' : 'upcoming'
      }
      out.push({ key: `${p.id}|${date}`, pay: p, date, cents: live?.cents ?? priceOn(p, date), status, est: !!p.variable && live?.cents === undefined, rec: live })
    }
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : b.cents - a.cents)
}
export const open = (o: PayOcc) => !['paid', 'skipped', 'cancelled'].includes(o.status)
/** Yearly cost in cents, using whole-number maths until the final rounding. */
export function yearly(cents: number, r?: Rule): number {
  if (!r) return 0
  const n = r.interval || 1, k = r.freq === 'week' ? Math.max(1, r.byDay?.length || 1) : r.freq === 'month' ? Math.max(1, r.byMonthDay?.length || 1) : 1
  const [num, den] = r.freq === 'day' ? [365, 1] : r.freq === 'week' ? [52, 1] : r.freq === 'month' ? [12, 1] : [1, 1]
  return Math.round(cents * num * k / (den * n))
}
export const monthly = (cents: number, r?: Rule) => Math.round(yearly(cents, r) / 12)
export const nextDate = (d: Data, p: PaymentRec, today: ISODate) => {
  for (let from = today, i = 0; i < 24; i++) {
    const n = next(p.date, p.rule, from, p.exdates)
    if (!n) return undefined
    const o = payOccs(d, n, n, today, p)[0]
    if (o && open(o)) return n
    from = addDays(n, 1)
  }
}
const sum = (l: PayOcc[], cur: string) => l.reduce((a, o) => o.pay.currency === cur ? a + o.cents : a, 0)
export function overview(d: Data, today: ISODate) {
  const cur = d.settings.currency, a = som(today), b = eom(today)
  const month = payOccs(d, a, b, today).filter(o => o.status !== 'skipped' && o.status !== 'cancelled')
  const past = payOccs(d, addDays(today, -120), addDays(today, -1), today).filter(open)
  const ahead = payOccs(d, today, addDays(today, 365), today).filter(open)
  const inc = (o: PayOcc) => o.pay.kind === 'income', exp = (o: PayOcc) => !inc(o)
  const payday = ahead.find(inc)?.date
  const upto = (n: number) => ahead.filter(o => exp(o) && diff(today, o.date) < n)
  const beforePay = payday ? ahead.filter(o => exp(o) && o.date < payday) : []
  const subs = d.all('payment').filter(p => p.kind === 'subscription')
  const active = subs.filter(p => p.state === 'active' && p.currency === cur)
  const weekEnd = addDays(sow(today, d.settings.weekStart), 6)
  const others: Record<string, number> = {}
  for (const o of month) if (exp(o) && o.pay.currency !== cur) others[o.pay.currency] = (others[o.pay.currency] || 0) + o.cents
  const cats: Record<string, number> = {}
  for (const o of month) if (exp(o) && o.pay.currency === cur) cats[o.pay.cat || 'cat:bills'] = (cats[o.pay.cat || 'cat:bills'] || 0) + o.cents
  return {
    cur, payday, others, cats, past, ahead,
    incomeExpected: sum(month.filter(inc), cur), incomeConfirmed: sum(month.filter(o => inc(o) && o.status === 'paid'), cur),
    expenses: sum(month.filter(exp), cur), paid: sum(month.filter(o => exp(o) && o.status === 'paid'), cur), remaining: sum(month.filter(o => exp(o) && open(o)), cur),
    beforePay: sum(beforePay, cur), next7: sum(upto(7), cur), next30: sum(upto(30), cur), largest: [...upto(60)].sort((x, y) => y.cents - x.cents).slice(0, 3),
    subMonthly: active.reduce((s, p) => s + monthly(priceOn(p, today), p.rule), 0), subYearly: active.reduce((s, p) => s + yearly(priceOn(p, today), p.rule), 0),
    subThisMonth: sum(month.filter(o => o.pay.kind === 'subscription'), cur), subThisWeek: sum(ahead.filter(o => o.pay.kind === 'subscription' && o.date <= weekEnd), cur),
    subBeforePay: sum(beforePay.filter(o => o.pay.kind === 'subscription'), cur),
    savings: active.filter(p => p.keep === 'cancel').reduce((s, p) => s + yearly(priceOn(p, today), p.rule), 0),
    recurring: d.all('payment').filter(p => p.kind !== 'income' && p.state === 'active' && p.currency === cur).reduce((s, p) => s + monthly(priceOn(p, today), p.rule), 0),
    left: sum(month.filter(inc), cur) - sum(month.filter(exp), cur),
  }
}
/** Estimated balance after every scheduled item, starting from the balance the user typed in. */
export function project(d: Data, today: ISODate, to: ISODate): { date: ISODate; cents: number; occ?: PayOcc }[] {
  const s = d.settings
  if (s.startCents === undefined || !s.startDate) return []
  let bal = s.startCents
  const out: { date: ISODate; cents: number; occ?: PayOcc }[] = []
  for (const o of payOccs(d, s.startDate, to, today)) {
    if (o.pay.currency !== s.currency || o.status === 'skipped' || o.status === 'cancelled') continue
    bal += o.pay.kind === 'income' ? o.cents : -o.cents
    out.push({ date: o.date < today ? today : o.date, cents: bal, occ: o })
  }
  return [{ date: today, cents: out.filter(x => x.occ!.date < today).at(-1)?.cents ?? s.startCents }, ...out.filter(x => x.occ!.date >= today)]
}
export const months = (d: Data, today: ISODate, n: number) => Array.from({ length: n }, (_, i) => {
  const a = addMonths(som(today), i), l = payOccs(d, a, eom(a), today).filter(o => o.pay.currency === d.settings.currency && o.status !== 'skipped' && o.status !== 'cancelled')
  return { month: a, out: l.filter(o => o.pay.kind !== 'income').reduce((s, o) => s + o.cents, 0), in: l.filter(o => o.pay.kind === 'income').reduce((s, o) => s + o.cents, 0) }
})

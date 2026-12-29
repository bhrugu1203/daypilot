// Links imported bank transactions to the bills you already track, so nothing is counted twice.
import { diff } from './dates'
import { open, type PayOcc } from './pay'
import { merchant } from './txn'
import type { TxnRec } from './types'
const words = (s: string) => merchant(s).split(' ').filter(w => w.length > 2)
export function matches(txns: TxnRec[], occs: PayOcc[]): { txn: TxnRec; occ: PayOcc }[] {
  const out: { txn: TxnRec; occ: PayOcc }[] = [], used = new Set<string>()
  for (const o of occs) {
    const inc = o.pay.kind === 'income', names = [...words(o.pay.name), ...words(o.pay.payee || '')]
    const c = txns.filter(t => {
      if (used.has(t.id) || (inc ? t.cents <= 0 : t.cents >= 0) || Math.abs(diff(o.date, t.date)) > 6) return false
      const gap = Math.abs(Math.abs(t.cents) - o.cents) / Math.max(1, o.cents), named = words(t.desc).some(w => names.includes(w))
      return named ? gap <= (o.pay.variable ? .6 : .15) : gap === 0 && o.cents >= 2000
    }).sort((a, b) => Math.abs(Math.abs(a.cents) - o.cents) - Math.abs(Math.abs(b.cents) - o.cents) || Math.abs(diff(o.date, a.date)) - Math.abs(diff(o.date, b.date)))[0]
    if (c) { used.add(c.id); out.push({ txn: c, occ: o }) }
  }
  return out
}
/** Spending per category: tracked payments plus imported purchases that are not one of those payments. */
export function spending(txns: TxnRec[], occs: PayOcc[], cur: string): Record<string, number> {
  const taken = new Set(matches(txns, occs).map(m => m.txn.id)), out: Record<string, number> = {}
  for (const o of occs) { if (o.rec?.txnId) taken.add(o.rec.txnId); if (o.pay.kind !== 'income' && o.pay.currency === cur && o.status !== 'skipped' && o.status !== 'cancelled') out[o.pay.cat || 'cat:bills'] = (out[o.pay.cat || 'cat:bills'] || 0) + o.cents }
  for (const t of txns) if (!taken.has(t.id) && (t.cls === 'expense' || t.cls === 'refund')) out[t.cat || 'cat:other'] = (out[t.cat || 'cat:other'] || 0) - t.cents
  return out
}
export const toConfirm = (txns: TxnRec[], occs: PayOcc[]) => matches(txns, occs).filter(m => open(m.occ))

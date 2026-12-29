// Money is always whole cents, never a decimal number.
export function toCents(s: string | number): number | null {
  const t = String(s).trim(), neg = /^\(.*\)$/.test(t) || /^[^\d]*-/.test(t) || /-$/.test(t)
  const m = t.replace(/[()$€£,\s+-]/g, '').match(/^(\d*)(?:\.(\d*))?$/)
  if (!m || (!m[1] && !m[2])) return null
  const f = ((m[2] || '') + '000').slice(0, 3)
  const c = Number(m[1] || 0) * 100 + Number(f.slice(0, 2)) + (Number(f[2]) >= 5 ? 1 : 0)
  return Number.isSafeInteger(c) ? (neg ? -c : c) : null
}
export function fmt(cents: number, currency = 'USD', hide = false, round = false) {
  if (hide) return '•••'
  const a = Math.abs(cents), whole = Math.floor(a / 100).toLocaleString('en-US'), sym = ({ USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$', INR: '₹' } as Record<string, string>)[currency] ?? currency + ' '
  return (cents < 0 ? '−' : '') + sym + whole + (round || a % 100 === 0 ? '' : '.' + String(a % 100).padStart(2, '0'))
}

import { addDays, dow, mk, dn, ds, dim } from './dates'
import type { ISODate } from './types'
const nth = (y: number, m: number, n: number, wd: number) => mk(y, m, 1 + ((wd - dow(mk(y, m, 1)) + 7) % 7) + (n - 1) * 7)
const last = (y: number, m: number, wd: number) => { const e = mk(y, m, dim(y, m)); return ds(dn(e) - ((dow(e) - wd + 7) % 7)) }
export function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const t = h + l - 7 * m + 114
  return mk(y, Math.floor(t / 31), t % 31 + 1)
}
export interface Holiday { date: ISODate; name: string; federal: boolean }
const cache = new Map<number, Holiday[]>()
export function holidays(y: number): Holiday[] {
  let r = cache.get(y)
  if (r) return r
  const F = (date: ISODate, name: string) => ({ date, name, federal: true }), O = (date: ISODate, name: string) => ({ date, name, federal: false }), e = easter(y)
  r = [F(mk(y, 1, 1), "New Year's Day"), F(nth(y, 1, 3, 1), 'Martin Luther King Jr. Day'), F(nth(y, 2, 3, 1), "Presidents' Day"), F(last(y, 5, 1), 'Memorial Day'),
    ...(y >= 2021 ? [F(mk(y, 6, 19), 'Juneteenth')] : []), F(mk(y, 7, 4), 'Independence Day'), F(nth(y, 9, 1, 1), 'Labor Day'), F(nth(y, 10, 2, 1), 'Columbus Day'),
    F(mk(y, 11, 11), 'Veterans Day'), F(nth(y, 11, 4, 4), 'Thanksgiving'), F(mk(y, 12, 25), 'Christmas Day'),
    O(mk(y, 2, 14), "Valentine's Day"), O(mk(y, 3, 17), "St. Patrick's Day"), O(addDays(e, -2), 'Good Friday'), O(e, 'Easter Sunday'), O(nth(y, 5, 2, 0), "Mother's Day"),
    O(nth(y, 6, 3, 0), "Father's Day"), O(mk(y, 10, 31), 'Halloween'), O(addDays(nth(y, 11, 4, 4), 1), 'Black Friday'), O(mk(y, 12, 24), 'Christmas Eve'), O(mk(y, 12, 31), "New Year's Eve"),
    O(nth(y, 3, 2, 0), 'Daylight saving starts'), O(nth(y, 11, 1, 0), 'Daylight saving ends')]
  cache.set(y, r)
  return r
}

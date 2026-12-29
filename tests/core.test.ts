import { describe, expect, it } from 'vitest'
import { parse, type Parsed } from '../src/core/parse'
import { expand, next } from '../src/core/recur'
import { fmt, toCents } from '../src/core/money'
import { instant, local } from '../src/core/dates'
import { yearly, monthly, payOccs, overview, psId, project } from '../src/core/pay'
import { items, byDay, conflicts, eventItems } from '../src/core/items'
import { free, plan, findTime } from '../src/core/plan'
import { reminders, briefing } from '../src/core/remind'
import { insights } from '../src/core/insights'
import { toIcs, fromIcs } from '../src/core/ics'
import { csv, detect, mapRows, ofx, recurring, dupes } from '../src/core/txn'
import { defaults, CATS } from '../src/core/defaults'
import { holidays } from '../src/core/holidays'
import type { Data, EventRec, PaymentRec, TaskRec } from '../src/core/types'

const NY = 'America/New_York', T = { date: '2026-12-29', min: 600 } // a Tuesday, 10 AM
const p = (s: string, now = T) => parse(s, now)
export const data = (recs: any[] = [], set = {}): Data => {
  const m = new Map<string, any>([...CATS, ...recs].map(r => [r.id!, { created: 0, updated: 0, ...r }]))
  return { all: (t: string) => [...m.values()].filter(r => r.type === t && !r.deleted), get: (id: string) => m.get(id), settings: { ...defaults(), tz: NY, ...set } } as Data
}
const ev = (o: Partial<EventRec>): EventRec => ({ id: 'e1', type: 'event', title: 'E', date: '2027-01-04', endDate: o.date || '2027-01-04', created: 0, updated: 0, ...o } as EventRec)
const pay = (o: Partial<PaymentRec>): PaymentRec => ({ id: 'p1', type: 'payment', kind: 'bill', name: 'Rent', cents: 120000, currency: 'USD', date: '2027-01-01', state: 'active', created: 0, updated: 0, ...o } as PaymentRec)
const task = (o: Partial<TaskRec>): TaskRec => ({ id: 't1', type: 'task', title: 'T', created: 0, updated: 0, ...o } as TaskRec)

describe('typed entries from the specification', () => {
  const cases: [string, Partial<Parsed>][] = [
    ['Gym tomorrow at 6pm', { kind: 'event', title: 'Gym', date: '2026-12-30', start: '18:00', cat: 'cat:gym' }],
    ['Dentist next Friday at 2pm', { kind: 'event', title: 'Dentist', date: '2027-01-08', alt: '2027-01-01', start: '14:00' }],
    ['Work every Monday to Friday from 9am to 5pm', { kind: 'event', title: 'Work', rule: { freq: 'week', byDay: [1, 2, 3, 4, 5] }, start: '09:00', end: '17:00' }],
    ['Holiday from July 10 to July 20', { kind: 'event', title: 'Holiday', date: '2027-07-10', endDate: '2027-07-20' }],
    ['Pay rent $1200 on the first of every month', { kind: 'bill', title: 'Rent', cents: 120000, date: '2027-01-01', rule: { freq: 'month', byMonthDay: [1] }, cat: 'cat:housing' }],
    ['Netflix charges me $16.99 on the 15th', { kind: 'subscription', title: 'Netflix', cents: 1699, date: '2027-01-15', rule: { freq: 'month', byMonthDay: [15] } }],
    ['Remind me to cancel Amazon Prime next Friday', { kind: 'reminder', title: 'Cancel Amazon Prime', date: '2027-01-08' }],
    ['Paid $1,800 every other Friday', { kind: 'income', title: 'Paycheck', cents: 180000, rule: { freq: 'week', interval: 2, byDay: [5] } }],
    ['I get paid $1500 every other Thursday', { kind: 'income', title: 'Paycheck', cents: 150000, date: '2026-12-31', rule: { freq: 'week', interval: 2, byDay: [4] } }],
    ['Gym Monday Wednesday and Friday at 6pm', { kind: 'event', title: 'Gym', date: '2026-12-30', start: '18:00', rule: { freq: 'week', byDay: [1, 3, 5] } }],
    ['Study for 2 hours every Saturday', { kind: 'task', title: 'Study', dur: 120, date: '2027-01-02', rule: { freq: 'week', byDay: [6] } }],
    ['Dinner with friends in 3 weeks at 7pm', { kind: 'event', title: 'Dinner with friends', date: '2027-01-19', start: '19:00' }],
    ["Mom's birthday every year on March 15", { kind: 'important', title: "Mom's birthday", date: '2027-03-15', rule: { freq: 'year' } }],
    ['Remind me to get my car serviced in 6 months', { kind: 'reminder', title: 'Get my car serviced', date: '2027-06-29' }],
    ['My passport expires on September 20, 2029', { kind: 'important', title: 'Passport expires', date: '2029-09-20' }],
    ['I need to study for 10 hours this week', { kind: 'task', title: 'Study', dur: 600, by: '2027-01-03' }],
    ['Find me 2 hours to finish my assignment before Friday', { kind: 'find', title: 'Finish my assignment', dur: 120, by: '2026-12-31' }],
    ['Remind me to buy groceries this weekend', { kind: 'reminder', title: 'Buy groceries', date: '2027-01-02' }],
    ['My phone bill is $55 on the 20th of every month', { kind: 'bill', title: 'Phone bill', cents: 5500, date: '2027-01-20', rule: { freq: 'month', byMonthDay: [20] } }],
  ]
  for (const [s, want] of cases) it(s, () => expect(p(s)).toMatchObject(want))
})
describe('more ways people type', () => {
  const cases: [string, Partial<Parsed>][] = [
    ['Buy milk', { kind: 'task', title: 'Buy milk' }], ['Essay due Friday', { kind: 'deadline', title: 'Essay', by: '2027-01-01' }],
    ['Lunch with Sam 1/5 at noon', { kind: 'event', title: 'Lunch with Sam', date: '2027-01-05', start: '12:00' }], ['Team meeting 9-10:30am tomorrow', { kind: 'event', start: '09:00', end: '10:30', date: '2026-12-30' }],
    ['Dinner 6-8pm Saturday', { kind: 'event', title: 'Dinner', start: '18:00', end: '20:00', date: '2027-01-02' }], ['Drink water every day', { kind: 'habit', title: 'Drink water', rule: { freq: 'day' } }],
    ['Read 3 times a week', { kind: 'habit', title: 'Read', perWeek: 3 }], ['Book club first Monday of every month at 7pm', { kind: 'event', title: 'Book club', date: '2027-01-04', rule: { freq: 'month', nth: { n: 1, dow: 1 } } }],
    ['Car insurance $480 every 6 months', { kind: 'bill', title: 'Car insurance', cents: 48000, rule: { freq: 'month', interval: 6 } }], ['Free trial of Hulu ends January 12', { kind: 'subscription', trialEnd: '2027-01-12' }],
    ['Call mom tonight', { kind: 'event', date: '2026-12-29', start: '19:00' }], ['Yoga at 7', { kind: 'event', start: '19:00' }], ['Paycheck $2,100.50 on the 1st and 15th of every month', { kind: 'income', cents: 210050, rule: { freq: 'month', byMonthDay: [1, 15] } }],
    ['Doctor appointment January 14 at 9:15 am at City Clinic', { kind: 'event', title: 'Doctor appointment', location: 'City Clinic', start: '09:15', date: '2027-01-14' }],
    ['Flight 11pm to 2am tomorrow', { kind: 'event', start: '23:00', end: '02:00' }], ['Trip to Mexico March 3-9', { kind: 'event', title: 'Trip to Mexico', date: '2027-03-03', endDate: '2027-03-09' }],
    ['Work every weekday from 9 to 5 until June 30', { kind: 'event', start: '09:00', end: '17:00', rule: { freq: 'week', byDay: [1, 2, 3, 4, 5], until: '2027-06-30' } }],
  ]
  for (const [s, want] of cases) it(s, () => expect(p(s)).toMatchObject(want))
  it('never throws and always keeps the text', () => { for (const s of ['', '???', '$', 'at', '99/99/9999', 'every', '1', '🎉', 'a'.repeat(2000), 'due', 'from to', '$$$ on on on']) { const r = p(s); expect(r.text).toBe(s.trim()) } })
})
describe('repeats', () => {
  it('keeps month-end dates on the last valid day', () => expect(expand('2027-01-31', { freq: 'month' }, '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']))
  it('can skip short months', () => expect(expand('2027-01-31', { freq: 'month', short: 'skip' }, '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']))
  it('handles Feb 29 birthdays', () => expect(expand('2024-02-29', { freq: 'year' }, '2024-01-01', '2028-12-31')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']))
  it('first Monday and last Friday', () => { expect(expand('2027-01-01', { freq: 'month', nth: { n: 1, dow: 1 } }, '2027-01-01', '2027-03-31')).toEqual(['2027-01-04', '2027-02-01', '2027-03-01']); expect(expand('2027-01-01', { freq: 'month', nth: { n: -1, dow: 5 } }, '2027-01-01', '2027-02-28')).toEqual(['2027-01-29', '2027-02-26']) })
  it('last day of the month', () => expect(expand('2028-01-31', { freq: 'month', byMonthDay: [-1] }, '2028-01-01', '2028-03-31')).toEqual(['2028-01-31', '2028-02-29', '2028-03-31']))
  it('every other week stays aligned years later', () => { const l = expand('2026-12-31', { freq: 'week', interval: 2, byDay: [4] }, '2030-01-01', '2030-02-01'); expect(l.length).toBe(2); for (const d of l) expect((Date.parse(d) - Date.parse('2026-12-31')) / 864e5 % 14).toBe(0) })
  it('counts, ends and exceptions', () => { expect(expand('2027-01-01', { freq: 'day', count: 3 }, '2026-01-01', '2028-01-01')).toHaveLength(3); expect(expand('2027-01-01', { freq: 'day', until: '2027-01-04' }, '2027-01-01', '2028-01-01', ['2027-01-02'])).toEqual(['2027-01-01', '2027-01-03', '2027-01-04']) })
  it('crosses a year and makes no duplicates', () => { const l = expand('2026-12-28', { freq: 'week', byDay: [1, 5] }, '2026-12-28', '2027-01-15'); expect(l).toEqual(['2026-12-28', '2027-01-01', '2027-01-04', '2027-01-08', '2027-01-11', '2027-01-15']); expect(new Set(l).size).toBe(l.length) })
  it('finds the next date', () => expect(next('2027-01-15', { freq: 'month', byMonthDay: [15] }, '2027-02-16')).toBe('2027-03-15'))
})
describe('clock changes and timezones', () => {
  it('9 AM stays 9 AM across daylight saving', () => { for (const d of ['2027-03-13', '2027-03-14', '2027-03-15', '2027-11-07', '2027-11-08']) expect(local(instant(d, 540, NY), NY)).toEqual({ date: d, min: 540 }) })
  it('moves a fixed-timezone event when travelling', () => { const i = eventItems(ev({ date: '2027-01-04', start: '22:00', end: '23:00', tz: NY }), '2027-01-04', '2027-01-06', 'Europe/London')[0]; expect([i.date, i.s]).toEqual(['2027-01-05', 180]) })
  it('skipped hour resolves to a real time', () => expect(local(instant('2027-03-14', 150, NY), NY).date).toBe('2027-03-14'))
})
describe('calendar', () => {
  it('overnight and multi-day', () => { const d = data([ev({ start: '22:00', end: '06:00' }), ev({ id: 'e2', date: '2027-01-04', endDate: '2027-01-07', allDay: true })]); const m = byDay(items(d, '2027-01-04', '2027-01-08', '2027-01-04', NY), '2027-01-04', '2027-01-08'); expect(m.get('2027-01-05')!.length).toBe(2); expect(m.get('2027-01-07')!.length).toBe(1); expect(m.get('2027-01-08')).toBeUndefined() })
  it('edits, moves and skips one repeat only', () => { const l = eventItems(ev({ rule: { freq: 'week' }, start: '09:00', end: '10:00', exdates: ['2027-01-18'], overrides: { '2027-01-11': { date: '2027-01-12', start: '15:00', end: '16:00' } } }), '2027-01-04', '2027-01-26', NY); expect(l.map(i => [i.date, i.s])).toEqual([['2027-01-04', 540], ['2027-01-12', 900], ['2027-01-25', 540]].sort()) })
  it('warns about overlaps but not back-to-back', () => { const mk = (id: string, s: string, e: string) => ev({ id, start: s, end: e }); const c = (a: any[]) => conflicts(items(data(a), '2027-01-04', '2027-01-04', '2027-01-04', NY), '2027-01-04').length; expect(c([mk('a', '09:00', '10:00'), mk('b', '10:00', '11:00')])).toBe(0); expect(c([mk('a', '09:00', '10:30'), mk('b', '10:00', '11:00')])).toBe(1) })
  it('holidays', () => { const h = holidays(2027); const f = (n: string) => h.find(x => x.name === n)!.date; expect(f('Thanksgiving')).toBe('2027-11-25'); expect(f('Memorial Day')).toBe('2027-05-31'); expect(f('Easter Sunday')).toBe('2027-03-28') })
})
describe('money', () => {
  it('exact cents', () => { expect(toCents('$1,234.56')).toBe(123456); expect(toCents('(45.10)')).toBe(-4510); expect(toCents('0.1')! + toCents('0.2')!).toBe(30); expect(toCents('19.999')).not.toBe(1999.9); expect(toCents('abc')).toBeNull(); expect(fmt(1699, 'USD')).toBe('$16.99'); expect(fmt(1699, 'USD', true)).not.toMatch(/\d/) })
  it('monthly equivalents', () => { expect(yearly(1699, { freq: 'month' })).toBe(20388); expect(monthly(13900, { freq: 'year' })).toBe(1158); expect(yearly(1000, { freq: 'week', interval: 2 })).toBe(26000); expect(yearly(1000, { freq: 'month', byMonthDay: [1, 15] })).toBe(24000) })
  it('never assumes a payment was made', () => { const d = data([pay({ date: '2026-12-01', rule: { freq: 'month', byMonthDay: [1] } }), pay({ id: 'p2', name: 'N', kind: 'subscription', auto: true, date: '2026-12-05', rule: { freq: 'month' } })]); const o = payOccs(d, '2026-12-01', '2027-01-31', '2026-12-29'); expect(o.map(x => x.status)).toEqual(['overdue', 'pending', 'upcoming', 'scheduled']) })
  it('marking one paid leaves the next one open', () => { const d = data([pay({ date: '2026-12-01', rule: { freq: 'month' } }), { id: psId('p1', '2026-12-01'), type: 'paystatus', pid: 'p1', date: '2026-12-01', status: 'paid', cents: 121000 } as any]); expect(payOccs(d, '2026-12-01', '2027-01-31', '2026-12-29').map(x => [x.status, x.cents])).toEqual([['paid', 121000], ['upcoming', 120000]]) })
  it('totals keep currencies apart', () => { const d = data([pay({ date: '2026-12-30' }), pay({ id: 'x', cents: 5000, currency: 'EUR', date: '2026-12-30' }), pay({ id: 'i', kind: 'income', cents: 150000, date: '2026-12-31' })]); const o = overview(d, '2026-12-29'); expect(o.expenses).toBe(120000); expect(o.others).toEqual({ EUR: 5000 }); expect(o.left).toBe(30000); expect(o.payday).toBe('2026-12-31'); expect(o.beforePay).toBe(120000) })
  it('estimated balance', () => { const d = data([pay({}), pay({ id: 'i', kind: 'income', cents: 150000, date: '2027-01-03' })], { startCents: 100000, startDate: '2026-12-29' }); expect(project(d, '2026-12-29', '2027-01-31').map(x => x.cents)).toEqual([100000, -20000, 130000]) })
  it('paused subscriptions stop and free trials wait', () => { const d = data([pay({ kind: 'subscription', state: 'paused', stoppedOn: '2027-01-10', rule: { freq: 'month' } }), pay({ id: 'tr', trialEnd: '2027-02-01', rule: { freq: 'month' } })]); const o = payOccs(d, '2027-01-01', '2027-03-31', '2026-12-29'); expect(o.map(x => x.pay.id + x.date)).toEqual(['p12027-01-01', 'tr2027-02-01', 'tr2027-03-01']) })
})
describe('planning', () => {
  const d = data([ev({ start: '09:00', end: '12:00' })], { buffer: 0 })
  const l = items(d, '2027-01-04', '2027-01-10', '2027-01-04', NY)
  it('free time', () => expect(free(l, '2027-01-04', d.settings).map(x => [x.s, x.e])).toEqual([[420, 540], [720, 1380]]))
  it('fits tasks around appointments and never overlaps', () => { const r = plan([task({ est: 180, due: '2027-01-05' }), task({ id: 't2', est: 60 }), task({ id: 't3', est: 90, priority: 3 })], l, d.settings, '2027-01-04', 480, 7); expect(r.left).toEqual([]); const s = r.items; for (const a of s) { expect(a.date === '2027-01-04' && a.s < 720 && a.e > 540).toBe(false); for (const b of s) if (a !== b && a.date === b.date) expect(a.e <= b.s || b.e <= a.s).toBe(true); if (a.taskId === 't1') expect(a.date <= '2027-01-05').toBe(true) } })
  it('says when it cannot fit', () => expect(plan([task({ est: 6000, due: '2027-01-04' })], l, d.settings, '2027-01-04', 480, 1).left[0].missing).toBeGreaterThan(0))
  it('finds a slot before a deadline', () => { const r = findTime(l, d.settings, '2027-01-04', 480, 120, '2027-01-06'); expect(r.length).toBeGreaterThan(1); expect(r.every(x => x.e - x.s === 120 && x.date <= '2027-01-06')).toBe(true) })
})
describe('reminders', () => {
  const now = instant('2026-12-29', 600, NY), only = { morning: { on: false }, evening: { on: false }, weekly: { on: false }, monthly: { on: false } }
  const R = (recs: any[], set = {}) => reminders(data(recs, { ...only, ...set }), now)
  const at = (r: { fire: number }) => { const l = local(r.fire, NY); return `${l.date} ${l.min}` }
  it('rent 7, 3 and 1 days before, the morning of, then overdue', () => expect(R([pay({ date: '2027-01-15', reminders: [{ d: 7, t: '09:00' }, { d: 3, t: '09:00' }, { d: 1, t: '09:00' }, { d: 0, t: '09:00' }] })]).map(at)).toEqual(['2027-01-08 540', '2027-01-12 540', '2027-01-14 540', '2027-01-15 540', '2027-01-16 540', '2027-01-18 540']))
  it('paid means silent', () => expect(R([pay({ date: '2027-01-15' }), { id: psId('p1', '2027-01-15'), type: 'paystatus', pid: 'p1', date: '2027-01-15', status: 'paid' }])).toEqual([]))
  it('deleting or editing changes the list', () => { expect(R([ev({ start: '14:00', deleted: 1 })])).toEqual([]); expect(R([ev({ start: '14:00', end: '15:00', reminders: [{ m: 60 }] })]).map(at)).toEqual(['2027-01-04 780']); expect(R([ev({ start: '15:00', end: '16:00', reminders: [{ m: 60 }] })]).map(at)).toEqual(['2027-01-04 840']) })
  it('quiet hours hold reminders until morning, exact times still ring', () => { expect(R([ev({ date: '2027-01-04', start: '08:00', reminders: [{ m: 540 }] })]).map(at)).toEqual(['2027-01-04 420']); expect(R([ev({ start: '06:00', reminders: [{ m: 0 }] })]).map(at)).toEqual(['2027-01-04 360']) })
  it('snooze replaces the original', () => { const e = ev({ start: '14:00', reminders: [{ m: 60 }] }), k = 'e1|2027-01-04|m60', u = now + 6e5; const r = R([e, { id: 'rs', type: 'remstate', key: k, status: 'snoozed', until: u }]); expect(r.map(x => x.fire)).toEqual([u]); expect(R([e, { id: 'rs', type: 'remstate', key: k, status: 'dismissed' }])).toEqual([]) })
  it('hides money unless allowed', () => { expect(JSON.stringify(R([pay({ date: '2027-01-15' })]))).not.toContain('1,200'); expect(JSON.stringify(R([pay({ date: '2027-01-15' })], { hideMoneyPush: false }))).toContain('1,200'); const s = JSON.stringify(R([pay({ date: '2027-01-15' }), ev({ title: 'Secret', start: '14:00' })], { hideTitles: true })); expect(s).not.toContain('Rent'); expect(s).not.toContain('Secret') })
  it('unique keys, and months ahead', () => { const r = R([ev({ date: '2027-01-04', start: '14:00', rule: { freq: 'week' } }), pay({ rule: { freq: 'month' } }), { id: 'a', type: 'admin', title: 'Passport', kind: 'expires', date: '2027-11-01', reminders: [{ d: 180, t: '09:00' }] }]); expect(new Set(r.map(x => x.key)).size).toBe(r.length); expect(r.some(x => x.ref === 'a' && x.fire > now + 100 * 864e5)).toBe(true) })
  it('briefings', () => { const d = data([ev({ date: '2026-12-30', title: 'Dentist', start: '10:00' }), pay({ name: 'Rent', date: '2026-12-31' })]); expect(briefing(d, 'evening', '2026-12-29').short).toContain('Dentist at 10'); expect(reminders(d, now).filter(r => r.kind === 'brief').length).toBeGreaterThan(20) })
})
describe('things you should know', () => {
  it('surfaces what matters', () => { const t = insights(data([pay({ name: 'Rent', date: '2027-01-01' }), pay({ id: 'n', kind: 'subscription', name: 'Netflix', cents: 1699, date: '2026-12-30' }), ev({ id: 'd', title: 'Dentist', date: '2026-12-30', start: '10:00' }), task({ title: 'Essay', due: '2026-12-28' }), { id: 'a', type: 'admin', title: 'Passport', kind: 'expires', date: '2027-02-20' } as any]), '2026-12-29', 600, NY).map(i => i.text); for (const w of ['Rent is due', 'Netflix renews tomorrow', 'Dentist is tomorrow at 10', 'Essay is overdue', 'Passport expires', 'free this afternoon']) expect(t.join('\n')).toContain(w) })
})
describe('calendar files', () => {
  it('round trip', () => { const e = [ev({ title: 'A, b; c\nd', start: '09:00', end: '10:00', rule: { freq: 'week', byDay: [1, 3], until: '2027-03-01' }, exdates: ['2027-01-06'], overrides: { '2027-01-11': { start: '11:00', end: '12:00' } }, location: 'Here' }), ev({ id: 'e2', allDay: true, date: '2027-07-10', endDate: '2027-07-20', title: 'x'.repeat(200) + 'é' })]; const s = toIcs(e, [], NY); for (const l of s.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75); const r = fromIcs(s, NY).events; expect(r[0]).toMatchObject({ title: 'A, b; c\nd', start: '09:00', end: '10:00', tz: NY, rule: { freq: 'week', byDay: [1, 3], until: '2027-03-01' }, exdates: ['2027-01-06'], location: 'Here' }); expect(r[0].overrides!['2027-01-11']).toMatchObject({ start: '11:00' }); expect(r[1]).toMatchObject({ date: '2027-07-10', endDate: '2027-07-20' }) })
  it('has no alerts', () => expect(toIcs([ev({ start: '09:00' })], [], NY)).not.toContain('VALARM'))
  it('rejects other files', () => expect(() => fromIcs('hello', NY)).toThrow())
})
describe('bank files', () => {
  const wf = '"12/01/2026","-1200.00","*","","ZELLE TO LANDLORD"\n"12/15/2026","-16.99","*","","NETFLIX.COM 123456789012 CA"\n"11/15/2026","-16.99","*","","NETFLIX.COM CA"\n"10/15/2026","-16.99","*","","NETFLIX.COM CA"\n"12/10/2026","1500.00","*","","ACME INC DIRECT DEP"\n"12/16/2026","-5.25","*","","COFFEE SHOP"\n"12/16/2026","-5.25","*","","COFFEE SHOP"\n'
  it('Wells Fargo CSV without headings', () => { const r = csv(wf), m = detect(r), { rows, bad } = mapRows(r, m, 'Wells Fargo'); expect(bad).toBe(0); expect(rows).toHaveLength(7); expect(rows[0]).toMatchObject({ date: '2026-12-01', cents: -120000, cls: 'transfer' }); expect(rows[1].desc).not.toContain('123456789012'); expect(new Set(rows.map(x => x.id)).size).toBe(7) })
  it('finds duplicates when imported again', () => { const { rows } = mapRows(csv(wf), detect(csv(wf)), 'Wells Fargo'); expect(dupes(rows, rows.map(x => ({ ...x, institution: 'Wells Fargo' })), 'Wells Fargo').size).toBe(7) })
  it('Fidelity CSV with headings', () => { const r = csv('\n\nRun Date,Action,Symbol,Description,Type,Quantity,Price ($),Amount ($),Settlement Date\n12/03/2026,YOU BOUGHT FIDELITY 500 INDEX,FXAIX,FIDELITY 500 INDEX,Cash,2,200.00,-400.00,12/04/2026\n12/05/2026,DIRECT DEBIT NETFLIX,,No Description,Cash,,,-16.99,\n'); const m = detect(r); const { rows } = mapRows(r, m, 'Fidelity'); expect(rows.map(x => x.cents)).toEqual([-40000, -1699]); expect(rows[0].cls).toBe('investment') })
  it('separate debit and credit columns, day first', () => { const r = csv('Date;Description;Debit;Credit\n25/12/2026;Shop;12,50;\n'.replace('12,50', '12.50')); const x = mapRows(r, detect(r), 'X').rows[0]; expect(x).toMatchObject({ date: '2026-12-25', cents: -1250 }) })
  it('QFX', () => { const r = ofx('<OFX><ACCTID>123456789<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261215120000<TRNAMT>-16.99<FITID>A1<NAME>NETFLIX.COM</STMTTRN><STMTTRN><DTPOSTED>20261216<TRNAMT>20.00<FITID>A2<NAME>REFUND SHOP</STMTTRN></OFX>', 'WF'); expect(r).toHaveLength(2); expect(r[0]).toMatchObject({ date: '2026-12-15', cents: -1699, account: '6789' }); expect(r[1].cls).toBe('refund') })
  it('suggests repeating charges only', () => { const { rows } = mapRows(csv(wf), detect(csv(wf)), 'Wells Fargo'); const g = recurring(rows, '2026-12-29'); expect(g).toHaveLength(1); expect(g[0]).toMatchObject({ name: 'Netflix', cents: 1699, label: 'Monthly', kind: 'subscription', date: '2027-01-15' }) })
  it('weekend shifts and changing amounts', () => { const mk = (date: string, cents: number) => ({ id: date, date, desc: 'CITY POWER AND LIGHT', cents, cls: 'expense' as const }); const g = recurring([mk('2026-08-03', -8100), mk('2026-09-01', -9200), mk('2026-10-01', -7000), mk('2026-11-02', -7700), mk('2026-12-01', -8800)], '2026-12-29'); expect(g[0]).toMatchObject({ variable: true, rule: { freq: 'month', byMonthDay: [1] }, date: '2027-01-01' }) })
})

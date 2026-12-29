import { describe, expect, it } from 'vitest'
import { completeTask, editEvent, removeEvent } from '../src/core/edit'
import { matches, spending } from '../src/core/match'
import { payOccs } from '../src/core/pay'
import { at, eventItems } from '../src/core/items'
import { backupText, check, readBackup, readCalendarFile } from '../src/app/backup'
import { defaults } from '../src/core/defaults'
import type { Data } from '../src/core/types'
const D = (recs: any[], set = {}): Data => { const m = new Map<string, any>(recs.map(r => [r.id, { created: 0, updated: 0, ...r }])); return { all: (t: string) => [...m.values()].filter(r => r.type === t && !r.deleted), get: (i: string) => m.get(i), settings: { ...defaults(), id: 'settings', type: 'settings', tz: 'America/New_York', ...set } } as any }
const E = (o = {}): any => ({ id: 'e', type: 'event', title: 'Gym', date: '2027-01-04', endDate: '2027-01-04', start: '18:00', end: '19:00', tz: 'America/New_York', rule: { freq: 'week', byDay: [1] }, created: 0, updated: 0, ...o })
const dates = (l: any[], a = '2027-01-01', b = '2027-02-28') => l.flatMap(e => eventItems(e, a, b, 'America/New_York')).map((i: any) => `${i.date} ${i.title} ${i.s}`).sort()
const base = ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']

describe('changing repeating events', () => {
  it('starts as eight Mondays', () => expect(dates([E()])).toEqual(base.map(d => d + ' Gym 1080')))
  it('only this one', () => { const e = E(), r = editEvent(e, '2027-01-11', { ...at(e, '2027-01-11'), title: 'Swim', date: '2027-01-12', endDate: '2027-01-12' }, 'one'); expect(r).toHaveLength(1); expect(dates(r)).toEqual(base.map(d => d === '2027-01-11' ? '2027-01-12 Swim 1080' : d + ' Gym 1080')) })
  it('this and later ones', () => { const e = E(), r = editEvent(e, '2027-01-18', { ...at(e, '2027-01-18'), start: '19:00', end: '20:00' }, 'next'); expect(r).toHaveLength(2); expect(dates(r)).toEqual(base.map(d => `${d} Gym ${d < '2027-01-18' ? 1080 : 1140}`)) })
  it('moving this and later ones to another weekday', () => { const e = E(), r = editEvent(e, '2027-01-18', { ...at(e, '2027-01-18'), date: '2027-01-20', endDate: '2027-01-20' }, 'next'); expect(dates(r).map(x => x.slice(0, 10))).toEqual(['2027-01-04', '2027-01-11', '2027-01-20', '2027-01-27', '2027-02-03', '2027-02-10', '2027-02-17', '2027-02-24']) })
  it('every one, from the middle', () => { const e = E(), r = editEvent(e, '2027-01-18', { ...at(e, '2027-01-18'), title: 'Yoga', date: '2027-01-19', endDate: '2027-01-19' }, 'all'); expect(dates(r)).toHaveLength(8); expect(dates(r)[0]).toBe('2027-01-05 Yoga 1080') })
  it('keeps the number of repeats when split', () => { const e = E({ rule: { freq: 'week', byDay: [1], count: 5 } }), r = editEvent(e, '2027-01-18', { ...at(e, '2027-01-18'), title: 'Swim' }, 'next'); expect(dates(r)).toHaveLength(5) })
  it('deletes one, later ones, or all', () => { const e = E(); expect(dates([removeEvent(e, '2027-01-11', 'one')])).toHaveLength(7); expect(dates([removeEvent(e, '2027-01-18', 'next')])).toHaveLength(2); expect(removeEvent(e, '2027-01-18', 'all')).toBeNull(); expect(removeEvent(e, '2027-01-04', 'next')).toBeNull() })
  it('a single changed one survives editing all', () => { const e = E(), a = editEvent(e, '2027-01-11', { ...at(e, '2027-01-11'), title: 'Swim' }, 'one')[0], r = editEvent(a, '2027-01-18', { ...at(a, '2027-01-18'), location: 'Main St' }, 'all'); expect(dates(r)).toContain('2027-01-11 Swim 1080') })
})
describe('repeating tasks', () => {
  it('moves on and keeps history', () => { const r = completeTask({ id: 't', type: 'task', title: 'Bins', due: '2027-01-04', rule: { freq: 'week' }, created: 0, updated: 0 } as any, '2027-01-04'); expect(r[0]).toMatchObject({ id: 't:2027-01-04' }); expect(r[0].rule).toBeUndefined(); expect(r[1]).toMatchObject({ id: 't', due: '2027-01-11' }) })
  it('skips missed ones instead of piling up', () => expect(completeTask({ id: 't', type: 'task', title: 'Bins', due: '2027-01-04', rule: { freq: 'week' }, created: 0, updated: 0 } as any, '2027-01-20')[1].due).toBe('2027-01-25'))
  it('the 31st does not drift', () => { let t: any = { id: 't', type: 'task', title: 'Rent', due: '2027-01-31', rule: { freq: 'month', byMonthDay: [31] }, created: 0, updated: 0 }; const o = []; for (let i = 0; i < 3; i++) { t = completeTask(t, t.due)[1]; o.push(t.due) } expect(o).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']) })
})
describe('bank files and bills', () => {
  const pay = { id: 'p', type: 'payment', kind: 'bill', name: 'Netflix', cents: 1599, currency: 'USD', date: '2027-01-15', rule: { freq: 'month' }, state: 'active', cat: 'cat:subs' }, tx = (o: any) => ({ type: 'txn', institution: 'x', importId: 'i', cls: 'expense', created: 0, updated: 0, ...o }), d = D([pay])
  const oc = payOccs(d, '2027-01-01', '2027-01-31', '2027-01-20')
  it('links a charge to its bill once', () => expect(matches([tx({ id: 'a', date: '2027-01-16', desc: 'NETFLIX.COM', cents: -1599 }), tx({ id: 'b', date: '2027-01-17', desc: 'NETFLIX.COM', cents: -1599 })], oc).map(m => m.txn.id)).toEqual(['a']))
  it('does not count it twice in spending', () => expect(spending([tx({ id: 'a', date: '2027-01-16', desc: 'NETFLIX.COM', cents: -1599, cat: 'cat:subs' }), tx({ id: 'b', date: '2027-01-17', desc: 'Target', cents: -2000, cat: 'cat:shopping' }), tx({ id: 'c', date: '2027-01-17', desc: 'Transfer', cents: -50000, cls: 'transfer' })], oc, 'USD')).toEqual({ 'cat:subs': 1599, 'cat:shopping': 2000 }))
  it('ignores money moving the other way', () => expect(matches([tx({ id: 'a', date: '2027-01-15', desc: 'NETFLIX refund', cents: 1599 })], oc)).toEqual([]))
})
describe('backup files', () => {
  const recs = [E(), { id: 'n', type: 'note', title: 'Hi' }, { id: 'settings', type: 'settings', ...defaults(), feedToken: 'SECRETX', widgetToken: 'SECRETY', quickToken: 'SECRETZ' }]
  it('restores everything into an empty app, without private links', () => { const t = backupText(D(recs)); expect(t).not.toContain('SECRET'); const r = readBackup(t, D([])); expect(r.bad).toBe(0); expect(r.add.map(x => x.id).sort()).toEqual(['e', 'n']); expect(r.settings).toBeTruthy() })
  it('changes nothing when restored twice', () => { const d = D(recs), r = readBackup(backupText(d), d); expect([r.add.length, r.changed.length]).toEqual([0, 0]) })
  it('refuses broken or unrelated files', () => { expect(() => readBackup('{oops', D([]))).toThrow(/could not be read/); expect(() => readBackup('{"a":1}', D([]))).toThrow(/not a DayPilot/); expect(readBackup(JSON.stringify({ app: 'daypilot', records: [{ id: 'x', type: 'event' }, { id: 'y', type: 'evil' }, null, { id: 'z', type: 'calendar', name: 'x', url: 'javascript:alert(1)' }] }), D([]))).toMatchObject({ bad: 4, total: 0 }) })
  it('imports a calendar file once', () => { const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Exam\r\nDTSTART:20270110T150000Z\r\nDTEND:20270110T160000Z\r\nEND:VEVENT\r\nEND:VCALENDAR', a = readCalendarFile(ics, D([])); expect(a.recs).toHaveLength(1); expect(a.recs[0]).toMatchObject({ title: 'Exam', date: '2027-01-10' }); expect(readCalendarFile(ics, D(a.recs))).toMatchObject({ dup: 1, recs: [] }) })
  it('spots damaged data', () => { expect(check(D(recs))).toEqual([]); expect(check(D([{ id: 's', type: 'paystatus', pid: 'gone', date: '2027-01-01' }]))[0]).toMatch(/without a payment/) })
})

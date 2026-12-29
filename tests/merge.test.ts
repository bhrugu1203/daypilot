import { describe, expect, it } from 'vitest'
import { merge } from '../src/core/merge'
const b = { id: 'a', type: 'event', created: 1, updated: 1, title: 'A', date: '2027-01-01', checklist: [{ id: '1', text: 'x' }] }
describe('edits on two devices', () => {
  it('keeps both when different parts changed', () => { const r = merge(b, { ...b, title: 'B', updated: 5 }, { ...b, date: '2027-01-02', updated: 6 }); expect(r.rec).toMatchObject({ title: 'B', date: '2027-01-02' }); expect(r.clashes).toEqual([]) })
  it('newest wins on the same part, and the other is reported', () => { const r = merge(b, { ...b, title: 'mine', updated: 9 }, { ...b, title: 'theirs', updated: 6 }); expect(r.rec.title).toBe('mine'); expect(r.clashes).toEqual([{ field: 'title', kept: 'mine', other: 'theirs' }]) })
  it('merges checklists item by item', () => { const r = merge(b, { ...b, checklist: [{ id: '1', text: 'x', done: true }], updated: 5 }, { ...b, checklist: [{ id: '1', text: 'x' }, { id: '2', text: 'y' }], updated: 6 }); expect(r.rec.checklist).toEqual([{ id: '1', text: 'x', done: true }, { id: '2', text: 'y' }]) })
  it('merges edits to different repeats', () => { const r = merge({ ...b, overrides: {} }, { ...b, overrides: { a: { title: '1' } }, updated: 5 }, { ...b, overrides: { b: { title: '2' } }, updated: 6 }); expect(r.rec.overrides).toMatchObject({ a: { title: '1' }, b: { title: '2' } }); expect(Object.keys(r.rec.overrides)).toHaveLength(2) })
  it('an edit survives a delete elsewhere', () => expect(merge(b, { ...b, title: 'B', updated: 5 }, { ...b, deleted: 6, updated: 6 }).rec.deleted).toBeUndefined())
  it('a delete with no other edits stays deleted', () => { expect(merge(b, { ...b, deleted: 5, updated: 5 }, { ...b, date: '2027-02-02', updated: 6 }).rec.deleted).toBe(5); expect(merge(b, b, { ...b, deleted: 6 }).rec.deleted).toBe(6) })
  it('restoring wins over an old delete', () => expect(merge({ ...b, deleted: 2 }, { ...b, updated: 5 }, { ...b, deleted: 2, title: 'z', updated: 3 }).rec.deleted).toBeUndefined())
  it('a cleared field stays cleared', () => expect(merge({ ...b, location: 'x' }, { ...b, updated: 5 }, { ...b, location: 'x', updated: 2 }).rec.location).toBeUndefined())
})

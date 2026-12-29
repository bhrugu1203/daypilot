// Combines two versions of the same item that were edited on different devices.
type O = Record<string, any>
export const eq = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (a == null && b == null) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => eq(x, (b as unknown[])[i]))
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!eq((a as O)[k], (b as O)[k])) return false
  return true
}
const plain = (x: unknown): x is O => !!x && typeof x === 'object' && !Array.isArray(x)
const withIds = (x: unknown): x is O[] => Array.isArray(x) && x.length > 0 && x.every(i => plain(i) && 'id' in i)
const META = new Set(['id', 'type', 'created', 'updated', 'deleted'])
export interface Clash { field: string; kept: unknown; other: unknown }
export function merge(base: O, mine: O, theirs: O): { rec: O; clashes: Clash[] } {
  const newer = (mine.updated || 0) >= (theirs.updated || 0), clashes: Clash[] = [], rec: O = {}
  let edited = false
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    if (META.has(k)) continue
    const b = base[k], m = mine[k], t = theirs[k]
    let v
    if (eq(m, b)) v = t
    else { edited = true
      if (eq(t, b) || eq(m, t)) v = m
      else if (plain(m) && plain(t)) v = maps(plain(b) ? b : {}, m, t, newer)
      else if (withIds(m) && withIds(t)) v = lists(Array.isArray(b) ? b : [], m, t)
      else { v = newer ? m : t; clashes.push({ field: k, kept: v, other: newer ? t : m }) }
    }
    if (v !== undefined && v !== null) rec[k] = v
  }
  // An edit always beats a delete made elsewhere, so work is never lost.
  const del = mine.deleted ? mine.deleted : theirs.deleted && !(edited && !base.deleted) ? theirs.deleted : undefined
  rec.id = mine.id; rec.type = mine.type; rec.created = Math.min(mine.created || theirs.created || 0, theirs.created || mine.created || 0); rec.updated = Math.max(mine.updated || 0, theirs.updated || 0)
  if (del && !(base.deleted && !mine.deleted)) rec.deleted = del
  return { rec, clashes }
}
function maps(b: O, m: O, t: O, newer: boolean) {
  const out: O = {}
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) { const v = eq(m[k], b[k]) ? t[k] : eq(t[k], b[k]) || newer ? m[k] : t[k]; if (v !== undefined) out[k] = v }
  return out
}
function lists(b: O[], m: O[], t: O[]) {
  const B = new Map(b.map(x => [x.id, x])), M = new Map(m.map(x => [x.id, x])), T = new Map(t.map(x => [x.id, x])), out: O[] = []
  for (const x of m) { const y = T.get(x.id), z = B.get(x.id); if (y) out.push(eq(x, z) ? y : x); else if (!z || !eq(x, z)) out.push(x) }
  for (const y of t) if (!M.has(y.id) && (!B.has(y.id) || !eq(y, B.get(y.id)))) out.push(y)
  return out
}

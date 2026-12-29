import { useSyncExternalStore } from 'react'
import { CATS, defaults } from '../core/defaults'
import { deviceTz, local } from '../core/dates'
import type { ExtEvent } from '../core/items'
import type { AnyRec, CatRec, Data, RecOf, RecType, SettingsRec } from '../core/types'
import { allOf, getMeta, run, setMeta, wipe } from './idb'

/** seq: server version this copy is based on. base: that version, kept while there are unsaved edits. */
export interface Row { id: string; rec: AnyRec; seq: number; dirty?: 1; base?: AnyRec }
export const rows = new Map<string, Row>()
let version = 0
const subs = new Set<() => void>(), cache = new Map<string, unknown>()
const chan = 'BroadcastChannel' in globalThis ? new BroadcastChannel('daypilot') : null
const bump = () => { version++; cache.clear(); subs.forEach(f => f()) }
export const poke = bump
const memo = <T>(k: string, f: () => T): T => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k) as T }

export const all = <T extends RecType>(t: T): RecOf<T>[] => memo('t:' + t, () => {
  const l: AnyRec[] = []
  for (const r of rows.values()) if (r.rec.type === t && !r.rec.deleted) l.push(r.rec)
  if (t === 'category') { for (const c of CATS) if (!rows.has(c.id)) l.push(c); (l as CatRec[]).sort((a, b) => a.order - b.order) }
  return l as RecOf<T>[]
})
const catMap = new Map(CATS.map(c => [c.id, c]))
export const get = (id: string): AnyRec | undefined => rows.get(id)?.rec ?? catMap.get(id)
export const data: Data = { all, get, get settings() { return memo('settings', () => { const r = rows.get('settings')?.rec as SettingsRec | undefined; return { ...defaults(), ...(r || {}) } as SettingsRec }) } }
export const cat = (id?: string) => { const c = id ? get(id) as CatRec | undefined : undefined; return c && !c.deleted ? c : undefined }
export const catColor = (id?: string, own?: string) => own || cat(id)?.color || '#70798A'

// external calendars (read-only, kept apart from your own data)
export interface ExtCal { id: string; events: ExtEvent[]; at: number; error?: string }
export const ext = new Map<string, ExtCal>()
export const extEvents = () => memo('ext', () => all('calendar').filter(c => !c.hidden).flatMap(c => ext.get(c.id)?.events || []))
export async function saveExt(c: ExtCal | string) { if (typeof c === 'string') { ext.delete(c); await run('ext', 'readwrite', o => { o.delete(c) }) } else { ext.set(c.id, c); await run('ext', 'readwrite', o => { o.put(c, c.id) }) } bump() }

// ---- the clock, shared by every screen ----
let clock = local(Date.now(), deviceTz())
export const now = () => clock
const tick = () => { const c = local(Date.now(), data.settings.tz); if (c.min !== clock.min || c.date !== clock.date) { clock = c; bump() } }
setInterval(tick, 5000)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) tick() })

export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => version)

// ---- changes, undo ----
interface Step { label: string; before: [string, AnyRec | null][]; after: [string, AnyRec | null][] }
const undoStack: Step[] = [], redoStack: Step[] = []
export interface Toast { stay?: boolean; id: number; text: string; undo?: boolean; tone?: 'error'; act?: { label: string; run: () => void } }
export const toast = { now: null as Toast | null, n: 0 }
let toastTimer: ReturnType<typeof setTimeout>
export function say(text: string, o: Partial<Toast> = {}) { toast.now = { id: ++toast.n, text, ...o }; clearTimeout(toastTimer); if (!o.stay) toastTimer = setTimeout(() => { toast.now = null; bump() }, o.act || o.undo ? 7000 : 4000); bump() }
export const hideToast = () => { toast.now = null; bump() }
let onChange = () => {}
export const whenChanged = (f: () => void) => { onChange = f }

// Each change is first noted in instant storage, then written to the database. If the app is closed in between, load() finishes the job.
const NOTE = 'unsaved:'; let notes = 0
const write = async (list: Row[], gone: string[] = []): Promise<boolean> => {
  const k = `${NOTE}${Date.now()}:${notes++}:${Math.random().toString(36).slice(2, 7)}`; let noted = false
  try { const t = JSON.stringify({ list, gone }); if (t.length < 1_000_000) { localStorage.setItem(k, t); noted = true } } catch { /* full or blocked: the database write below still happens */ }
  try { await run('records', 'readwrite', o => { for (const r of list) o.put(r); for (const g of gone) o.delete(g) }); if (noted) localStorage.removeItem(k); chan?.postMessage([...list.map(r => r.id), ...gone]); return true } catch { say('This device is out of storage space. Your last change was not saved.', { tone: 'error' }); return false }
}
const finishWrites = async () => {
  const ks = Object.keys(localStorage).filter(k => k.startsWith(NOTE)).sort((a, b) => { const [x, y] = [a, b].map(k => k.split(':').slice(1, 3).map(Number)); return x[0] - y[0] || x[1] - y[1] })
  for (const k of ks) { const t = localStorage.getItem(k); if (!t) continue; try { const { list, gone } = JSON.parse(t) as { list: Row[]; gone: string[] }; await run('records', 'readwrite', o => { for (const r of list) o.put(r); for (const g of gone) o.delete(g) }) } catch { continue } localStorage.removeItem(k) }
}
function set(id: string, rec: AnyRec | null, out: Row[], gone: string[]) {
  const old = rows.get(id)
  if (!rec) { // undoing something new
    if (!old) return
    if (old.seq) { const r: Row = { ...old, rec: { ...old.rec, deleted: Date.now(), updated: Date.now() }, dirty: 1, base: old.base ?? old.rec }; rows.set(id, r); out.push(r) } else { rows.delete(id); gone.push(id) }
    return
  }
  const r: Row = { id, rec, seq: old?.seq ?? 0, dirty: 1, base: old?.dirty ? old.base : old?.seq ? old.rec : undefined }
  rows.set(id, r); out.push(r)
}
export interface Tx { put(r: AnyRec): void; patch<T extends AnyRec>(id: string, p: Partial<T>): void; del(id: string): void }
/** Every edit goes through here. It is saved on the device at once and can be undone in one tap. */
export function change(label: string, f: (t: Tx) => void, o: { quiet?: boolean; act?: Toast['act'] } = {}) {
  const before = new Map<string, AnyRec | null>(), out: Row[] = [], gone: string[] = [], at = Date.now()
  const keep = (id: string) => { if (!before.has(id)) before.set(id, rows.get(id)?.rec ?? null) }
  const put = (r: AnyRec) => { keep(r.id); const c = { ...r, updated: at } as Record<string, unknown>; for (const k in c) if (c[k] === undefined) delete c[k]; set(r.id, c as unknown as AnyRec, out, gone) }
  f({ put, patch: (id, p) => { const c = get(id) ?? (id === 'settings' ? { id: 'settings', type: 'settings', created: at, updated: at } as AnyRec : undefined); if (c) put({ ...c, ...p } as AnyRec) }, del: id => { const c = get(id); if (c) put({ ...c, deleted: at } as AnyRec) } })
  if (!out.length) return
  void write(out, gone)
  if (label) { undoStack.push({ label, before: [...before], after: [...before.keys()].map(k => [k, rows.get(k)?.rec ?? null]) }); if (undoStack.length > 60) undoStack.shift(); redoStack.length = 0 }
  if (label && !o.quiet) say(label, { undo: true, act: o.act }); else bump()
  onChange()
}
const replay = (l: [string, AnyRec | null][]) => { const out: Row[] = [], gone: string[] = []; for (const [id, r] of l) set(id, r && { ...r, updated: Date.now() }, out, gone); void write(out, gone); onChange() }
export function undo() { const s = undoStack.pop(); if (!s) return say('Nothing to undo'); redoStack.push(s); replay(s.before); say(`Undone: ${s.label}`) }
export function redo() { const s = redoStack.pop(); if (!s) return; undoStack.push(s); replay(s.after); say(s.label, { undo: true }) }
export const setPrefs = (p: Partial<SettingsRec>, label = '') => change(label, t => t.patch<SettingsRec>('settings', p), { quiet: !label })

/** Used by sync: saves versions that came from the server. */
export function apply(list: Row[]): Promise<boolean> { if (!list.length) return Promise.resolve(true); for (const r of list) rows.set(r.id, r); const w = write(list); bump(); return w }
export const purge = (ids: string[]) => { const out: Row[] = [], gone: string[] = []; for (const id of ids) { const r = rows.get(id); if (!r) continue; if (r.seq) { const n: Row = { id, seq: r.seq, dirty: 1, base: undefined, rec: { id, type: r.rec.type, created: r.rec.created, updated: Date.now(), deleted: 1 } as AnyRec }; rows.set(id, n); out.push(n) } else { rows.delete(id); gone.push(id) } } void write(out, gone); bump(); onChange() }

export async function load() {
  await finishWrites()
  for (const r of await allOf<Row>('records')) rows.set(r.id, r)
  for (const e of await allOf<ExtCal>('ext')) ext.set(e.id, e)
  clock = local(Date.now(), data.settings.tz); bump()
  void navigator.storage?.persist?.().catch(() => {})
}
chan?.addEventListener('message', async e => { // another window changed something
  const ids = new Set(e.data as string[])
  if (ids.has('*')) return location.reload()
  for (const id of ids) { const r = await run<Row>('records', 'readonly', o => o.get(id) as IDBRequest<Row>); r ? rows.set(id, r) : rows.delete(id) }
  bump()
})
export async function forget() { await wipe(); rows.clear(); ext.clear(); localStorage.clear(); chan?.postMessage(['*']); bump() }
export { getMeta, setMeta }

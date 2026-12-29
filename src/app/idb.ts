// Small wrapper around the browser's own database. Everything is saved here first.
const open = new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('daypilot', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('records', { keyPath: 'id' }); r.result.createObjectStore('meta'); r.result.createObjectStore('ext') }
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result) }
  r.onerror = () => no(r.error)
})
type S = 'records' | 'meta' | 'ext'
export const run = async <T>(s: S, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
  const db = await open
  return new Promise((ok, no) => { const t = db.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r ? r.result : undefined); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Storage is full')) })
}
export const allOf = <T>(s: S) => run<T[]>(s, 'readonly', o => o.getAll() as IDBRequest<T[]>).then(x => x ?? [])
export const getMeta = <T>(k: string) => run<T>('meta', 'readonly', o => o.get(k) as IDBRequest<T>)
export const setMeta = (k: string, v: unknown) => run('meta', 'readwrite', o => { v === undefined ? o.delete(k) : o.put(v, k) })
export const wipe = async () => { for (const s of ['records', 'meta', 'ext'] as S[]) await run(s, 'readwrite', o => { o.clear() }) }

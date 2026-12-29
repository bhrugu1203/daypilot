// Which screen and which panels are open.
import { poke } from './store'
export interface SheetState { id: number; kind: string; p: Record<string, any> }
export const nav = { page: 'today', p: {} as Record<string, any>, sheets: [] as SheetState[] }
let n = 0
export function go(page: string, p: Record<string, any> = {}) { const same = nav.page === page; nav.page = page; nav.p = p; nav.sheets = []; if (!same) { try { history.pushState({ page }, '', '/') } catch { /* too many quick changes */ } document.querySelector('main')?.scrollTo(0, 0) } poke() }
export const sheet = (kind: string, p: Record<string, any> = {}) => { nav.sheets = [...nav.sheets, { id: ++n, kind, p }]; poke() }
export const shut = (id?: number) => { nav.sheets = id === undefined ? nav.sheets.slice(0, -1) : nav.sheets.filter(s => s.id !== id); poke() }
export const shutAll = () => { nav.sheets = []; poke() }
addEventListener('popstate', e => { if (nav.sheets.length) { nav.sheets = []; history.pushState({ page: nav.page }, '', '/'); return poke() } nav.page = e.state?.page || 'today'; nav.p = {}; poke() })
/** Asks before anything that cannot be taken back with one tap. */
export const ask = (title: string, text: string, yes: string, danger = false) => new Promise<boolean>(done => sheet('ask', { title, text, options: [{ label: yes, value: true, danger }], done: (v: unknown) => done(!!v) }))
export const choose = <T,>(title: string, text: string, options: { label: string; value: T; danger?: boolean }[]) => new Promise<T | undefined>(done => sheet('ask', { title, text, options, done }))

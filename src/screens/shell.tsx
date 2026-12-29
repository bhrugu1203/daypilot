import { Component, useEffect, useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react'
import { addDays, addMonths, D, DAYS, diff, eom, fmtDate, M, MONTHS, som, sow, Y } from '../core/dates'
import { uid } from '../core/make'
import type { SettingsRec } from '../core/types'
import { bioOn, clearPin, lockOn, tryBio, tryPin, waitFor } from '../app/lock'
import { go, nav, sheet, shut, type SheetState } from '../app/nav'
import { openRec, rollover, titleOf } from '../app/ops'
import { all, data, forget, get, hideToast, now, redo, rows, say, setPrefs, toast, undo, useStore } from '../app/store'
import { backupText } from '../app/backup'
import { canPush, enablePush, isPhone, keepPush, passkeySignIn, queue, recover, signIn, signOut, signUp, standalone, sync, thisEndpoint } from '../app/sync'
import { Btn, cx, DaysPick, Ic, Row, RowBtn, Rows, save, Seg, Sheet, TimeIn } from '../ui/kit'
import { Calendar, useItems, wide } from './calendar'
import { AdminForm, AskSheet, EventForm, ExtSheet, GoalForm, HabitForm, MoveSheet, NoteForm, PayForm, SomedayForm, TaskForm } from './forms'
import { Goals, Habits, LifeAdmin, ListSheet, Notes, Upcoming } from './life'
import { ImportSheet, LimitSheet, MoneyPage, ReviewSheet, StartSheet, TxnSheet } from './money'
import { BriefSheet, FilterSheet, FindSheet, ForgotSheet, PlanSheet, SearchSheet, TomorrowSheet } from './panels'
import { Quick } from './quick'
import { BlockSheet, CalSheet, CatSheet, EraseSheet, IcsFileSheet, Notifications, PasswordSheet, PinSheet, RecoverySheet, RemSheet, RestoreSheet, Settings, STAT, TextSheet } from './settings'
import { DashSheet, Today } from './today'
import { Tasks } from './tasks'

// ---- where everything lives ----
const PAGE: Record<string, FC> = { today: Today, calendar: Calendar, tasks: Tasks, money: MoneyPage, habits: Habits, goals: Goals, admin: LifeAdmin, notes: Notes, upcoming: Upcoming, notifications: Notifications, settings: Settings }
const SHEET: Record<string, FC<{ s: SheetState }>> = { quick: Quick, event: EventForm, task: TaskForm, pay: PayForm, admin: AdminForm, habit: HabitForm, goal: GoalForm, note: NoteForm, someday: SomedayForm, move: MoveSheet, ask: AskSheet, ext: ExtSheet, plan: PlanSheet, find: FindSheet, forgot: ForgotSheet, tomorrow: TomorrowSheet, brief: BriefSheet, search: SearchSheet, filter: FilterSheet, dash: DashSheet, list: ListSheet, start: StartSheet, limits: LimitSheet, review: ReviewSheet, txn: TxnSheet, import: ImportSheet, signin: SignIn, rem: RemSheet, menu: MenuSheet, password: PasswordSheet, recovery: RecoverySheet, text: TextSheet, block: BlockSheet, cat: CatSheet, cal: CalSheet, icsfile: IcsFileSheet, restore: RestoreSheet, pin: PinSheet, erase: EraseSheet }
type Item = [string, string, string, () => void, string?]
const plan = () => go('calendar', { view: 'plan', k: Date.now() })
const MAIN = (): Item[] => [['today', 'sun', 'Today', () => go('today')], ['calendar', 'calendar', 'Calendar', () => go('calendar')], ['tasks', 'tasks', 'Tasks', () => go('tasks')], ['money', 'wallet', 'Money', () => go('money')]]
const MORE = (): Item[] => [['habits', 'repeat', 'Habits and routines', () => go('habits')], ['goals', 'target', 'Goals', () => go('goals')], ['admin', 'shield', 'Life admin', () => go('admin')], ['plan', 'days', 'Long-term planner', plan], ['notes', 'note', 'Notes and lists', () => go('notes')], ['upcoming', 'forward', 'Upcoming', () => go('upcoming')]]
const SYS = (): Item[] => [['notifications', 'bell', 'Notifications', () => go('notifications')], ['apple', 'link', 'Integrations', () => go('settings', { sub: 'apple' })], ['backup', 'archive', 'Backups', () => go('settings', { sub: 'backup' })], ['settings', 'settings', 'Settings', () => go('settings')]]
const shown = (l: Item[]) => l.filter(i => !data.settings.hiddenFeatures.includes(i[0]))
const here = (k: string) => k === 'apple' || k === 'backup' ? nav.page === 'settings' && nav.p.sub === k : k === 'plan' ? nav.page === 'calendar' && nav.p.view === 'plan' : k === 'settings' ? nav.page === k && !['apple', 'backup'].includes(nav.p.sub) : nav.page === k && nav.p.view !== 'plan'
export function MenuSheet({ s }: { s: SheetState }) {
  const L = (l: Item[]) => l.map(([k, i, n, f]) => <RowBtn key={k} icon={i} label={n} onClick={() => { shut(s.id); f() }} />)
  return <Sheet id={s.id} title="Menu"><Rows><RowBtn icon="search" label="Search" onClick={() => { shut(s.id); sheet('search') }} />{L(shown(MORE()))}</Rows><Rows>{L(SYS())}</Rows></Sheet>
}

// ---- links from notifications, Shortcuts and the Home Screen ----
export function openUrl(u: string) {
  const q = new URL(u, location.origin).searchParams, open = q.get('open'), rem = q.get('rem'), brief = q.get('brief'), page = q.get('go')
  if (brief) return sheet('brief', { kind: brief, on: q.get('on') })
  if (q.has('add')) return sheet('quick', { text: q.get('add') || '' })
  if (open) { const r = get(open), occ = q.get('occ') || undefined; if (!r || r.deleted) return say('That item is no longer here.'); if (rem) return sheet('rem', { key: rem, title: titleOf(r), body: occ ? fmtDate(occ, now().date) : '', url: `/?open=${encodeURIComponent(open)}${occ ? `&occ=${occ}` : ''}`, ref: open, occ, future: false }); return openRec(open, occ) }
  if (page && PAGE[page]) return go(page)
}

// ---- small shared pieces ----
export function SyncPill() { const s = STAT[sync.status]; return <button type="button" className={cx('pill', sync.status)} onClick={() => sync.status === 'local' || sync.status === 'signin' ? sheet('signin') : go('settings', { sub: 'account' })} aria-label={`${s[1]}. ${s[2]}`}><Ic n={s[0]} s={15} /><span>{s[1]}</span></button> }
export function SetupCard({ empty }: { empty: boolean }) {
  const s = data.settings, [push, setPush] = useState(true), P = all('payment'), done = (k: string) => s.tipsDone.includes(k), mark = (k: string) => setPrefs({ tipsDone: [...s.tipsDone, k] })
  useEffect(() => { void thisEndpoint().then(e => setPush(!!e)) }, [sync.status])
  if (!s.onboarded || done('hide')) return null
  const L: [string, string, string, boolean, () => void][] = [
    ['event', 'Add your first appointment', 'Type it the way you would say it', all('event').length > 0, () => sheet('quick')],
    ['rent', 'Add rent or another bill', 'Get reminded before it is due', P.some(p => p.kind === 'bill'), () => sheet('pay', { kind: 'bill', preset: { name: 'Rent', cat: 'cat:housing', date: som(addMonths(now().date, 1)) } })],
    ['sub', 'Add a subscription', 'See renewals before they charge', P.some(p => p.kind === 'subscription'), () => sheet('pay', { kind: 'subscription' })],
    ['pay', 'Add your payday', 'See what is left before the next one', P.some(p => p.kind === 'income'), () => sheet('pay', { kind: 'income', preset: { name: 'Paycheck' } })],
    ['account', 'Create your account', 'Sync your iPhone and Mac', !!sync.username, () => sheet('signin')],
    ['install', isPhone() ? 'Add to your Home Screen' : 'Add to your Dock', isPhone() ? 'Share, then Add to Home Screen' : 'In Safari: File, then Add to Dock', standalone(), () => go('settings', { sub: 'help' })],
    ['push', 'Turn on notifications', 'On this device', push, () => go('settings', { sub: 'devices' })],
    ['feed', 'Connect Apple Calendar and widgets', 'Free, takes two minutes', !!s.feedToken, () => go('settings', { sub: 'apple' })],
  ]
  const left = L.filter(x => !x[3] && !done(x[0])); if (!left.length) return null
  return <section className="card setup"><header className="card-h"><h2>{empty ? 'Let’s set up your days' : 'Finish setting up'}<small>{L.length - left.length} of {L.length} done</small></h2><Btn kind="ghost sm" onClick={() => mark('hide')}>Hide</Btn></header><div className="setup-l">{left.slice(0, 3).map(([k, t, d, , f]) => <div key={k}><button type="button" onClick={f}><b>{t}</b><small>{d}</small></button><button type="button" className="x" aria-label={`Skip: ${t}`} onClick={() => mark(k)}><Ic n="x" s={15} /></button></div>)}</div></section>
}
function Toast() {
  const t = toast.now, ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { const e = ref.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null; if (!e?.showPopover) return; try { e.hidePopover!() } catch { /* already closed */ } if (t) e.showPopover() }, [t?.id])
  return <div className={cx('toast', t?.tone, t && 'show')} popover="manual" ref={ref} role={t?.tone === 'error' ? 'alert' : 'status'}>{t && <><span>{t.text}</span>{t.act && <button type="button" onClick={() => { const f = t.act!.run; hideToast(); f() }}>{t.act.label}</button>}{t.undo && <button type="button" onClick={undo}>Undo</button>}<button type="button" className="x" aria-label="Close message" onClick={hideToast}><Ic n="x" s={15} /></button></>}</div>
}

// ---- account ----
export function SignIn({ s }: { s: SheetState }) {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>(s.p.mode || (sync.open ? 'up' : 'in')), [u, setU] = useState(sync.username), [p, setP] = useState(''), [c, setC] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { const code = await f(); if (get('settings') === undefined || !data.settings.onboarded) setPrefs({ onboarded: true }); shut(s.id); if (typeof code === 'string') sheet('recovery', { code }); else say('Signed in. Your days are syncing.') } catch (e) { setErr((e as Error).name === 'NotAllowedError' ? 'That was cancelled.' : (e as Error).message) } setBusy(false) }
  const T = { in: 'Sign in', up: 'Create your account', forgot: 'Reset password' }[mode], off = busy || u.trim().length < 3 || p.length < (mode === 'in' ? 1 : 10) || (mode !== 'in' && c.trim().length < 6)
  const other = sync.username && u.trim().toLowerCase() !== sync.username.toLowerCase()
  return <Sheet id={s.id} title={T} save={{ label: busy ? 'Working…' : mode === 'up' ? 'Create' : mode === 'in' ? 'Sign in' : 'Reset', off: off || !!other, run: () => void run(() => mode === 'in' ? signIn(u, p) : mode === 'up' ? signUp(u, p, c) : recover(u, c, p)) }} dirty={!busy && (!!p || !!c)}>
    <p className="ask">{mode === 'up' ? 'This account is only for you. After it is created, nobody else can sign up.' : mode === 'in' ? 'Use the account you made on your other device.' : 'Use the recovery code you saved when you created the account.'}</p>
    {err && <p className="need" role="alert">{err}</p>}{other && <p className="need">This device belongs to {sync.username}. Sign out in Settings before using another account.</p>}
    <Rows note={mode === 'up' ? 'Password: at least 10 characters. Three or four random words work well. The setup code is in the SETUP-CODE.txt file on your Mac.' : undefined}><Row label="Username"><input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} name="username" value={u} onChange={e => setU(e.target.value)} placeholder={mode === 'up' ? 'Any name' : 'Your username'} /></Row><Row label={mode === 'forgot' ? 'New password' : 'Password'}><input type="password" name="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={p} onChange={e => setP(e.target.value)} placeholder={mode === 'in' ? '' : '10 or more'} /></Row>{mode !== 'in' && <Row label={mode === 'up' ? 'Setup code' : 'Recovery code'}><input autoComplete="off" autoCapitalize="characters" spellCheck={false} value={c} onChange={e => setC(e.target.value)} /></Row>}</Rows>
    <div className="stack">{mode === 'in' && 'PublicKeyCredential' in window && <Btn full kind="soft" icon="user" disabled={busy} onClick={() => void run(async () => { await passkeySignIn() })}>Use Face ID or Touch ID</Btn>}{mode !== 'in' && <button type="button" className="txt block" onClick={() => setMode('in')}>I already have an account</button>}{mode === 'in' && <button type="button" className="txt block" onClick={() => setMode('forgot')}>I forgot my password</button>}{mode !== 'up' && sync.open && <button type="button" className="txt block" onClick={() => setMode('up')}>Create an account</button>}</div></Sheet>
}

// ---- first launch ----
function Onboarding() {
  const s = data.settings, [n, setN] = useState(0), [busy, setBusy] = useState(false), set = (p: Partial<SettingsRec>) => setPrefs(p), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo(0, 0); ref.current?.querySelector('h1')?.focus() }, [n])
  const blk = (kind: 'work' | 'school') => s.blocks.find(b => b.kind === kind), flip = (kind: 'work' | 'school') => set({ blocks: blk(kind) ? s.blocks.filter(b => b.kind !== kind) : [...s.blocks, { id: uid(), kind, name: kind === 'work' ? 'Work' : 'University', days: [1, 2, 3, 4, 5], start: kind === 'work' ? '09:00' : '10:00', end: kind === 'work' ? '17:00' : '14:00' }] })
  const web = isPhone() && !standalone(), last = 4, done = (then?: () => void) => { set({ onboarded: true }); then?.() }
  const push = async () => { setBusy(true); try { await enablePush(); say('Notifications are on') } catch (e) { say((e as Error).message, { tone: 'error' }) } setBusy(false) }
  const steps: [string, string, ReactNode][] = [
    ['See your whole day at a glance', 'Appointments, tasks, bills and everything in between, in one calm place.', <>{web && <div className="warnbox"><b>Add DayPilot to your Home Screen first</b><p>Tap Share (in newer iOS, first tap the page button at the left of the address bar), then Add to Home Screen. If you do not see it, tap View More. Open it from the new icon and set it up there, because the icon keeps its own copy and can send notifications.</p></div>}<Rows><Row label="Your name"><input value={s.name} onChange={e => set({ name: e.target.value })} placeholder="First name" autoComplete="given-name" maxLength={40} /></Row></Rows><Btn full kind="soft" onClick={() => sheet('signin', { mode: 'in' })}>I already use DayPilot, sign me in</Btn></>],
    ['Make it yours', 'You can change all of this later in Settings.', <Rows><div className="row col"><span className="row-l">Appearance</span><Seg label="Appearance" value={s.theme} onChange={x => set({ theme: x })} options={[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']]} /></div><div className="row col"><span className="row-l">Week starts on</span><Seg label="Week starts on" value={s.weekStart} onChange={x => set({ weekStart: x })} options={[[0, 'Sunday'], [1, 'Monday']]} /></div><Row label="Timezone"><span>{s.tz.replace(/_/g, ' ')}</span></Row></Rows>],
    ['Your usual day', 'DayPilot suggests free time around your sleep, work and classes.', <><Rows><TimeIn label="I wake up at" v={s.wake} set={v => set({ wake: v! })} /><TimeIn label="I go to bed at" v={s.bed} set={v => set({ bed: v! })} /></Rows><Rows>{(['work', 'school'] as const).map(k => { const b = blk(k), up = (p: object) => set({ blocks: s.blocks.map(x => x.kind === k ? { ...x, ...p } : x) }); return <div key={k}><Row label={k === 'work' ? 'I have regular work hours' : 'I have regular classes'}><input type="checkbox" role="switch" className="switch" checked={!!b} onChange={() => flip(k)} /></Row>{b && <><TimeIn label="From" v={b.start} set={v => up({ start: v })} /><TimeIn label="To" v={b.end} set={v => up({ end: v })} /><div className="row"><DaysPick v={b.days} set={d => up({ days: d.length ? d : b.days })} /></div></>}</div> })}</Rows></>],
    ['Sync and reminders', 'An account keeps your iPhone and Mac the same, and sends reminders when DayPilot is closed.', <><Rows>{sync.username ? <div className="row"><Ic n="checkc" s={19} /><span className="row-l">Signed in as {sync.username}</span></div> : <RowBtn icon="user" label="Create your account" sub="Free, and only for you" onClick={() => sheet('signin')} />}<div className="row"><Ic n="bell" s={19} /><span className="row-l">Notifications<small>{!sync.username ? 'Create your account first' : web ? 'Open DayPilot from your Home Screen first' : 'You will be asked for permission'}</small></span><Btn kind="soft sm" disabled={busy || !sync.username || web || !canPush()} onClick={() => void push()}>Turn on</Btn></div></Rows><p className="note">You will get a morning summary at 7:30 AM, an evening one at 9:00 PM, and a reminder before each appointment and bill. Change any of it in Settings.</p></>],
    ['You’re ready', 'Start with one thing. Type it the way you would say it.', <Rows><RowBtn icon="calplus" label="Add my first appointment" onClick={() => done(() => sheet('quick'))} /><RowBtn icon="wallet" label="Add rent or a bill" onClick={() => done(() => sheet('pay', { kind: 'bill', preset: { name: 'Rent', cat: 'cat:housing', date: som(addMonths(now().date, 1)) } }))} /><RowBtn icon="upload" label="Import a calendar" onClick={() => done(() => go('settings', { sub: 'apple', tab: 'other' }))} /></Rows>],
  ]
  const [t, d, body] = steps[n]
  return <div className="onb" ref={ref}><div className="onb-in"><div className="onb-top"><img src="/icon.svg" alt="" width="44" height="44" /><div className="pips" role="img" aria-label={`Step ${n + 1} of ${steps.length}`}>{steps.map((_, i) => <i key={i} className={cx(i <= n && 'on')} />)}</div><button type="button" className="txt" onClick={() => done()}>Skip setup</button></div><h1 tabIndex={-1}>{t}</h1><p>{d}</p>{body}<div className="onb-b">{n > 0 && <Btn kind="ghost" onClick={() => setN(n - 1)}>Back</Btn>}<Btn kind="pri" onClick={() => n === last ? done() : setN(n + 1)}>{n === last ? 'Open DayPilot' : 'Continue'}</Btn></div></div></div>
}

// ---- screen lock ----
export const lock = { on: lockOn() }
function Lock({ open }: { open: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [p, setP] = useState(''), [bad, setBad] = useState(''), [w, setW] = useState(waitFor())
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector('input')?.focus(); return () => d.close() }, [])
  useEffect(() => { const t = setInterval(() => setW(waitFor()), 1000); return () => clearInterval(t) }, [])
  const go2 = async () => { if (await tryPin(p)) return open(); setP(''); setW(waitFor()); setBad('That PIN is not right.') }, bio = () => { tryBio().then(ok => ok && open(), () => {}) }
  const forgot = async () => { if (!confirm(sync.username ? 'Sign out on this device? Your data stays in your account and comes back when you sign in.' : 'You have no account, so removing the lock this way erases everything on this device. Continue?')) return; if (sync.username) await signOut(); clearPin(); await forget(); location.href = '/' }
  return <dialog className="lock" ref={ref} aria-label="DayPilot is locked" onCancel={e => e.preventDefault()} onClose={() => { if (lock.on) ref.current?.showModal() }}><form onSubmit={e => { e.preventDefault(); void go2() }}><img src="/icon.svg" alt="" width="72" height="72" /><h1>DayPilot is locked</h1><input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN" placeholder="PIN" value={p} maxLength={12} disabled={w > 0} onChange={e => { setP(e.target.value.replace(/\D/g, '')); setBad('') }} /><p role="alert">{w > 0 ? `Too many tries. Wait ${w} seconds.` : bad}</p><Btn type="submit" full kind="pri" disabled={p.length < 4 || w > 0}>Unlock</Btn>{bioOn() && <Btn full kind="soft" onClick={bio}>Use Face ID or Touch ID</Btn>}<button type="button" className="txt mut" onClick={() => void forgot()}>I forgot my PIN</button></form></dialog>
}

// ---- Mac sidebar ----
function MiniMonth() {
  const t = now().date, s = data.settings, [m, setM] = useState(som(t)), a = sow(m, s.weekStart), k = Math.ceil((diff(a, eom(m)) + 1) / 7) * 7, list = useItems(a, addDays(a, k - 1)), busy = new Set(list.filter(i => i.src !== 'holiday').map(i => i.date))
  useEffect(() => setM(som(now().date)), [t.slice(0, 7)])
  return <div className="mini"><header><b>{MONTHS[M(m) - 1]} {Y(m)}</b><button type="button" className="x" aria-label="Previous month" onClick={() => setM(addMonths(m, -1))}><Ic n="left" s={16} /></button><button type="button" className="x" aria-label="Next month" onClick={() => setM(addMonths(m, 1))}><Ic n="right" s={16} /></button></header><div className="mini-g">{DAYS.map((_, i) => <small key={i}>{DAYS[(i + s.weekStart) % 7][0]}</small>)}{Array.from({ length: k }, (_, i) => { const d = addDays(a, i); return <button type="button" key={d} className={cx(M(d) !== M(m) && 'out', d === t && 'now', busy.has(d) && 'has')} aria-label={fmtDate(d, undefined, true)} onClick={() => go('calendar', { date: d, k: Date.now() })}>{D(d)}</button> })}</div></div>
}
function Side({ small, flip }: { small: boolean; flip: () => void }) {
  const B = ([k, i, n, f]: Item) => <button type="button" key={k} aria-current={here(k) ? 'page' : undefined} title={small ? n : undefined} aria-label={n} onClick={f}><Ic n={i} s={19} /><span>{n}</span></button>
  return <aside className={cx('side', small && 'small')}><div className="side-h"><img src="/icon.svg" alt="" width="30" height="30" /><b>DayPilot</b><Btn icon="panel" kind="ghost" label={small ? 'Open the sidebar' : 'Collapse the sidebar'} onClick={flip} /></div><button type="button" className="btn pri full" onClick={() => sheet('quick')} title="Quick Add (N)" aria-label="Quick Add"><Ic n="plus" s={18} /><span>Quick Add</span></button><button type="button" className="find" onClick={() => sheet('search')} aria-label="Search"><Ic n="search" s={17} /><span>Search</span><kbd>⌘K</kbd></button><nav aria-label="Main">{shown(MAIN()).map(B)}</nav>{!small && <MiniMonth />}<nav aria-label="More">{shown(MORE()).map(B)}</nav><nav aria-label="App">{SYS().map(B)}</nav></aside>
}
function Tabs() {
  const l = shown(MAIN()), B = ([k, i, n, f]: Item) => <button type="button" key={k} aria-current={here(k) ? 'page' : undefined} onClick={f}><Ic n={i} s={23} /><span>{n}</span></button>
  if (l.length < 4) l.push(['menu', 'more', 'More', () => sheet('menu')])
  return <nav className="tabs" aria-label="Main">{l.slice(0, 2).map(B)}<button type="button" className="add" aria-label="Quick Add" onClick={() => sheet('quick')}><Ic n="plus" s={26} w={2.4} /></button>{l.slice(2).map(B)}</nav>
}

export class Guard extends Component<{ children: ReactNode; at?: string }, { e?: Error }> {
  state: { e?: Error } = {}
  static getDerivedStateFromError(e: Error) { return { e } }
  componentDidCatch(e: Error) { console.error(e) }
  componentDidUpdate(p: { at?: string }) { if (this.state.e && p.at !== this.props.at) this.setState({ e: undefined }) }
  render() { return this.state.e ? <div className="page narrow"><section className="card"><div className="empty"><b>This screen had a problem</b><p>Your data is safe on this device. Reload DayPilot to carry on.</p><div className="acts"><Btn kind="pri" onClick={() => location.reload()}>Reload</Btn><Btn kind="soft" onClick={() => save('daypilot-backup.json', backupText(data), 'application/json')}>Save a backup</Btn><Btn kind="ghost" onClick={() => { nav.sheets = []; go('today'); this.setState({ e: undefined }) }}>Go to Today</Btn></div><small className="mut">{this.state.e.message}</small></div></section></div> : this.props.children }
}
const typing = (e: Event) => { const t = e.target as HTMLElement; return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) }
let started = false
export function App() {
  useStore(); const s = data.settings, [big, setBig] = useState(wide()), [small, setSmall] = useState(() => localStorage.getItem('side') === 'small'), [, lk] = useState(0), main = useRef<HTMLElement>(null), pull = useRef(0), [py, setPy] = useState(0), day = now().date, P = PAGE[nav.page] || (nav.page === 'backups' ? Settings : Today)
  useLayoutEffect(() => { const r = document.documentElement, m = matchMedia('(prefers-color-scheme: dark)'), f = () => { const d = s.theme === 'dark' || (s.theme === 'auto' && m.matches); r.dataset.theme = d ? 'dark' : 'light'; r.dataset.density = s.density; r.style.setProperty('--acc0', s.accent); localStorage.setItem('look', JSON.stringify([s.theme, s.accent])); document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#0E1116' : '#F5F6F8') }; f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [s.theme, s.accent, s.density])
  useEffect(() => { rollover() }, [day, s.rollover])
  useEffect(() => { if (nav.page === 'backups') go('settings', { sub: 'backup' }) }, [nav.page])
  useEffect(() => { document.title = lock.on ? 'DayPilot' : `${({ today: 'Today', calendar: 'Calendar', tasks: 'Tasks', money: 'Money', habits: 'Habits', goals: 'Goals', admin: 'Life admin', notes: 'Notes', upcoming: 'Upcoming', notifications: 'Notifications', settings: 'Settings' } as Record<string, string>)[nav.page] || 'Today'} - DayPilot` })
  useEffect(() => {
    if (!started) { started = true; const u = location.href; if (location.search) { history.replaceState({ page: 'today' }, '', '/'); openUrl(u) } void keepPush() }
    const size = () => setBig(wide()); addEventListener('resize', size)
    const msg = (e: MessageEvent) => { if (e.data?.navigate) openUrl(e.data.navigate) }; navigator.serviceWorker?.addEventListener('message', msg)
    const key = (e: KeyboardEvent) => {
      const c = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(); if (lock.on) return
      if (c && k === 'k') { e.preventDefault(); if (!nav.sheets.some(x => x.kind === 'search')) sheet('search'); return }
      if (typing(e) || !data.settings.onboarded) return
      if (c && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if (c || e.altKey || nav.sheets.length) return
      const f = ({ n: () => sheet('quick'), t: () => nav.page === 'calendar' ? go('calendar', { date: now().date, k: Date.now() }) : go('today'), d: () => go('calendar', { view: 'day', k: Date.now() }), w: () => go('calendar', { view: 'week', k: Date.now() }), m: () => go('calendar', { view: 'month', k: Date.now() }), y: () => go('calendar', { view: 'year', k: Date.now() }) } as Record<string, () => void>)[k]; if (f) { e.preventDefault(); f() }
    }; addEventListener('keydown', key)
    let left = 0, last = Date.now(); const cover = () => { if (lockOn() && !lock.on) { lock.on = true; lk(k => k + 1) } }, mins = () => data.settings.lockMinutes
    const vis = () => { if (document.hidden) { left = Date.now(); if (mins() === 0) cover() } else if (left && Date.now() - left >= mins() * 6e4) cover() }, touch = () => { last = Date.now() }
    document.addEventListener('visibilitychange', vis); addEventListener('pointerdown', touch); addEventListener('keydown', touch)
    const idle = setInterval(() => { if (Date.now() - last > (mins() || 5) * 6e4) cover() }, 15000)
    return () => { removeEventListener('resize', size); removeEventListener('keydown', key); navigator.serviceWorker?.removeEventListener('message', msg); document.removeEventListener('visibilitychange', vis); removeEventListener('pointerdown', touch); removeEventListener('keydown', touch); clearInterval(idle) }
  }, [])
  const drag = { onTouchStart: (e: React.TouchEvent) => { pull.current = main.current && main.current.scrollTop <= 0 && !(e.target as HTMLElement).closest('.g-box,input,select') ? e.touches[0].clientY : 0 }, onTouchMove: (e: React.TouchEvent) => { if (!pull.current) return; const d = e.touches[0].clientY - pull.current; if (main.current!.scrollTop > 0 || document.querySelector('.grid.dragging')) { pull.current = 0; setPy(0) } else if (d > 0 || py) setPy(Math.max(0, Math.min(90, d * .5))) }, onTouchEnd: () => { if (py > 55) { if (sync.username) { queue(0); say(sync.status === 'offline' ? 'You are offline. Changes are saved here.' : 'Checking for changes') } else say('Everything is saved on this device') } pull.current = 0; setPy(0) } }
  const first = !s.onboarded && !(sync.username && !rows.has('settings') && sync.status !== 'offline')
  return <><div className={cx('app', big && 'big', small && 'thin')} aria-hidden={lock.on || undefined}>
    {first ? <Onboarding /> : <><a className="skip" href="#main">Skip to content</a>{big && <Side small={small} flip={() => { localStorage.setItem('side', small ? '' : 'small'); setSmall(!small) }} />}
      <main id="main" ref={main} tabIndex={-1} {...(big ? {} : drag)}>{py > 4 && <div className={cx('pull', py > 55 && 'on')} style={{ height: py }}><Ic n="sync" s={20} /></div>}<Guard at={nav.page + JSON.stringify(nav.p)}><P key={nav.page} /></Guard></main>{!big && <Tabs />}</>}</div>
    {nav.sheets.map(x => { const C = SHEET[x.kind]; return C ? <Guard key={x.id}><C s={x} /></Guard> : null })}
    <Toast />{lock.on && <Lock open={() => { lock.on = false; lk(k => k + 1) }} />}</>
}

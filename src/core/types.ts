// Every piece of user data is one flat "record". The same shape is stored on the
// device (IndexedDB), on the server (D1) and in JSON backups.
export type ISODate = string // YYYY-MM-DD
export type HM = string // HH:mm (24h)

export interface Rule {
  freq: 'day' | 'week' | 'month' | 'year'
  interval?: number
  byDay?: number[] // 0 = Sunday
  byMonthDay?: number[] // -1 = last day
  nth?: { n: number; dow: number } // n = -1 means last
  until?: ISODate
  count?: number
  short?: 'last' | 'skip' // what to do with the 29th–31st in shorter months
}
/** m: minutes before start. d/t: days before, at a time of day. at: exact local date and time. */
export interface Reminder { m?: number; d?: number; t?: HM; at?: string }
export interface Check { id: string; text: string; done?: boolean }

export interface Base { id: string; type: string; created: number; updated: number; deleted?: number }

export interface EventRec extends Base {
  type: 'event'; title: string; date: ISODate; endDate: ISODate; start?: HM; end?: HM; allDay?: boolean; tz?: string
  cat?: string; color?: string; location?: string; notes?: string; priority?: number; reminders?: Reminder[]
  rule?: Rule; exdates?: ISODate[]; overrides?: Record<ISODate, Partial<EventRec>>
  checklist?: Check[]; url?: string; prep?: number; travel?: number; tentative?: boolean; locked?: boolean
  links?: string[]; taskId?: string; uid?: string; importId?: string; doneOn?: ISODate[]
}
export interface TaskRec extends Base {
  type: 'task'; title: string; due?: ISODate; dueTime?: HM; plan?: ISODate; planTime?: HM; est?: number
  priority?: number; cat?: string; notes?: string; checklist?: Check[]; rule?: Rule; listId?: string
  done?: number; someday?: boolean; reminders?: Reminder[]; links?: string[]; goalId?: string; url?: string; anchor?: ISODate
}
export type PayKind = 'bill' | 'subscription' | 'income'
export interface PaymentRec extends Base {
  type: 'payment'; kind: PayKind; name: string; payee?: string; cents: number; currency: string; variable?: boolean
  date: ISODate; rule?: Rule; exdates?: ISODate[]; method?: string; institution?: string; auto?: boolean; cat?: string
  reminders?: Reminder[]; notes?: string; url?: string; state: 'active' | 'paused' | 'cancelled'; stoppedOn?: ISODate
  trialEnd?: ISODate; cancelBy?: ISODate; keep?: 'keep' | 'unsure' | 'cancel'; priceDate?: ISODate; priceCents?: number
  started?: ISODate; links?: string[]
}
export type PayStatus = 'upcoming' | 'scheduled' | 'paid' | 'unpaid' | 'overdue' | 'skipped' | 'cancelled' | 'estimated' | 'pending'
export interface PayStatusRec extends Base { type: 'paystatus'; pid: string; date: ISODate; status: PayStatus; cents?: number; paidOn?: ISODate; txnId?: string }
export interface AdminRec extends Base {
  type: 'admin'; title: string; date: ISODate; cat?: string; rule?: Rule; notes?: string; url?: string
  checklist?: Check[]; reminders?: Reminder[]; done?: number; kind?: 'expires' | 'renewal' | 'birthday' | 'deadline' | 'other'
}
export interface HabitRec extends Base {
  type: 'habit'; title: string; days?: number[]; perWeek?: number; time?: HM; remind?: boolean; paused?: boolean
  cat?: string; streaks?: boolean; routine?: string; order?: number; minutes?: number
}
export interface HabitLogRec extends Base { type: 'habitlog'; hid: string; date: ISODate; state: 'done' | 'skip' | 'none' }
export interface GoalRec extends Base {
  type: 'goal'; title: string; span: 'short' | 'month' | 'year' | 'long' | 'savings' | 'project'; target?: ISODate; notes?: string
  milestones?: Check[]; saveCents?: number; savedCents?: number; done?: number; cat?: string
}
export interface NoteRec extends Base { type: 'note'; title: string; body?: string; list?: 'note' | 'shopping' | 'packing' | 'bucket' | 'list'; items?: Check[]; links?: string[]; pinned?: boolean }
export interface SomedayRec extends Base { type: 'someday'; title: string; group?: string; notes?: string; done?: number }
export interface CatRec extends Base { type: 'category'; name: string; color: string; icon: string; order: number; hidden?: boolean; notify?: Target }
export interface ListRec extends Base { type: 'list'; name: string; order: number }
export interface TemplateRec extends Base { type: 'template'; name: string; of: 'event' | 'task'; data: Record<string, unknown> }
export interface TxnRec extends Base { type: 'txn'; date: ISODate; desc: string; cents: number; institution: string; account?: string; importId: string; cls: TxnClass; cat?: string }
export type TxnClass = 'expense' | 'income' | 'transfer' | 'investment' | 'refund' | 'cardpayment'
export interface ImportRec extends Base { type: 'import'; of: 'txn' | 'ics'; name: string; count: number; skipped: number; institution?: string }
export interface CalRec extends Base { type: 'calendar'; name: string; url: string; color: string; hidden?: boolean }
export interface RemStateRec extends Base { type: 'remstate'; key: string; status: 'dismissed' | 'snoozed' | 'done'; until?: number; title?: string; ref?: string; occ?: string }
export interface DismissRec extends Base { type: 'dismiss'; key: string; until: number }
export interface ConflictRec extends Base { type: 'conflict'; rid: string; field: string; kept: unknown; other: unknown; title: string }

export type Target = 'both' | 'phone' | 'mac' | 'none'
export interface Block { id: string; name: string; days: number[]; start: HM; end: HM; kind: 'work' | 'school' | 'lunch' | 'personal' | 'gym' | 'study'; show?: boolean }
export interface Brief { on: boolean; time: HM; target: Target }
export interface SettingsRec extends Base {
  type: 'settings'; name: string; tz: string; theme: 'auto' | 'light' | 'dark'; accent: string; density: 'comfortable' | 'compact'
  weekStart: 0 | 1 | 6; h24: boolean; currency: string; hideAmounts: boolean
  wake: HM; bed: HM; blocks: Block[]; breakMin: number; maxWork: number; focusStart: HM; focusEnd: HM; daysOff: number[]; buffer: number; travel: number; session: number
  remEvent: Reminder[]; remAllDay: Reminder[]; remTask: Reminder[]; remBill: Reminder[]; remSub: Reminder[]; remAdmin: Reminder[]
  overdue: boolean; quietOn: boolean; quietStart: HM; quietEnd: HM; target: Target; hideMoneyPush: boolean; hideTitles: boolean
  morning: Brief; evening: Brief; weekly: Brief & { dow: number }; monthly: Brief & { dom: number }
  briefParts: string[]; dash: string[]; dashHidden: string[]; hiddenFeatures: string[]; calView: string; showMoney: boolean; showTasks: boolean; showHolidays: boolean; showObservances: boolean
  startCents?: number; startDate?: ISODate; limits: Record<string, number>; rollover: boolean; methods: string[]
  onboarded?: boolean; tipsDone: string[]; feedOff?: string[]; feedMoney?: boolean; feedAmounts?: boolean; feedTasks?: boolean; tzManual?: boolean; appName?: string; feedToken?: string; widgetToken?: string; widgetMoney?: boolean; quickToken?: string
  lastBackup?: number; lockMinutes: number
}
export type AnyRec = EventRec | TaskRec | PaymentRec | PayStatusRec | AdminRec | HabitRec | HabitLogRec | GoalRec | NoteRec | SomedayRec | CatRec | ListRec | TemplateRec | TxnRec | ImportRec | CalRec | RemStateRec | DismissRec | ConflictRec | SettingsRec
export type RecType = AnyRec['type']
export type RecOf<T extends RecType> = Extract<AnyRec, { type: T }>
/** The part of the store that the logic modules need. */
export interface Data { all<T extends RecType>(type: T): RecOf<T>[]; get(id: string): AnyRec | undefined; settings: SettingsRec }

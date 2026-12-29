import { deviceTz } from './dates'
import type { CatRec, SettingsRec } from './types'
const c = (id: string, name: string, color: string, icon: string, order: number): CatRec => ({ id: 'cat:' + id, type: 'category', name, color, icon, order, created: 0, updated: 0 })
export const CATS: CatRec[] = [
  ['appointments', 'Appointments', '#2F6FDE', 'calendar'], ['work', 'Work', '#5457D6', 'briefcase'], ['education', 'Education', '#8A4FD0', 'book'],
  ['personal', 'Personal', '#12908E', 'user'], ['health', 'Health', '#2F9A55', 'heart'], ['gym', 'Gym', '#4E9A2A', 'dumbbell'],
  ['family', 'Family', '#C2556B', 'home'], ['friends', 'Social', '#D9478F', 'users'], ['travel', 'Travel', '#2E9CCB', 'plane'],
  ['finance', 'Finance', '#C07F0A', 'wallet'], ['housing', 'Housing', '#A8642A', 'home'], ['bills', 'Bills', '#B8860B', 'receipt'],
  ['subs', 'Subscriptions', '#B06A1C', 'repeat'], ['important', 'Important dates', '#CC5A2B', 'star'], ['shopping', 'Shopping', '#5E8C3A', 'cart'],
  ['home', 'Home', '#7B7F2B', 'home'], ['goals', 'Goals', '#6B62C9', 'target'], ['urgent', 'Urgent', '#D23B3B', 'alert'], ['other', 'Other', '#70798A', 'tag'],
].map(([a, b, d, e], i) => c(a, b, d, e, i))
export const BRIEF_PARTS = ['events', 'tasks', 'payments', 'free', 'deadlines', 'habits', 'goals']
export const DASH = ['next', 'know', 'schedule', 'tasks', 'payments', 'shortcuts', 'week', 'tomorrow', 'habits']
export const defaults = (): SettingsRec => ({
  id: 'settings', type: 'settings', created: 0, updated: 0, name: '', tz: deviceTz(), theme: 'auto', accent: '#2457D6', density: 'comfortable',
  weekStart: 0, h24: false, currency: 'USD', hideAmounts: false, wake: '07:00', bed: '23:00', blocks: [], breakMin: 10, maxWork: 480, focusStart: '09:00', focusEnd: '12:00',
  daysOff: [], buffer: 10, travel: 20, session: 120,
  remEvent: [{ m: 1440 }, { m: 60 }], remAllDay: [{ d: 1, t: '09:00' }], remTask: [{ d: 1, t: '09:00' }, { d: 0, t: '09:00' }],
  remBill: [{ d: 3, t: '09:00' }, { d: 1, t: '09:00' }, { d: 0, t: '09:00' }], remSub: [{ d: 3, t: '09:00' }, { d: 1, t: '09:00' }],
  remAdmin: [{ d: 30, t: '09:00' }, { d: 7, t: '09:00' }, { d: 0, t: '09:00' }],
  overdue: true, quietOn: true, quietStart: '22:30', quietEnd: '07:00', target: 'both', hideMoneyPush: true, hideTitles: false,
  morning: { on: true, time: '07:30', target: 'both' }, evening: { on: true, time: '21:00', target: 'both' },
  weekly: { on: true, time: '18:00', target: 'both', dow: 0 }, monthly: { on: true, time: '09:00', target: 'both', dom: 1 },
  briefParts: [...BRIEF_PARTS], dash: [...DASH], dashHidden: ['habits'], hiddenFeatures: [], calView: 'month', showMoney: true, showTasks: true, showHolidays: true, showObservances: false,
  limits: {}, rollover: false, methods: ['Wells Fargo', 'Fidelity', 'Cash'], tipsDone: [], lockMinutes: 5,
})

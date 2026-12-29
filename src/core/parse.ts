// Turns a typed sentence into an appointment, task, payment and so on. Rules only, no AI.
import { D, M, MONTHS, Y, addDays, addMonths, cap, dim, dow, eom, hm, mk, mins, sow } from './dates'
import { toCents } from './money'
import { next } from './recur'
import type { HM, ISODate, Reminder, Rule } from './types'

export type Kind = 'event' | 'task' | 'reminder' | 'bill' | 'subscription' | 'income' | 'habit' | 'deadline' | 'important' | 'find' | 'someday' | 'note'
export interface Parsed {
  kind: Kind; title: string; date?: ISODate; endDate?: ISODate; start?: HM; end?: HM; dur?: number; rule?: Rule; cents?: number
  by?: ISODate; trialEnd?: ISODate; perWeek?: number; cat?: string; location?: string; reminders?: Reminder[]; alt?: ISODate; sure: boolean; text: string; variable?: boolean; auto?: boolean; admin?: 'expires' | 'renewal' | 'birthday' | 'other'; priority?: number
}
const DOW = '(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)s?'
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const NUM = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple(?: of)?)'
const ORDW: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, last: -1 }
const DNUM = '(?:\\d{1,2}(?:st|nd|rd|th)?)'
const num = (s: string) => /^\d+$/.test(s) ? +s : ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 } as Record<string, number>)[s.toLowerCase()] ?? 2
const dowOf = (s: string) => ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'].indexOf(s.toLowerCase().slice(0, 2))
const monOf = (s: string) => MONTHS.findIndex(m => m.toLowerCase().startsWith(s.toLowerCase().slice(0, 3))) + 1
const SUBS = /\b(netflix|spotify|hulu|disney\+?|amazon prime|prime video|prime|chatgpt|claude|icloud\+?|apple (?:music|tv\+?|one|arcade)|youtube(?: premium| tv| music)?|hbo(?: max)?|max|paramount\+?|peacock|audible|dropbox|google one|adobe|canva|notion|github|xbox(?: game pass)?|playstation(?: plus)?|nintendo|gym membership|membership|subscription|planet fitness|strava|duolingo|linkedin premium)\b/i
const BILLS = /\b(rent|mortgage|bill|electric(?:ity)?|water|internet|wi-?fi|phone|insurance|loan|tuition|utilit(?:y|ies)|credit card|car payment|gas bill|hoa|dues|fee|payment)\b/i
const VERB = /^(?:buy|get|pick up|finish|complete|submit|call|email|text|message|cancel|clean|wash|book|schedule|make|send|write|read|review|fix|order|return|renew|register|apply|sign|print|pay|do|take out|take|check|prepare|pack|update|study|research|find|organi[sz]e|mail|drop off|start|work on|practice|learn|file|build|plan|ask|reply|respond|replace|cook|vacuum|mow|water|feed|charge|download|install|upload|set up)\b/i
const HABIT = /\b(drink(?:ing)? (?:more )?water|read(?:ing)?|meditat\w*|stretch\w*|journal\w*|walk(?:ing)?|run(?:ning)?|work ?out|exercis\w*|floss\w*|vitamins?|medication|meds|make (?:my )?bed|skincare|push-?ups|yoga|pray\w*|sleep(?:ing)? (?:on time|by)|habit)\b/i
const OCCASION = /\b(holiday|vacation|trip|conference|visit|staycation|festival|wedding|party|camping|retreat|break|appointment|meeting|interview|dentist|doctor|concert|game|graduation|reunion|exam|flight|class|dinner|lunch|brunch|haircut|check-?up|closed|day off)\b/i

export function parse(input: string, now: { date: ISODate; min: number }): Parsed {
  const text = input.trim().replace(/\s+/g, ' '), today = now.date
  let s = ' ' + text.replace(/[“”"]/g, '') + ' '
  const out: Parsed = { kind: 'task', title: text, sure: true, text }
  const take = (re: RegExp): RegExpMatchArray | null => { const m = s.match(re); if (m) s = s.slice(0, m.index!) + ' ' + s.slice(m.index! + m[0].length); return m }
  const has = (re: RegExp) => re.test(text)
  const R = (p: string) => new RegExp(p, 'i')

  // money
  const pm = take(/(?:for |of |is |costs? |at )?\$\s?([\d,]+(?:\.\d{1,2})?)(k)?(?: ?(?:usd|dollars|bucks))?\b/i) || take(/\b([\d,]+(?:\.\d{1,2})?)()\s?(?:dollars|bucks|usd)\b/i)
  if (pm) { const c = toCents(pm[1]); if (c !== null) out.cents = pm[2] ? c * 1000 : c }
  if (take(/\b(?:about|around|roughly|approximately|~)(?=\s)/i) && pm) out.variable = true
  if (take(/\b(?:auto-?pay|automatically|automatic)\b/i)) out.auto = true
  const pri = take(/\s!(high|urgent|important|1|2|3)\b/i) || take(/\b(urgent)\b:?/i)
  if (pri) out.priority = /2/.test(pri[1]) ? 2 : /3/.test(pri[1]) ? 1 : 3

  // reminder offset: "3 days before I get charged"
  const off = take(R(`\\b(${NUM}) (minute|hour|day|week|month)s? before(?: (?:i get charged|it(?: is| renews| starts| ends)?|the (?:charge|renewal|event|appointment)|that|i'm charged))?\\b(?! \\w)`))
  if (off) { const n = num(off[1]), u = off[2].toLowerCase(); out.reminders = [u === 'minute' ? { m: n } : u === 'hour' ? { m: n * 60 } : { d: n * (u === 'day' ? 1 : u === 'week' ? 7 : 30), t: '09:00' }] }

  // times first, so "9 to 5" is not read as dates
  const AP = '\\s?(a\\.?m\\.?|p\\.?m\\.?)', T = `(\\d{1,2})(?::(\\d{2}))?(?:${AP})?`
  const toMin = (h: string, m?: string, ap?: string, guess?: boolean): number | null => {
    let x = +h; const mm = +(m || 0)
    if (x > 24 || mm > 59 || (ap && (x > 12 || x < 1))) return null
    if (ap) x = x % 12 + (/^p/i.test(ap) ? 12 : 0)
    else if (guess && x >= 1 && x <= 7) x += 12
    return x * 60 + mm
  }
  s = s.replace(/\bat noon\b|\bnoon\b/i, 'at 12:00pm').replace(/\bat midnight\b|\bmidnight\b/i, 'at 12:00am')
  const setRange = (a: number, b: number) => { out.start = hm(a); out.end = hm(b) }
  let tr = s.match(R(`\\b(?:from |between |at )?${T}\\s?(?:-|–|to|until|till|and)\\s?${T}(?=[\\s,.!]|$)`))
  if (tr && (tr[3] || tr[6] || tr[2] || tr[5] || /^(from|between) /i.test(tr[0].trim())) && !new RegExp(`(?:${MON}|/)\\s*$`, 'i').test(s.slice(0, tr.index)) && !R(`^\\s*${MON}`).test(s.slice(tr.index! + tr[0].length))) {
    let b = toMin(tr[4], tr[5], tr[6], !tr[6]), a = toMin(tr[1], tr[2], tr[3])
    if (a !== null && b !== null) {
      if (!tr[3] && tr[6]) { const p = toMin(tr[1], tr[2], tr[6])!; a = p < b || b < 720 && p > b ? p : a } // "6-8pm" is evening, "9-5pm" starts in the morning
      if (tr[3] && !tr[6] && b <= a) b = (b + 720) % 1440
      take(R(tr[0].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); setRange(a, b)
    }
  } else {
    const t = take(R(`\\b(?:at |by |@ ?)?(\\d{1,2})(?::(\\d{2}))?${AP}(?=[\\s,.!]|$)`)) || take(/\b(?:at |@ ?)()(\d{1,2}):(\d{2})\b/i) || take(/\b()([01]?\d|2[0-3]):([0-5]\d)\b/i) || take(/(?:\bat |@ ?)()(\d{1,2})(?=[\s,.!]|$)(?!\s?(?:st|nd|rd|th|%|\/))/i)
    if (t) { const v = t[1] ? toMin(t[1], t[2], t[3]) : toMin(t[2], t[3], undefined, !t[3] || t[2].length === 1); if (v !== null) out.start = hm(v) }
  }

  // how long
  const du = take(R(`\\b(?:for )?(?:about )?(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|half an?)[\\s-]?(hours?|hrs?|h|minutes?|mins?|min)(?: and (\\d+) ?(?:minutes?|mins?))?(?: long)?\\b(?! (?:before|ago))`))
  if (du) {
    const n = /^half/i.test(du[1]) ? 0.5 : /^\d/.test(du[1]) ? +du[1] : num(du[1])
    if (/\bin $/i.test(s.slice(0, du.index))) { const t = now.min + Math.round(n * (/^h/i.test(du[2]) ? 60 : 1)); out.start = hm(t); out.date = addDays(today, Math.floor(t / 1440)); s = s.replace(/\bin\s+/i, ' ') }
    else out.dur = Math.round(n * (/^h/i.test(du[2]) ? 60 : 1)) + +(du[3] || 0)
  }

  // repeats
  const ruleDows = (str: string) => [...new Set([...str.matchAll(R(DOW).source ? new RegExp('\\b' + DOW + '\\b', 'gi') : /x/g)].map(m => dowOf(m[0])))]
  const listRe = `${DOW}(?:(?:\\s*,\\s*(?:and )?|\\s+and\\s+|\\s*&\\s*|\\s*/\\s*|\\s+)${DOW})+`
  let m: RegExpMatchArray | null
  if ((m = take(R(`\\b(${NUM}|once|twice)(?: times?)?(?: a| per| each| every) week\\b`)))) { out.perWeek = /once/i.test(m[1]) ? 1 : /twice/i.test(m[1]) ? 2 : num(m[1]) }
  else if ((m = take(R(`\\b(?:on )?(?:the )?(first|second|third|fourth|last) (${DOW}) (?:of|in) (?:every|each|the) month\\b`)))) out.rule = { freq: 'month', nth: { n: ORDW[m[1].toLowerCase()], dow: dowOf(m[2]) } }
  else if (take(/\b(?:on )?(?:the )?(?:last day|end) of (?:every|each|the) month\b|\bmonth-?end\b/i)) out.rule = { freq: 'month', byMonthDay: [-1] }
  else if ((m = take(R(`\\b(?:on )?(?:the )?(first|${DNUM})(?: day)?(?:\\s*(?:and|&|,)\\s*(?:the )?(${DNUM}|last))? (?:of )?(?:every|each|the) month\\b`))) || (m = take(R(`\\b(?:every month|monthly|each month) on (?:the )?(first|last|${DNUM})(?:\\s*(?:and|&)\\s*(?:the )?(${DNUM}))?\\b`)))) out.rule = { freq: 'month', byMonthDay: [m[1], m[2]].filter(Boolean).map(x => /first/i.test(x) ? 1 : /last/i.test(x) ? -1 : parseInt(x)) }
  else if (take(/\btwice (?:a|per) month\b|\bsemi-?monthly\b|\btwice-monthly\b/i)) out.rule = { freq: 'month', byMonthDay: [1, 15] }
  else if (take(/\b(?:every|each) (?:week ?day|workday)s?\b|\b(?:on )?weekdays\b/i)) out.rule = { freq: 'week', byDay: [1, 2, 3, 4, 5] }
  else if (take(/\b(?:every|each) weekend\b|\bon weekends\b/i)) out.rule = { freq: 'week', byDay: [0, 6] }
  else if ((m = take(R(`\\b(?:every |each )?(${DOW}) (?:to|through|thru|-|–) (${DOW})\\b`)))) { const a = dowOf(m[1]), b = dowOf(m[2]), l = []; for (let x = a; ; x = (x + 1) % 7) { l.push(x); if (x === b) break } out.rule = { freq: 'week', byDay: l } }
  else if ((m = take(R(`\\b(?:every|each) (?:(other|second) |(${NUM}|third|fourth) weeks? on )?(${listRe}|${DOW})\\b`)))) out.rule = { freq: 'week', interval: m[1] ? 2 : m[2] ? (ORDW[m[2].toLowerCase()] ?? num(m[2])) : 1, byDay: ruleDows(m[3]) }
  else if ((m = take(R(`\\b(?:on )?(${listRe})\\b`)))) out.rule = { freq: 'week', byDay: ruleDows(m[1]) }
  else if ((m = take(R(`\\b(?:on )(${DOW.replace(/s\?$/, 's')})\\b`)))) out.rule = { freq: 'week', byDay: ruleDows(m[1]) }
  else if ((m = take(R(`\\bevery (other )?(?:(${NUM}) )?(day|week|month|quarter|year)s?\\b`))) || (m = take(/\b(?:each|per|an?)()() (day|week|month|quarter|year)\b(?! before)/i))) { const u = m[3].toLowerCase(), n = m[1] ? 2 : m[2] ? num(m[2]) : 1; out.rule = { freq: u === 'quarter' ? 'month' : u as Rule['freq'], interval: u === 'quarter' ? n * 3 : n } }
  else if ((m = take(/\b(daily|weekly|bi-?weekly|fortnightly|monthly|bi-?monthly|quarterly|yearly|annual(?:ly)?|semi-?annual(?:ly)?|every ?day)\b/i))) {
    const w = m[1].toLowerCase().replace(/[- ]/g, '')
    out.rule = ({ daily: { freq: 'day' }, everyday: { freq: 'day' }, weekly: { freq: 'week' }, biweekly: { freq: 'week', interval: 2 }, fortnightly: { freq: 'week', interval: 2 }, monthly: { freq: 'month' }, bimonthly: { freq: 'month', interval: 2 }, quarterly: { freq: 'month', interval: 3 } } as Record<string, Rule>)[w] ?? { freq: w.startsWith('semi') ? 'month' : 'year', interval: w.startsWith('semi') ? 6 : 1 }
  }
  if (out.rule?.interval === 1) delete out.rule.interval
  if (out.rule && (m = take(R(`\\bfor (?:the next )?(${NUM}) (times|occurrences|sessions|payments)\\b`)))) out.rule.count = num(m[1])
  const forSpan = out.rule ? take(R(`\\bfor (?:the next )?(${NUM}) (day|week|month|year)s?\\b`)) : null

  // dates
  const year = (y: string | undefined, mo: number, d: number) => { if (y) return +y < 100 ? 2000 + +y : +y; const x = mk(Y(today), mo, d); return x < today ? Y(today) + 1 : Y(today) }
  const ok = (y: number, mo: number, d: number) => mo >= 1 && mo <= 12 && d >= 1 && d <= dim(y, mo) ? mk(y, mo, d) : undefined
  const md = `(${MON}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?!:|\\d)(?:,? (\\d{4}))?`
  const pats: [string, (g: string[]) => ISODate | undefined, boolean?][] = [
    ['(\\d{4})-(\\d\\d)-(\\d\\d)', g => ok(+g[0], +g[1], +g[2])],
    [md, g => ok(year(g[2], monOf(g[0]), +g[1]), monOf(g[0]), +g[1])],
    [`(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MON})(?:,? (\\d{4}))?`, g => ok(year(g[2], monOf(g[1]), +g[0]), monOf(g[1]), +g[0])],
    ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', g => ok(year(g[2], +g[0], +g[1]), +g[0], +g[1])],
    ['(?:the )?day after tomorrow', () => addDays(today, 2)], ['tomorrow|tmrw?|tmw', () => addDays(today, 1)], ['today|tonight|this (?:morning|afternoon|evening)', () => today],
    ['next weekend', () => addDays(sow(today, 1), 12)], ['(?:this |the )?weekend', () => dow(today) === 0 || dow(today) === 6 ? today : addDays(sow(today, 1), 5)],
    [`next (${DOW})`, g => { const d = addDays(sow(today, 1), 7 + (dowOf(g[0]) + 6) % 7), a = addDays(d, -7); if (a > today) out.alt = a; return d }],
    [`(?:this |coming |this coming )?(${DOW})`, g => addDays(today, ((dowOf(g[0]) - dow(today) + 7) % 7) || 7)],
    ['next week', () => addDays(sow(today, 1), 7)], ['next month', () => addMonths(mk(Y(today), M(today), 1), 1)], ['next year', () => mk(Y(today) + 1, 1, 1)],
    [`in (?:about )?(?:a )?(${NUM}) (day|week|month|year)s?(?: time)?`, g => { const n = num(g[0]), u = g[1].toLowerCase(); return u === 'day' ? addDays(today, n) : u === 'week' ? addDays(today, n * 7) : addMonths(today, u === 'month' ? n : n * 12) }],
    [`(${NUM}) (day|week|month|year)s? from (?:now|today)`, g => { const n = num(g[0]), u = g[1].toLowerCase(); return u === 'day' ? addDays(today, n) : u === 'week' ? addDays(today, n * 7) : addMonths(today, u === 'month' ? n : n * 12) }],
    ['(?:the )?end of (?:the |this )?month', () => eom(today)], ['(?:the )?end of (?:the |this )?(?:week|day)', () => addDays(sow(today, 1), 6)], ['this week', () => addDays(sow(today, 1), 6)], ['this month', () => eom(today)],
    ['the first(?: of the month| of next month)?', () => D(today) === 1 ? today : addMonths(mk(Y(today), M(today), 1), 1)],
    ['(?:the )?(\\d{1,2})(?:st|nd|rd|th)(?: of (?:the|this) month)?', g => { const n = +g[0]; if (n < 1 || n > 31) return; for (let i = 0; i < 3; i++) { const b = addMonths(mk(Y(today), M(today), 1), i); if (n <= dim(Y(b), M(b))) { const x = mk(Y(b), M(b), n); if (x >= today) return x } } }],
  ]
  let isWeekSpan = false
  const date = (pre: string): ISODate | undefined => { // earliest-listed pattern wins
    for (const [p, f] of pats) {
      const re = R(`${pre}(?:${p})(?=[\\s,.!?;]|$)`), mm = s.match(re)
      if (!mm) continue
      const v = f(mm.slice(1).filter((x, i, a) => x !== undefined || i < a.length) as string[])
      if (v) { isWeekSpan = /this week|this month|weekend/i.test(p); s = s.slice(0, mm.index) + ' ' + s.slice(mm.index! + mm[0].length); return v }
    }
  }
  if (out.rule && (m = s.match(/\b(?:until|till|through|ending|ends)\b/i))) { const u = date('\\b(?:until|till|through|ending|ends)(?: on)? '); if (u) out.rule.until = u }
  // "July 10-20" and "July 10 to July 20"
  const sm = take(R(`\\b(?:from )?(${MON}) (\\d{1,2})(?:st|nd|rd|th)? ?(?:-|–|to|through|until) ?(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|:|\\s?[ap]m)(?:,? (\\d{4}))?\\b`))
  if (sm) { const mo = monOf(sm[1]), y = year(sm[4], mo, +sm[3]); out.date = ok(y, mo, +sm[2]); out.endDate = ok(y, mo, +sm[3]) }
  if (!out.date) {
    const fr = s.match(/\bfrom /i) ? date('\\bfrom ') : undefined
    if (fr) { out.date = fr; const e = date('^.*?\\b(?:to|until|till|through) ') ; if (e) { out.endDate = e < fr ? addMonths(e, 12) : e; const left = text.match(/^(.*?)\bfrom /i); s = ' ' + (left?.[1] ?? s) + ' ' } }
  }
  const by = date('\\b(?:before|by|due(?: on| by)?|no later than|deadline(?: is| on)?) ')
  if (by) { out.by = /\bbefore\b/i.test(text) && !has(/\bdue\b/i) ? addDays(by, -1) : by; if (out.by < today) out.by = by }
  const yearly = has(/\b(birthday|anniversary|bday)\b/i)
  if (!out.date) { const d = date('\\b(?:on |starting(?: on)? |beginning |from |this )?'); if (d) out.date = d }
  if (!out.date && !by) { const d2 = date('\\b(?:expires?|ends?)(?: on)? '); if (d2) out.date = d2 }
  if (isWeekSpan && out.date && has(/\bthis (?:week|month)\b/i) && !out.start) { out.by ??= out.date; delete out.date }

  const part = take(/\b(?:in the |this |every )?(morning|afternoon|evening|night)\b/i)
  if (has(/\btonight\b/i) && !out.start && out.date) out.start = '19:00'
  else if (part && !out.start && !out.rule) out.start = ({ morning: '09:00', afternoon: '14:00', evening: '18:00', night: '20:00' } as Record<string, HM>)[part[1].toLowerCase()]
  if (part && out.start && /evening|night|afternoon/i.test(part[1]) && mins(out.start) < 720 && !/am\b/i.test(text)) out.start = hm(mins(out.start) + 720)
  if (out.start && !out.end && out.dur) out.end = hm(mins(out.start) + out.dur)

  // first date of a repeat
  if (yearly && !out.rule) out.rule = { freq: 'year' }
  if (out.rule) {
    const r = out.rule, base = out.date ?? today
    if (r.freq === 'month' && !r.nth && !r.byMonthDay && out.date) r.byMonthDay = [D(out.date)]
    if (r.freq === 'week' && !r.byDay) r.byDay = [dow(base)]
    if (r.freq === 'month' && r.byMonthDay?.length === 1 && r.byMonthDay[0] > 0) { const b = mk(Y(base), M(base), 1); const c = r.byMonthDay[0]; const x = mk(Y(b), M(b), Math.min(c, dim(Y(b), M(b)))); out.date = x >= base ? x : (() => { const n = addMonths(b, 1); return mk(Y(n), M(n), Math.min(c, dim(Y(n), M(n)))) })() }
    else if (!(r.freq === 'week' && (r.interval || 1) > 1)) out.date = next(r.freq === 'month' ? mk(Y(base), M(base), 1) : base, { ...r, until: undefined, count: undefined }, base) ?? base
    else out.date = addDays(base, Math.min(...r.byDay!.map(x => (x - dow(base) + 7) % 7)))
    // starting on the first real occurrence keeps every-other-week patterns aligned
    if (r.freq === 'week' && out.start && out.date === today && mins(out.start) < now.min && !(r.interval && r.interval > 1)) out.date = next(today, r, addDays(today, 1)) ?? out.date
    if (forSpan) { const n = num(forSpan[1]), u = forSpan[2].toLowerCase(); r.until = addDays(u === 'day' ? addDays(out.date!, n) : u === 'week' ? addDays(out.date!, n * 7) : addMonths(out.date!, u === 'month' ? n : n * 12), -1) }
  }
  if (out.start && !out.date && !out.by) out.date = mins(out.start) > now.min ? today : addDays(today, 1)

  // what kind of thing is it?
  const remind = has(/\b(?:remind(?: me)?|reminder|don'?t (?:let me )?forget|remember to)\b/i)
  const expires = has(/\b(expires?|expiration|expiry|renewal|registration|lease (?:ends?|is up)|warranty)\b/i)
  const trial = has(/\bfree trial\b|\btrial\b/i)
  if (has(/^\s*(?:find(?: me)?|when (?:can|do) i have|schedule)\b.*(?:time|\d+(?:\.\d+)? ?(?:h|hour|min)|an hour)/i) && out.dur) out.kind = 'find'
  else if (has(/\b(?:someday|one day|bucket list)\b/i)) { out.kind = 'someday'; take(/\b(?:someday|one day|bucket list:?)\b/i) }
  else if (has(/^note[: ]/i)) out.kind = 'note'
  else if (has(/^(?:i(?:'m| am| get| got)? )?paid\s+\$?[\d,.]+k?\b(?!.*\b(?:for|to)\b)|\b(?:get paid|paycheck|pay ?day|salary|wages|direct deposit|income|i(?:'ll)? (?:earn|receive|make)|reimburse(?:ment|d))\b/i) && !remind) out.kind = 'income'
  else if (trial && !remind) { out.kind = 'subscription'; out.trialEnd = out.by ?? out.date; out.date = out.trialEnd; delete out.by; out.rule ??= { freq: 'month' } }
  else if (!remind && (out.cents !== undefined && (has(/\bcharges? me\b|\bsubscri/i) || SUBS.test(text)) && !/\bbill\b/i.test(text))) out.kind = 'subscription'
  else if (out.cents !== undefined || (!remind && has(/\b(?:pay|bill)\b/i) && BILLS.test(text) && (out.rule || !has(/^pay\b.*\b(?:mom|dad|back)\b/i)) && (out.rule || out.date || out.by))) out.kind = remind && out.cents === undefined ? 'reminder' : 'bill'
  else if (yearly) { out.kind = 'important'; out.admin = 'birthday' }
  else if (expires && !VERB.test(text.replace(/^(?:remind me to|i need to)\s+/i, '')) && (out.date || out.by)) { out.kind = 'important'; out.admin = 'expires'; out.date ??= out.by }
  else if (remind) out.kind = 'reminder'
  else if (out.perWeek) out.kind = 'habit'
  else if (has(/\b(?:due|deadline)\b/i) || (out.by && !out.start && !out.dur)) out.kind = out.by && !has(/\bdue|deadline\b/i) ? 'task' : 'deadline'
  else if (out.start) out.kind = 'event'
  else if (out.endDate) out.kind = 'event'
  else if (out.rule?.freq === 'day' || (out.rule && has(/\bhabit\b/i)) || (out.rule?.freq === 'week' && HABIT.test(text) && !out.dur)) out.kind = 'habit'
  else if (out.date && !out.dur && (OCCASION.test(text) && !VERB.test(text.replace(/^i (?:need|have|want) to\s+/i, '')))) out.kind = 'event'
  else if (out.date && !out.rule && !out.dur && !VERB.test(text.replace(/^i (?:need|have|want) to\s+/i, '')) && text.split(' ').length <= 8 && !has(/^i (?:need|have) to\b/i)) out.kind = 'event'
  else out.kind = 'task'
  if (remind && has(/\bcancel\b/i) && out.cents === undefined) out.priority ??= 2

  // where
  if (out.kind === 'event') { const l = s.match(/\s(?:at|@) (?!the end)([A-Za-z][\w'&. ]{2,40}?)(?=\s*$|,)/); if (l) { out.location = cap(l[1].trim()); s = s.slice(0, l.index) + ' ' + s.slice(l.index! + l[0].length) } }

  // tidy the title
  let t = s.replace(/\s+/g, ' ').trim()
  const lead = /^(?:please |can you |hey |note[: ]+|remind(?:er)?(?: me)?(?: to| about| that)?|don'?t (?:let me )?forget(?: to)?|remember to|i(?:'m| am) (?:going to|having)|i (?:need|have|want|got) (?:to )?|i(?:'ve| have) got (?:an? )?|add(?: an?)?(?: event| task| appointment)?|schedule|find(?: me)?|time (?:to|for)|to (?=\w)|my |have |an? (?=\w+ (?:appointment|meeting)))\s*/i
  for (let i = 0; i < 4 && lead.test(t) && t.replace(lead, '').trim(); i++) t = t.replace(lead, '')
  if (out.kind === 'bill' || out.kind === 'subscription') t = t.replace(/^(?:pay(?:ing)?(?: for| my| the)?|my)\s+/i, '').replace(/\b(?:charges? me|costs? me|costs?|(?:gets?|is|are) (?:charged|due)|will be)\b/gi, ' ').replace(/\b(?:free )?trial(?: ends?| expires?| is up)?\b/i, ' ').replace(/\bsubscription\b/i, x => t.split(' ').length > 1 ? ' ' : x)
  if (out.kind === 'income') t = /pay|paid|earn|make|salary|wage/i.test(t) && !/from /i.test(t) ? 'Paycheck' : t.replace(/\b(?:i )?(?:get paid|receive|paycheck)\b/i, ' ')
  if (out.kind === 'deadline') t = t.replace(/\b(?:is |are )?(?:due|deadline)\b/i, ' ')
  if (out.kind === 'habit') t = t.replace(/^habit[: ]+/i, '')
  const tail = /\s*(?:\b(?:on|at|by|for|from|to|in|the|of|is|are|and|every|each|starting|until|before|due|a|an)|[,.;:–-])\s*$/i
  t = t.replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 6 && tail.test(t); i++) t = t.replace(tail, '')
  t = t.replace(/^(?:for|on|at|in|of|is|and|from)\s+(?=\S)/i, '').replace(/^my\s+/i, '').trim()
  if (out.kind === 'important' && out.admin === 'expires') t = t.replace(/\s+(?:is up|expires?|ends?)$/i, m => /lease/i.test(t) ? ' ends' : ' expires').replace(/^(\w+)$/, '$1')
  out.title = cap(t) || (out.kind === 'income' ? 'Paycheck' : out.kind === 'bill' ? 'Payment' : '')
  if (!out.title) { out.title = text; out.sure = false }

  if (out.reminders && out.kind === 'reminder' && out.start) { /* keep both */ }
  if (/\b(?:morning|evening|night)$/i.test(out.title) === false && out.title.length > 120) out.sure = false
  out.cat = category(text, out.kind)
  if (out.kind === 'subscription' && out.auto === undefined) out.auto = true
  if ((out.kind === 'bill' || out.kind === 'subscription' || out.kind === 'income') && (out.cents === undefined || !out.date)) out.sure = false
  if ((out.kind === 'subscription') && out.date && !out.rule) out.rule = { freq: 'month', byMonthDay: [D(out.date)] }
  if (out.kind === 'bill' && !out.date && out.by) { out.date = out.by; delete out.by }
  return out
}
export function category(t: string, k?: Kind): string | undefined {
  if (k === 'subscription') return 'cat:subs'
  if (k === 'income') return 'cat:finance'
  const m: [RegExp, string][] = [[/\brent|mortgage|lease|landlord\b/i, 'housing'], [/\b(gym|workout|work out|lift|leg day|yoga|run|pilates)\b/i, 'gym'], [/\b(birthday|anniversary|passport|licen[sc]e|visa|registration|expires?)\b/i, 'important'],
    [/\b(dentist|doctor|physician|therap\w*|checkup|check-up|medication|hospital|prescription|eye exam|vaccin\w*)\b/i, 'health'], [/\b(study|class|exam|assignment|homework|lecture|essay|quiz|midterm|final|tuition|professor|lab|university|college)\b/i, 'education'],
    [/\b(work|shift|meeting|client|standup|interview|office|deadline|report)\b/i, 'work'], [/\b(flight|trip|vacation|holiday|hotel|airport|travel)\b/i, 'travel'], [/\b(friends?|party|drinks|hang ?out|date night|concert)\b/i, 'friends'], [/\b(mom|dad|mother|father|sister|brother|family|grandma|grandpa|cousin)\b/i, 'family'],
    [/\b(groceries|grocery|shopping|buy)\b/i, 'shopping'], [/\b(clean|laundry|vacuum|dishes|trash|repair|plumber)\b/i, 'home'], [/\b(tax(?:es)?|bank|budget|credit)\b/i, 'finance']]
  if (k === 'bill') return /\brent|mortgage\b/i.test(t) ? 'cat:housing' : 'cat:bills'
  const f = m.find(([r]) => r.test(t))
  return f ? 'cat:' + f[1] : k === 'event' ? 'cat:appointments' : k === 'important' ? 'cat:important' : undefined
}

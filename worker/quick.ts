import { CATS, defaults } from '../src/core/defaults'
import { fmtTime, local, rel } from '../src/core/dates'
import { make } from '../src/core/make'
import { fmt } from '../src/core/money'
import { parse } from '../src/core/parse'
import { reminders } from '../src/core/remind'
import type { AnyRec, Data, SettingsRec } from '../src/core/types'
import type { Env } from './index'

/** "Hey Siri, add to DayPilot": understands the sentence, saves it and answers in one line. */
export async function quickAdd(env: Env, uid: string, b: { text?: unknown }, json: (x: unknown, s?: number) => Response): Promise<Response> {
  const text = String(b.text ?? '').trim().slice(0, 500)
  if (!text) return json({ say: 'I did not catch that. Try again.' }, 400)
  const row = await env.DB.prepare("SELECT data FROM records WHERE user_id=? AND id='settings'").bind(uid).first<{ data: string }>()
  const s: SettingsRec = { ...defaults(), ...(row ? JSON.parse(row.data) : {}) }, now = Date.now(), l = local(now, s.tz)
  let p = parse(text, l), r = p.kind === 'find' ? null : make(p, s)
  if (!r) { p = { ...p, kind: 'task' }; r = make({ ...p, title: p.title || text }, s)! }
  const data: Data = { all: (t => t === r!.type ? [r!] : t === 'category' ? CATS : []) as Data['all'], get: () => undefined, settings: { ...s, morning: { ...s.morning, on: false }, evening: { ...s.evening, on: false }, weekly: { ...s.weekly, on: false }, monthly: { ...s.monthly, on: false } } }
  const list = reminders(data, now).filter(x => x.target !== 'none').slice(0, 60)
  const { id, type, updated, ...rest } = r as AnyRec & Record<string, unknown>
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET seq=seq+1 WHERE id=?').bind(uid),
    env.DB.prepare('INSERT INTO records(user_id,id,type,data,seq,updated) SELECT ?1,?2,?3,?4,seq,?5 FROM users WHERE id=?1').bind(uid, id, type, JSON.stringify({ ...rest, id, type, updated }), updated),
    env.DB.prepare(`INSERT OR IGNORE INTO reminders(user_id,key,fire_at,next_at,title,body,url,target,ref,occ,kind) SELECT ?1,value->>'$.key',value->>'$.fire',value->>'$.fire',value->>'$.title',value->>'$.body',value->>'$.url',value->>'$.target',value->>'$.ref',value->>'$.occ',value->>'$.kind' FROM json_each(?2)`).bind(uid, JSON.stringify(list)),
  ])
  const date = p.date ?? p.by, what = ({ event: 'appointment', bill: 'payment', important: 'important date', deadline: 'deadline', someday: 'Someday idea' } as Record<string, string>)[p.kind] ?? p.kind
  const say = `Added ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what}: ${p.title}${p.cents !== undefined ? ', ' + fmt(p.cents, s.currency) : ''}${date ? ', ' + rel(date, l.date) : ''}${p.start ? ' at ' + fmtTime(p.start, s.h24) : ''}.`
  return json({ ok: true, say })
}

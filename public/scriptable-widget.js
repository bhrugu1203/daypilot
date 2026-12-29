// DayPilot widget for the free Scriptable app. Copy it from DayPilot > Settings > Integrations > Widgets,
// so your own private link is filled in for you. Set the widget's Parameter to: day, tasks, money or add.
const SITE = '__URL__', KEY = '__KEY__', KIND = (args.widgetParameter || '__KIND__').trim().toLowerCase()
const size = config.widgetFamily || 'medium', fm = FileManager.local(), saved = fm.joinPath(fm.documentsDirectory(), 'daypilot.json')
let d = null, old = false
try {
  const r = new Request(SITE + '/api/widget'); r.headers = { Authorization: 'Bearer ' + KEY }; r.timeoutInterval = 12
  const j = await r.loadJSON(); if (!j.days) throw new Error(j.error || 'No data yet'); d = j; fm.writeString(saved, JSON.stringify(j))
} catch (e) { old = true; if (fm.fileExists(saved)) d = JSON.parse(fm.readString(saved)) }

const both = (a, b) => Color.dynamic(new Color(a), new Color(b)), ink = both('#151A23', '#EEF1F6'), mut = both('#5C6675', '#98A2B3'), red = both('#C42B2B', '#FF8079')
const w = new ListWidget(); w.backgroundColor = both('#FFFFFF', '#171B22'); w.setPadding(14, 15, 12, 15); w.url = SITE + (KIND === 'add' ? '/?add' : KIND === 'tasks' ? '/?go=tasks' : KIND === 'money' ? '/?go=money' : '/')
const text = (box, s, f, c = ink, lines = 1) => { const t = box.addText(String(s)); t.font = f; t.textColor = c; t.lineLimit = lines; return t }
const line = (title, side, color, late) => {
  const r = w.addStack(); r.centerAlignContent(); r.spacing = 7
  if (color) { const b = r.addStack(); b.size = new Size(3, 15); b.cornerRadius = 1.5; b.backgroundColor = new Color(color) }
  text(r, title, Font.systemFont(14)); r.addSpacer(); if (side) text(r, side, Font.systemFont(12), late ? red : mut); w.addSpacer(5)
}
const today = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: d.tz, year: 'numeric', month: '2-digit', day: '2-digit' }); return f.format(new Date()) }
const mins = () => { const p = new Intl.DateTimeFormat('en-US', { timeZone: d.tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()), g = k => +p.find(x => x.type === k).value; return g('hour') * 60 + g('minute') }

if (KIND === 'add') { w.addSpacer(); text(w, '+', Font.boldRoundedSystemFont(44), new Color(d ? d.accent : '#2457D6')); text(w, 'Add to DayPilot', Font.semiboldSystemFont(15)); w.addSpacer() }
else if (!d) { text(w, 'DayPilot', Font.semiboldSystemFont(15)); w.addSpacer(4); text(w, 'Open DayPilot once, then copy the widget again if this stays.', Font.systemFont(13), mut, 4); w.addSpacer() }
else {
  const day = d.days.find(x => x.date === today()), n = size === 'large' ? 9 : size === 'small' ? 3 : 4, dt = new Date(), acc = new Color(d.accent)
  const h = w.addStack(); h.centerAlignContent(); const df = new DateFormatter(); df.dateFormat = size === 'small' ? 'EEE d' : 'EEEE, MMMM d'
  text(h, KIND === 'tasks' ? 'Tasks' : KIND === 'money' ? 'Coming up' : df.string(dt), Font.boldRoundedSystemFont(size === 'small' ? 17 : 18), KIND === 'day' ? acc : ink); h.addSpacer(); if (old) text(h, 'Offline', Font.systemFont(11), mut); w.addSpacer(8)
  if (!day) text(w, 'Open DayPilot to refresh your plan.', Font.systemFont(13), mut, 3)
  else if (KIND === 'tasks') { day.tk.slice(0, n).forEach(t => line(t.t, t.late ? 'Late' : '', null, t.late)); if (!day.tk.length) text(w, 'No tasks left today.', Font.systemFont(14), mut, 2) }
  else if (KIND === 'money') { day.pay.slice(0, n).forEach(p => line(p.t, [p.a, p.d].filter(Boolean).join(' '), null)); if (!day.pay.length) text(w, 'Nothing to pay in the next 7 days.', Font.systemFont(14), mut, 3) }
  else {
    const left = day.ev.filter(e => e.s === undefined || (e.e === undefined ? e.s : e.e) > mins()), ev = left.slice(0, n)
    ev.forEach(e => line(e.t, e.at, e.c)); let room = n - ev.length
    if (!ev.length) { text(w, day.ev.length ? 'Done for today.' : 'Nothing scheduled.', Font.systemFont(14), mut, 2); w.addSpacer(6); room-- }
    if (size !== 'small') { day.tk.slice(0, Math.max(0, room)).forEach(t => line('○ ' + t.t, t.late ? 'Late' : '', null, t.late)); room -= day.tk.length; if (room > 0 || size === 'large') day.pay.slice(0, Math.max(size === 'large' ? 2 : 0, room)).forEach(p => line(p.t, [p.a, p.d].filter(Boolean).join(' '), null)) }
  }
  w.addSpacer()
}
w.refreshAfterDate = new Date(Date.now() + 15 * 60000)
Script.setWidget(w); if (!config.runsInWidget) await w.presentMedium(); Script.complete()

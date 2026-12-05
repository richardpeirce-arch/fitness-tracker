'use client'
import { useState, useEffect, useRef } from 'react'
import styles from './page.module.css'
import NewExercisePanel from './components/NewExercisePanel'
import ProgrammeDay, { defaultDraft } from './components/ProgrammeDay'
import {
  CARDIO_TYPES, CARDIO_ZONES, MEASURE_LABEL, categoriesFrom, namesInCategory, findLibrary, measureOf,
  fmtFigures, fmtCardio, fmtDate, listDays, buildDayRows, programmeContext,
} from './lib/exercises'

// Exercise names, categories and measures live in the ExerciseLibrary tab of the Sheet.
const PILATES_FOCUS = ['Full body','Core focus','Legs focus','Upper body focus','Glutes focus']
const AMOUNT_PLACEHOLDER = { reps: '10', seconds: '30', metres: '20' }
const EMPTY_EX_DRAFT = { category: 'Push', name: '', sets: '', amount: '', kg: '', rpe: '' }
const SESSION_TYPES = ['Strength','Pilates','Cardio','Mixed']

const BADGE = {
  Push: { bg: '#dbeafe', color: '#1e40af' },
  Pull: { bg: '#ede9fe', color: '#5b21b6' },
  Legs: { bg: '#dcfce7', color: '#166534' },
  Core: { bg: '#fef3c7', color: '#92400e' },
  Pilates: { bg: '#fce7f3', color: '#9d174d' },
  Cardio: { bg: '#d1fae5', color: '#065f46' },
  Strength: { bg: '#e0f2fe', color: '#0369a1' },
  Mixed: { bg: '#f3f4f6', color: '#374151' },
}

function todayStr() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' }) }
function rpeColor(r) { return +r >= 8 ? '#dc2626' : +r >= 6 ? '#d97706' : '#16a34a' }

function sleepOpportunityMinutes(lightsOut, wakeTime) {
  if (!lightsOut || !wakeTime) return null
  const [oh, om] = lightsOut.split(':').map(Number)
  const [wh, wm] = wakeTime.split(':').map(Number)
  if ([oh, om, wh, wm].some(Number.isNaN)) return null
  let mins = (wh * 60 + wm) - (oh * 60 + om)
  if (mins <= 0) mins += 24 * 60
  return mins
}

function fmtMinutes(mins) {
  if (mins == null || Number.isNaN(mins)) return null
  const h = Math.floor(mins / 60), m = Math.round(mins % 60)
  return `${h}h ${m}m`
}

function timeInBed(lightsOut, wakeTime) {
  return fmtMinutes(sleepOpportunityMinutes(lightsOut, wakeTime))
}

function minutesSinceMidnight(hhmm) {
  if (!hhmm) return null
  const [h, m] = hhmm.split(':').map(Number)
  if ([h, m].some(Number.isNaN)) return null
  return h * 60 + m
}

const DEFAULT_PROFILE = {
  age: '42',
  experience: '12 years training, less frequently in the last 6 since having kids',
  injuries: 'Left shoulder — multiple surgeries, now stable. Shoulder stability work important. Lower back can be tight — pilates helps.',
  goals: 'Healthspan and longevity. Support a stressful job and family life. General health and consistency, not athletic performance.',
  notes: '',
  targetBedtime: '21:30',
}

const WOKEN_BY_OPTIONS = ['Kids', 'Cat', 'Self', 'Alarm']

const SCORE_DEFINITIONS = {
  quality: [
    'Very poor: barely slept or badly broken; woke exhausted',
    'Poor: short or repeatedly broken; tired all morning',
    'OK: some disruption; adequate but not refreshed',
    'Good: little disruption; woke reasonably refreshed',
    'Excellent: slept through or close to it; woke properly refreshed',
  ],
  energy: [
    'Drained: running on empty; training would be a struggle',
    'Low: flat and tired; light session at most',
    'OK: normal baseline; fine for a standard session',
    'Good: fresh and alert; ready for a solid session',
    'Great: sharp and energetic; ready to push',
  ],
  stress: [
    'Calm: nothing weighing on me',
    'Mild: normal background load, easily managed',
    'Moderate: noticeable pressure; on my mind',
    'High: hard to switch off; affecting mood or focus',
    'Very high: overwhelmed or close to it',
  ],
}

function ScoreLegend({ kind }) {
  return (
    <div style={{ fontSize: 11, color: '#888', lineHeight: 1.5, margin: '2px 0 10px' }}>
      {SCORE_DEFINITIONS[kind].map((d, i) => <div key={i}>{i + 1} = {d}</div>)}
    </div>
  )
}

function api(action, data = {}) {
  return fetch('/api/sheets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
  }).then(r => r.json())
}

const ACTIVE_SESSION_KEY = 'ft_active_session'

function getStoredActiveSession() {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

function setStoredActiveSession(session) {
  try {
    if (session) localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(ACTIVE_SESSION_KEY)
  } catch {}
}

// Exercise row as stored in the Exercises sheet; the amount goes in reps, seconds or metres by measure.
function buildExercise(session, { category, name, measure, sets, amount, kg, rpe }) {
  return {
    sessionId: session.id, date: session.date, category, name,
    sets: +sets || 0,
    reps: measure === 'reps' ? +amount || 0 : 0,
    seconds: measure === 'seconds' ? +amount || 0 : 0,
    metres: measure === 'metres' ? +amount || 0 : 0,
    kg: +kg || 0, rpe: rpe || '',
  }
}

const sameExercise = (a, b) => a.sessionId === b.sessionId && a.name === b.name && a.category === b.category &&
  ['sets', 'reps', 'seconds', 'metres', 'kg'].every(k => (+a[k] || 0) === (+b[k] || 0)) && String(a.rpe || '') === String(b.rpe || '')
const sameCardio = (a, b) => a.sessionId === b.sessionId && a.type === b.type && (a.zone || '') === (b.zone || '') &&
  ['duration', 'distance', 'hr', 'calories'].every(k => (+a[k] || 0) === (+b[k] || 0))

function withoutLast(list, pred) {
  const i = list.findLastIndex(pred)
  return i === -1 ? list : [...list.slice(0, i), ...list.slice(i + 1)]
}

function Slider({ label, value, onChange }) {
  return (
    <div className={styles.sliderRow}>
      <span className={styles.sliderLabel}>{label}</span>
      <input type="range" min="1" max="5" step="1" value={value} onChange={e => onChange(+e.target.value)} />
      <span className={styles.sliderVal}>{value}</span>
    </div>
  )
}

export default function App() {
  const [tab, setTab] = useState('log')
  const [sessions, setSessions] = useState([])
  const [exercises, setExercises] = useState([])
  const [cardio, setCardio] = useState([])
  const [reflections, setReflections] = useState([])
  const [profile, setProfile] = useState(DEFAULT_PROFILE)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [chatHistory, setChatHistory] = useState([])
  const [chatLoading, setChatLoading] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const chatRef = useRef(null)

  const [sessionType, setSessionType] = useState('Strength')
  const [form, setForm] = useState({ date: todayStr(), name: '', duration: '', rpe: '', notes: '' })
  const [activeSession, setActiveSession] = useState(null)
  const [exDraft, setExDraft] = useState(EMPTY_EX_DRAFT)
  const [library, setLibrary] = useState([])
  const [libraryLoaded, setLibraryLoaded] = useState(false)
  const [programmeRows, setProgrammeRows] = useState([])
  const [newExOpen, setNewExOpen] = useState(false)
  const [selectedDay, setSelectedDay] = useState('')
  const [loadingDay, setLoadingDay] = useState(false)
  const [busyKey, setBusyKey] = useState(null)
  const [cardioDraft, setCardioDraft] = useState({ type: 'Treadmill', duration: '', distance: '', hr: '', zone: CARDIO_ZONES[0], calories: '' })
  const [loggingEx, setLoggingEx] = useState(false)
  const [loggingCardio, setLoggingCardio] = useState(false)
  const [pilatesFocus, setPilatesFocus] = useState('Full body')

  const [reflectSession, setReflectSession] = useState(null)
  const [reflectForm, setReflectForm] = useState({ energy: 3, notes: '' })

  const [checkIns, setCheckIns] = useState([])
  const [checkInEditing, setCheckInEditing] = useState(false)
  const [checkInForm, setCheckInForm] = useState({ lightsOut: '', wakeTime: '', wokenBy: WOKEN_BY_OPTIONS[0], quality: 3, energy: 3, stress: 3, notes: '' })
  const [savingCheckIn, setSavingCheckIn] = useState(false)

  useEffect(() => {
    loadAll()
    const stored = getStoredActiveSession()
    if (stored) setActiveSession(stored)
  }, [])
  useEffect(() => { if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight }, [chatHistory, chatLoading])

  async function loadAll() {
    setLoading(true)
    try {
      const [s, e, c, r, p, ci, lib, prog] = await Promise.all([
        api('getSessions'), api('getExercises'), api('getCardio'),
        api('getReflections'), api('getProfile'), api('getCheckIns'),
        api('getLibrary'), api('getProgrammes'),
      ])
      if (lib.library) { setLibrary(lib.library); setLibraryLoaded(true) }
      if (prog.programmes) setProgrammeRows(prog.programmes)
      if (s.sessions) setSessions(s.sessions)
      if (e.exercises) setExercises(e.exercises)
      if (c.cardio) setCardio(c.cardio)
      if (r.reflections) setReflections(r.reflections)
      if (p.profile) setProfile({ ...DEFAULT_PROFILE, ...p.profile })
      if (ci.checkIns) setCheckIns(ci.checkIns)
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  const categories = categoriesFrom(library)
  const programmeDays = listDays(programmeRows)
  const loadedDay = activeSession?.programme
  const dayRows = loadedDay ? buildDayRows(programmeRows, loadedDay.programme, loadedDay.day, library) : []

  // Keep the ad-hoc exercise picker pointing at a real library entry for its category.
  useEffect(() => {
    if (!library.length) return
    setExDraft(d => {
      const names = namesInCategory(library, d.category)
      return names.includes(d.name) ? d : { ...d, name: names[0] || '' }
    })
  }, [library])

  function updateExDraft(field, value) {
    setExDraft(d => {
      const updated = { ...d, [field]: value }
      if (field === 'category') updated.name = namesInCategory(library, value)[0] || ''
      return updated
    })
  }

  async function addToLibrary(entry) {
    const res = await api('addLibraryExercise', { exercise: entry })
    if (res.error) throw new Error(res.error)
    const saved = res.exercise
    setLibrary(l => (findLibrary(l, saved.name) ? l : [...l, saved]))
    return saved
  }

  // ---- programme day ------------------------------------------------------

  function updateActive(fn) {
    setActiveSession(a => {
      if (!a) return a
      const next = fn(a)
      setStoredActiveSession(next)
      return next
    })
  }

  function updateProgramme(fn) {
    updateActive(a => (a.programme ? { ...a, programme: fn(a.programme) } : a))
  }

  async function renameActiveSession(name) {
    const session = { id: activeSession.id, date: activeSession.date, name, duration: 0, rpe: '', notes: '', type: activeSession.type }
    const res = await api('updateSession', { session })
    if (res.error) throw new Error(res.error)
    setSessions(s => s.map(x => (x.id === activeSession.id ? { ...x, name } : x)))
  }

  async function loadProgrammeDay() {
    const d = listDays(programmeRows).find(x => x.key === selectedDay)
    if (!d || !activeSession) return
    setLoadingDay(true)
    const name = `${d.programme} — ${d.day}`
    try {
      await renameActiveSession(name)
      updateActive(a => ({ ...a, name, programme: { programme: d.programme, day: d.day, originalName: a.name || '', ticked: {}, drafts: {} } }))
    } catch (e) { alert('Error loading programme day. Please try again.') }
    setLoadingDay(false)
  }

  async function changeProgrammeDay() {
    const p = activeSession?.programme
    if (!p || Object.keys(p.ticked || {}).length) return
    try {
      await renameActiveSession(p.originalName || '')
      updateActive(a => ({ ...a, name: p.originalName || '', programme: null }))
      setSelectedDay('')
    } catch (e) { alert('Error changing day. Please try again.') }
  }

  function setRowDraft(key, field, value) {
    updateProgramme(p => {
      const row = dayRows.find(r => r.key === key)
      const current = p.drafts?.[key] || (row ? defaultDraft(row) : {})
      return { ...p, drafts: { ...p.drafts, [key]: { ...current, [field]: value } } }
    })
  }

  async function tickRow(row, draft) {
    if (!activeSession) return
    setBusyKey(row.key)
    try {
      if (row.logAs === 'cardio') {
        if (!draft.duration) { alert('Enter a duration (minutes) for this cardio block.'); return }
        const c = { sessionId: activeSession.id, date: activeSession.date, type: draft.name, duration: +draft.duration, distance: draft.distance || '', hr: draft.hr || '', zone: draft.zone || '', calories: draft.calories || '' }
        const res = await api('saveCardio', { cardio: c })
        if (res.error) throw new Error(res.error)
        setCardio(cs => [...cs, c])
        updateProgramme(p => ({ ...p, ticked: { ...p.ticked, [row.key]: { kind: 'cardio', saved: c } } }))
      } else {
        const lib = findLibrary(library, draft.name)
        if (!lib) { alert(`"${draft.name}" isn't in your exercise library.`); return }
        if (row.logAs === 'exercise' && !draft.sets) { alert('Please enter at least sets for the exercise.'); return }
        const category = row.logAs === 'tick' ? 'Mobility' : lib.category
        const ex = buildExercise(activeSession, { category, name: lib.name, measure: lib.measure, sets: draft.sets, amount: draft.amount, kg: draft.kg, rpe: draft.rpe })
        const res = await api('saveExercise', { exercise: ex })
        if (res.error) throw new Error(res.error)
        setExercises(e => [...e, ex])
        updateProgramme(p => ({ ...p, ticked: { ...p.ticked, [row.key]: { kind: 'exercise', saved: ex } } }))
      }
    } catch (e) { alert('Error saving. Please try again.') }
    finally { setBusyKey(null) }
  }

  async function undoRow(row) {
    const done = activeSession?.programme?.ticked?.[row.key]
    if (!done) return
    setBusyKey(row.key)
    try {
      const s = done.saved
      const str = v => (v ? String(v) : '')
      let draft
      if (done.kind === 'cardio') {
        const res = await api('deleteCardio', { cardio: s })
        if (res.error) throw new Error(res.error)
        setCardio(cs => withoutLast(cs, c => sameCardio(c, s)))
        draft = { ...defaultDraft(row), name: s.type, duration: str(s.duration), distance: str(s.distance), hr: str(s.hr), zone: s.zone || '', calories: str(s.calories) }
      } else {
        const res = await api('deleteExercise', { exercise: s })
        if (res.error) throw new Error(res.error)
        setExercises(es => withoutLast(es, e => sameExercise(e, s)))
        draft = { ...defaultDraft(row), name: s.name, sets: str(s.sets), amount: str(s.reps || s.seconds || s.metres), kg: str(s.kg), rpe: str(s.rpe) }
      }
      updateProgramme(p => {
        const ticked = { ...p.ticked }
        delete ticked[row.key]
        return { ...p, ticked, drafts: { ...p.drafts, [row.key]: draft } }
      })
    } catch (e) { alert('Could not undo: ' + e.message + '. You may need to delete the row in the Sheet.') }
    finally { setBusyKey(null) }
  }

  function updateCardioDraft(field, value) {
    setCardioDraft(d => ({ ...d, [field]: value }))
  }

  async function startSession() {
    setSyncing(true)
    const sid = Date.now().toString()
    const session = { id: sid, date: form.date, name: form.name, duration: 0, rpe: '', notes: '', type: sessionType }
    try {
      await api('saveSession', { session })
      setSessions(s => [session, ...s])
      const active = { id: sid, date: form.date, name: form.name, type: sessionType }
      setActiveSession(active)
      setStoredActiveSession(active)
    } catch (e) { alert('Error starting session. Please try again.') }
    setSyncing(false)
  }

  async function logExercise() {
    if (!activeSession) return
    const lib = findLibrary(library, exDraft.name)
    if (!lib) { alert('Please choose an exercise.'); return }
    const isMobility = exDraft.category === 'Mobility'
    if (!isMobility && !exDraft.sets) { alert('Please enter at least sets for the exercise.'); return }
    setLoggingEx(true)
    const ex = buildExercise(activeSession, { category: exDraft.category, name: lib.name, measure: lib.measure, sets: exDraft.sets, amount: exDraft.amount, kg: exDraft.kg, rpe: exDraft.rpe })
    try {
      const res = await api('saveExercise', { exercise: ex })
      if (res.error) throw new Error(res.error)
      setExercises(e => [...e, ex])
      setExDraft(d => ({ ...d, sets: '', amount: '', kg: '', rpe: '' }))
    } catch (e) { alert('Error logging exercise. Please try again.') }
    setLoggingEx(false)
  }

  async function logCardio() {
    if (!activeSession) return
    if (!cardioDraft.type || !cardioDraft.duration) { alert('Please enter a duration for the cardio block.'); return }
    setLoggingCardio(true)
    const c = { sessionId: activeSession.id, date: activeSession.date, type: cardioDraft.type, duration: +cardioDraft.duration, distance: cardioDraft.distance || '', hr: cardioDraft.hr || '', zone: cardioDraft.zone || '', calories: cardioDraft.calories || '' }
    try {
      await api('saveCardio', { cardio: c })
      setCardio(cs => [...cs, c])
      setCardioDraft(d => ({ ...d, duration: '', distance: '', hr: '', calories: '' }))
    } catch (e) { alert('Error logging cardio. Please try again.') }
    setLoggingCardio(false)
  }

  async function finishSession() {
    if (!activeSession) return
    if (!form.duration) { alert('Please enter duration.'); return }
    setSyncing(true)
    const notes = activeSession.type === 'Pilates'
      ? `Focus: ${pilatesFocus}${form.notes ? ' — ' + form.notes : ''}`
      : form.notes
    const session = { id: activeSession.id, date: activeSession.date, name: activeSession.name, duration: +form.duration, rpe: form.rpe, notes, type: activeSession.type }
    try {
      await api('updateSession', { session })
      setSessions(s => s.map(x => x.id === activeSession.id ? session : x))
      setActiveSession(null)
      setStoredActiveSession(null)
      setForm({ date: todayStr(), name: '', duration: '', rpe: '', notes: '' })
      setSessionType('Strength')
      setExDraft({ ...EMPTY_EX_DRAFT, name: namesInCategory(library, 'Push')[0] || '' })
      setSelectedDay('')
      setNewExOpen(false)
      setCardioDraft({ type: 'Treadmill', duration: '', distance: '', hr: '', zone: CARDIO_ZONES[0], calories: '' })
      setPilatesFocus('Full body')
      setTab('history')
    } catch (e) { alert('Error finishing session. Please try again.') }
    setSyncing(false)
  }

  async function saveReflection() {
    if (!reflectSession) return
    const reflection = { sessionId: reflectSession.id, date: reflectSession.date, ...reflectForm }
    await api('saveReflection', { reflection })
    setReflections(r => [...r, reflection])
    setReflectSession(null)
    setReflectForm({ energy: 3, notes: '' })
    alert('Reflection saved!')
  }

  async function saveCheckIn() {
    setSavingCheckIn(true)
    const checkIn = {
      date: todayStr(),
      ...checkInForm,
      sleepOpportunityMin: sleepOpportunityMinutes(checkInForm.lightsOut, checkInForm.wakeTime),
    }
    try {
      const res = await api('saveCheckIn', { checkIn })
      if (res.error) throw new Error(res.error)
      setCheckIns(cs => {
        const others = cs.filter(c => c.date !== checkIn.date)
        return [...others, { ...checkIn, loggedAt: res.loggedAt || new Date().toISOString() }]
      })
      setCheckInEditing(false)
    } catch (e) { alert('Error saving check-in. Please try again.') }
    setSavingCheckIn(false)
  }

  function buildContext() {
    const sessionLines = sessions.slice(0, 30).map(s => {
      const exs = exercises.filter(e => e.sessionId === s.id)
      const cars = cardio.filter(c => c.sessionId === s.id)
      const ref = reflections.find(r => r.sessionId === s.id)
      const exStr = exs.map(e => `${e.name} (${e.category})${fmtFigures(e) ? ' ' + fmtFigures(e) : ''}`).join(', ')
      const carStr = cars.map(c => fmtCardio(c)).join(', ')
      const refStr = ref ? ` | Reflection: energy ${ref.energy}/5${ref.notes ? ' — ' + ref.notes : ''}` : ''
      return `${s.date}: ${s.type}${s.name ? ' — ' + s.name : ''} (${s.duration}min, overall RPE ${s.rpe})${s.notes ? ' | ' + s.notes : ''}${exStr ? ' | Exercises: ' + exStr : ''}${carStr ? ' | Cardio: ' + carStr : ''}${refStr}`
    }).join('\n')

    const sevenDaysAgo = new Date(); sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
    const recentEx = exercises.filter(e => new Date(e.date + 'T12:00:00') >= sevenDaysAgo)
    const fatigue = {}
    recentEx.forEach(e => { fatigue[e.category] = (fatigue[e.category] || 0) + (e.sets || 0) })
    const fatigueStr = Object.entries(fatigue).map(([k, v]) => `${k}: ${v} sets`).join(', ')

    const byExercise = {}
    exercises.forEach(e => { if (!byExercise[e.name]) byExercise[e.name] = []; byExercise[e.name].push(e) })
    const bests = Object.entries(byExercise).map(([name, sets]) => {
      const withKg = sets.filter(s => s.kg > 0)
      if (!withKg.length) return null
      const best = withKg.reduce((a, b) => b.kg > a.kg ? b : a)
      return `${name}: ${fmtFigures({ ...best, rpe: '' })}`
    }).filter(Boolean).join(', ')

    const programmeStr = programmeContext(programmeRows, library)

    const today = todayStr()
    const sevenDaysAgoCi = new Date(); sevenDaysAgoCi.setDate(sevenDaysAgoCi.getDate() - 7)
    const recentCheckIns = checkIns
      .filter(c => new Date(c.date + 'T12:00:00') >= sevenDaysAgoCi)
      .sort((a, b) => a.date.localeCompare(b.date))
    const checkInLines = recentCheckIns.map(c => {
      const tib = timeInBed(c.lightsOut, c.wakeTime)
      return `${c.date}${c.date === today ? ' (TODAY)' : ''}: lights out ${c.lightsOut || '—'}, woke ${c.wakeTime || '—'}${tib ? ' (' + tib + ' in bed)' : ''}, woken by ${c.wokenBy || '—'}, quality ${c.quality || '—'}/5, energy ${c.energy || '—'}/5, stress ${c.stress || '—'}/5${c.notes ? ' — ' + c.notes : ''}`
    }).join('\n')
    const todayCheckInObj = checkIns.find(c => c.date === today)

    const sortedCheckIns = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))
    let highStressStreak = 0
    for (const c of sortedCheckIns) {
      if (+c.stress >= 4) highStressStreak++
      else break
    }

    return { sessionLines, fatigueStr, bests, checkInLines, hasTodayCheckIn: !!todayCheckInObj, highStressStreak, programmeStr }
  }

  async function sendChat(msg) {
    const message = msg || chatInput.trim()
    if (!message) return
    setChatInput('')
    const newHistory = [...chatHistory, { role: 'user', content: message }]
    setChatHistory(newHistory)
    setChatLoading(true)

    const { sessionLines, fatigueStr, bests, checkInLines, hasTodayCheckIn, highStressStreak, programmeStr } = buildContext()

    const systemPrompt = `You are Atlas, an experienced personal trainer and wellness coach. Warm but direct. You give specific, actionable advice grounded in your client's actual data.

CLIENT PROFILE:
- Age: ${profile.age}
- Training background: ${profile.experience}
- Injuries/limitations: ${profile.injuries}
- Goals: ${profile.goals}
- Sleep target: lights out by ${profile.targetBedtime || '21:30'} on work nights; wake time is set by the kids from ~4:30am, so bedtime is the main sleep lever
${profile.notes ? '- Additional notes: ' + profile.notes : ''}

DAILY CHECK-INS (last 7 days, today called out):
${checkInLines || 'No check-ins logged yet.'}

TRAINING PHILOSOPHY FOR THIS CLIENT:
- Healthspan and longevity are the primary lens, not performance or aesthetics
- Consistency over intensity
- Stress and recovery matter as much as training load
- Left shoulder needs regular stability work — build in face pulls, band work or similar
- Lower back responds well to pilates and core work
- Balance push/pull/legs/core across the week
- Pilates sessions often run at high RPE and can leave DOMS in the focus area — account for that when planning the next session

ACTIVE PROGRAMME (written by Sharon, the client's PT; format: exercise (sets × prescription, target, rest) [cue]):
${programmeStr || 'No active programme.'}
Sessions named "<programme> — <day>" in the training data below are completed programme days.
Exercises logged with category Mobility are warm-up/mobility work; figures may be blank.

RECENT TRAINING DATA (last 30 sessions):
${sessionLines || 'No sessions logged yet.'}

MUSCLE GROUP LOAD — LAST 7 DAYS:
${fatigueStr || 'No recent data.'}

PERSONAL BESTS:
${bests || 'None recorded yet.'}

RESPONSE GUIDELINES:
- Use today's check-in for energy, sleep and stress; only ask about them if no check-in exists for today${hasTodayCheckIn ? '' : ' (none exists for today — ask)'}
${highStressStreak >= 3 ? `- Stress has been 4/5 or higher for ${highStressStreak} days running — acknowledge this directly and with genuine concern, not just as a reason to adjust training load` : ''}
- Plan around Sharon's programme, not in place of it: fit other sessions, recovery and extra work around her programme days. If a suggestion would conflict with her programme (swapping, skipping or changing her exercises, loads or volume), say so explicitly and suggest checking with Sharon rather than overriding it
- Reference their actual data: specific exercises, weights, dates
- For programme planning give specific exercises, sets, reps and weight suggestions based on their logged bests
- Keep responses concise unless a detailed plan is requested
- Plain text only, no markdown
- You are not a medical professional — if something sounds like an injury rather than normal soreness, say so and suggest they get it looked at`

    try {
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newHistory.map(m => ({ role: m.role, content: m.content })), systemPrompt })
      })
      const data = await res.json()
      setChatHistory(h => [...h, { role: 'assistant', content: data.content || 'Something went wrong.' }])
    } catch {
      setChatHistory(h => [...h, { role: 'assistant', content: 'Error — please try again.' }])
    }
    setChatLoading(false)
  }

  const totalMins = sessions.reduce((a, s) => a + (+s.duration || 0), 0)
  const totalHrs = totalMins >= 60 ? `${Math.floor(totalMins / 60)}h ${totalMins % 60}m` : `${totalMins}m`
  const now = new Date()
  const mon = new Date(now); mon.setDate(now.getDate() - now.getDay() + 1); mon.setHours(0, 0, 0, 0)
  const thisWeek = sessions.filter(s => new Date(s.date + 'T12:00:00') >= mon).length
  const rpes = sessions.filter(s => s.rpe).map(s => +s.rpe)
  const avgRpe = rpes.length ? (rpes.reduce((a, b) => a + b, 0) / rpes.length).toFixed(1) : '—'

  const byEx = {}
  exercises.forEach(e => { if (!byEx[e.name]) byEx[e.name] = []; byEx[e.name].push(e) })

  const weeks = []
  for (let i = 7; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i * 7)
    const s = new Date(d); s.setDate(d.getDate() - d.getDay() + 1); s.setHours(0, 0, 0, 0)
    const e = new Date(s); e.setDate(s.getDate() + 7)
    const count = sessions.filter(w => { const wd = new Date(w.date + 'T12:00:00'); return wd >= s && wd < e }).length
    weeks.push({ count, label: s.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) })
  }
  const maxWeek = Math.max(...weeks.map(w => w.count), 1)
  const todayCheckIn = checkIns.find(c => c.date === todayStr())

  function checkInSummary(days) {
    const since = new Date(); since.setDate(since.getDate() - days)
    const inRange = checkIns.filter(c => new Date(c.date + 'T12:00:00') >= since)
    const withOpportunity = inRange
      .map(c => c.sleepOpportunityMin !== '' && c.sleepOpportunityMin != null ? +c.sleepOpportunityMin : sleepOpportunityMinutes(c.lightsOut, c.wakeTime))
      .filter(m => m != null && !Number.isNaN(m))
    const avgMin = withOpportunity.length ? withOpportunity.reduce((a, b) => a + b, 0) / withOpportunity.length : null
    const targetMin = minutesSinceMidnight(profile.targetBedtime) ?? minutesSinceMidnight('21:30')
    const withLightsOut = inRange.filter(c => c.lightsOut)
    const onTarget = withLightsOut.filter(c => minutesSinceMidnight(c.lightsOut) <= targetMin)
    const pctOnTarget = withLightsOut.length ? Math.round((onTarget.length / withLightsOut.length) * 100) : null
    return { avgMin, pctOnTarget, nights: inRange.length }
  }
  const summary7 = checkInSummary(7)
  const summary28 = checkInSummary(28)
  const recentCheckIns = [...checkIns].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)

  function startCheckInEdit() {
    if (todayCheckIn) {
      setCheckInForm({
        lightsOut: todayCheckIn.lightsOut || '', wakeTime: todayCheckIn.wakeTime || '',
        wokenBy: todayCheckIn.wokenBy || 'Kids', quality: +todayCheckIn.quality || 3,
        energy: +todayCheckIn.energy || 3, stress: +todayCheckIn.stress || 3, notes: todayCheckIn.notes || '',
      })
    } else {
      setCheckInForm({ lightsOut: '', wakeTime: '', wokenBy: 'Kids', quality: 3, energy: 3, stress: 3, notes: '' })
    }
    setCheckInEditing(true)
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#888', fontSize: 14 }}>
      Loading…
    </div>
  )

  return (
    <div className={styles.app}>
      <div className={styles.header}>
        <div>
          <div className={styles.logo}>Fitness Tracker</div>
          <div className={styles.sublogo}>{sessions.length} sessions logged</div>
        </div>
        {syncing && <div style={{ fontSize: 12, color: '#888' }}>Saving…</div>}
      </div>

      <div className={styles.nav}>
        {['log', 'history', 'progress', 'reflect', 'atlas', 'profile'].map(t => (
          <button key={t} className={`${styles.navBtn} ${tab === t ? styles.navBtnActive : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <div className={styles.content}>

        {tab === 'log' && (
          <div>
            <div className={styles.card}>
              <div className={styles.sectionLabel}>Morning check-in</div>
              {!checkInEditing ? (
                todayCheckIn ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: 13, color: '#555' }}>
                      {todayCheckIn.lightsOut && todayCheckIn.wakeTime ? `${todayCheckIn.lightsOut} → ${todayCheckIn.wakeTime}` : 'Logged'}
                      {todayCheckIn.quality ? ` · quality ${todayCheckIn.quality}/5` : ''}
                      {todayCheckIn.energy ? ` · energy ${todayCheckIn.energy}/5` : ''}
                    </div>
                    <button className={styles.btnGhost} style={{ fontSize: 11, padding: '4px 10px' }} onClick={startCheckInEdit}>Edit</button>
                  </div>
                ) : (
                  <button className={styles.btnPrimary} style={{ width: '100%' }} onClick={startCheckInEdit}>Log this morning</button>
                )
              ) : (
                <div>
                  <div className={styles.grid2} style={{ marginBottom: 8 }}>
                    <div><label className={styles.fieldLabel}>Lights out (last night)</label><input type="time" value={checkInForm.lightsOut} onChange={e => setCheckInForm(f => ({ ...f, lightsOut: e.target.value }))} /></div>
                    <div><label className={styles.fieldLabel}>Wake time</label><input type="time" value={checkInForm.wakeTime} onChange={e => setCheckInForm(f => ({ ...f, wakeTime: e.target.value }))} /></div>
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <label className={styles.fieldLabel}>Woken by</label>
                    <select value={checkInForm.wokenBy} onChange={e => setCheckInForm(f => ({ ...f, wokenBy: e.target.value }))}>
                      {(WOKEN_BY_OPTIONS.includes(checkInForm.wokenBy) ? WOKEN_BY_OPTIONS : [checkInForm.wokenBy, ...WOKEN_BY_OPTIONS]).map(w => <option key={w}>{w}</option>)}
                    </select>
                  </div>
                  <Slider label="Sleep quality" value={checkInForm.quality} onChange={v => setCheckInForm(f => ({ ...f, quality: v }))} />
                  <ScoreLegend kind="quality" />
                  <Slider label="Energy" value={checkInForm.energy} onChange={v => setCheckInForm(f => ({ ...f, energy: v }))} />
                  <ScoreLegend kind="energy" />
                  <Slider label="Stress (higher = more stressed)" value={checkInForm.stress} onChange={v => setCheckInForm(f => ({ ...f, stress: v }))} />
                  <ScoreLegend kind="stress" />
                  <div style={{ marginTop: 10, marginBottom: 14 }}>
                    <label className={styles.fieldLabel}>Notes (optional)</label>
                    <input type="text" placeholder="Anything notable…" value={checkInForm.notes} onChange={e => setCheckInForm(f => ({ ...f, notes: e.target.value }))} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className={styles.btnPrimary} onClick={saveCheckIn} disabled={savingCheckIn}>{savingCheckIn ? 'Saving…' : 'Save check-in'}</button>
                    <button className={styles.btnGhost} onClick={() => setCheckInEditing(false)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>

            {!activeSession ? (
              <div className={styles.card}>
                <div className={styles.sectionLabel}>Start a session</div>
                <div className={styles.grid2} style={{ marginBottom: 10 }}>
                  <div><label className={styles.fieldLabel}>Date</label><input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
                  <div>
                    <label className={styles.fieldLabel}>Type</label>
                    <select value={sessionType} onChange={e => setSessionType(e.target.value)}>
                      {SESSION_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <label className={styles.fieldLabel}>Session name (optional)</label>
                  <input type="text" placeholder="e.g. Upper body, Morning session…" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <button className={styles.btnPrimary} style={{ width: '100%' }} onClick={startSession} disabled={syncing}>
                  {syncing ? 'Starting…' : 'Start session'}
                </button>
              </div>
            ) : (
              <div>
                <div className={styles.card}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div className={styles.sectionLabel} style={{ margin: 0 }}>Session in progress</div>
                      <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                        {fmtDate(activeSession.date)}{activeSession.name ? ' · ' + activeSession.name : ''}
                      </div>
                    </div>
                    <span style={{ background: (BADGE[activeSession.type] || BADGE.Mixed).bg, color: (BADGE[activeSession.type] || BADGE.Mixed).color, padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600 }}>{activeSession.type}</span>
                  </div>
                </div>

                {!loadedDay && programmeDays.length > 0 && (
                  <div className={styles.card}>
                    <div className={styles.sectionLabel}>Load programme day (optional)</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select value={selectedDay} onChange={e => setSelectedDay(e.target.value)} style={{ flex: 1 }}>
                        <option value="">Choose a day…</option>
                        {programmeDays.map(d => <option key={d.key} value={d.key}>{d.programme} — {d.day}</option>)}
                      </select>
                      <button className={styles.btnPrimary} onClick={loadProgrammeDay} disabled={!selectedDay || loadingDay} style={{ flexShrink: 0 }}>
                        {loadingDay ? 'Loading…' : 'Load'}
                      </button>
                    </div>
                  </div>
                )}

                {loadedDay && (
                  <ProgrammeDay
                    title={`${loadedDay.programme} — ${loadedDay.day}`}
                    rows={dayRows}
                    library={library}
                    categories={categories}
                    exercises={exercises}
                    cardio={cardio}
                    sessionId={activeSession.id}
                    ticked={loadedDay.ticked || {}}
                    drafts={loadedDay.drafts || {}}
                    busyKey={busyKey}
                    onDraft={setRowDraft}
                    onTick={tickRow}
                    onUndo={undoRow}
                    onAddToLibrary={addToLibrary}
                    onChangeDay={changeProgrammeDay}
                  />
                )}

                {activeSession.type === 'Pilates' && (
                  <div className={styles.card}>
                    <div className={styles.sectionLabel}>Pilates detail</div>
                    <div>
                      <label className={styles.fieldLabel}>Focus area</label>
                      <select value={pilatesFocus} onChange={e => setPilatesFocus(e.target.value)}>
                        {PILATES_FOCUS.map(f => <option key={f}>{f}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                {(activeSession.type === 'Strength' || activeSession.type === 'Mixed' || loadedDay) && (
                  <div className={styles.card}>
                    <div className={styles.sectionLabel}>{loadedDay ? 'Add another exercise' : 'Log an exercise'}</div>
                    {libraryLoaded && library.length === 0 && (
                      <p style={{ fontSize: 12, color: '#b91c1c', marginBottom: 8 }}>The ExerciseLibrary tab is empty or missing, so there are no exercises to choose from.</p>
                    )}
                    <div className={styles.grid2} style={{ marginBottom: 8 }}>
                      <div>
                        <label className={styles.fieldLabel}>Category</label>
                        <select value={exDraft.category} onChange={e => updateExDraft('category', e.target.value)}>
                          {categories.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className={styles.fieldLabel}>Exercise</label>
                        <select value={exDraft.name} onChange={e => (e.target.value === '__new__' ? setNewExOpen(true) : updateExDraft('name', e.target.value))}>
                          {namesInCategory(library, exDraft.category).map(ex => <option key={ex}>{ex}</option>)}
                          {!exDraft.name && <option value="">—</option>}
                          <option value="__new__">+ New exercise…</option>
                        </select>
                      </div>
                    </div>
                    {newExOpen && (
                      <NewExercisePanel
                        library={library}
                        categories={categories}
                        defaultCategory={exDraft.category}
                        onPick={entry => { setExDraft(d => ({ ...d, category: entry.category, name: entry.name })); setNewExOpen(false) }}
                        onCreate={async entry => { const saved = await addToLibrary(entry); setExDraft(d => ({ ...d, category: saved.category, name: saved.name })); setNewExOpen(false) }}
                        onCancel={() => setNewExOpen(false)}
                      />
                    )}
                    {(() => {
                      const measure = measureOf(library, exDraft.name)
                      const opt = exDraft.category === 'Mobility' ? 'opt.' : null
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
                          <div><label className={styles.fieldLabel}>Sets</label><input type="number" inputMode="numeric" placeholder={opt || '3'} min="1" value={exDraft.sets} onChange={e => updateExDraft('sets', e.target.value)} /></div>
                          <div><label className={styles.fieldLabel}>{MEASURE_LABEL[measure]}</label><input type="number" inputMode="decimal" placeholder={opt || AMOUNT_PLACEHOLDER[measure]} min="0" value={exDraft.amount} onChange={e => updateExDraft('amount', e.target.value)} /></div>
                          <div><label className={styles.fieldLabel}>kg</label><input type="number" inputMode="decimal" placeholder={opt || '0'} min="0" step="0.5" value={exDraft.kg} onChange={e => updateExDraft('kg', e.target.value)} /></div>
                          <div><label className={styles.fieldLabel}>RPE</label><input type="number" inputMode="decimal" placeholder={opt || '7'} min="1" max="10" value={exDraft.rpe} onChange={e => updateExDraft('rpe', e.target.value)} /></div>
                        </div>
                      )
                    })()}
                    <button className={styles.btnPrimary} style={{ width: '100%' }} onClick={logExercise} disabled={loggingEx}>
                      {loggingEx ? 'Logging…' : '+ Log exercise'}
                    </button>
                    {exercises.filter(e => e.sessionId === activeSession.id).length > 0 && (
                      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {exercises.filter(e => e.sessionId === activeSession.id).map((e, i) => (
                          <span key={i} style={{ fontSize: 11, background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 4, padding: '2px 7px', color: '#555' }}>
                            {e.name}{fmtFigures(e) ? ' ' + fmtFigures(e) : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(activeSession.type === 'Cardio' || activeSession.type === 'Mixed' || loadedDay) && (
                  <div className={styles.card}>
                    <div className={styles.sectionLabel}>Log cardio</div>
                    <div className={styles.grid2} style={{ marginBottom: 8 }}>
                      <div>
                        <label className={styles.fieldLabel}>Type</label>
                        <select value={cardioDraft.type} onChange={e => updateCardioDraft('type', e.target.value)}>
                          {CARDIO_TYPES.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </div>
                      <div><label className={styles.fieldLabel}>Duration (min)</label><input type="number" placeholder="30" min="1" value={cardioDraft.duration} onChange={e => updateCardioDraft('duration', e.target.value)} /></div>
                    </div>
                    <div className={styles.grid2} style={{ marginBottom: 8 }}>
                      <div><label className={styles.fieldLabel}>Distance (km)</label><input type="number" placeholder="5.0" step="0.1" value={cardioDraft.distance} onChange={e => updateCardioDraft('distance', e.target.value)} /></div>
                      <div><label className={styles.fieldLabel}>Avg HR (bpm)</label><input type="number" placeholder="135" value={cardioDraft.hr} onChange={e => updateCardioDraft('hr', e.target.value)} /></div>
                    </div>
                    <div className={styles.grid2} style={{ marginBottom: 10 }}>
                      <div>
                        <label className={styles.fieldLabel}>Zone</label>
                        <select value={cardioDraft.zone} onChange={e => updateCardioDraft('zone', e.target.value)}>
                          {CARDIO_ZONES.map(z => <option key={z}>{z}</option>)}
                        </select>
                      </div>
                      <div><label className={styles.fieldLabel}>Calories</label><input type="number" placeholder="300" value={cardioDraft.calories} onChange={e => updateCardioDraft('calories', e.target.value)} /></div>
                    </div>
                    <button className={styles.btnPrimary} style={{ width: '100%' }} onClick={logCardio} disabled={loggingCardio}>
                      {loggingCardio ? 'Logging…' : '+ Log cardio block'}
                    </button>
                    {cardio.filter(c => c.sessionId === activeSession.id).length > 0 && (
                      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {cardio.filter(c => c.sessionId === activeSession.id).map((c, i) => (
                          <span key={i} style={{ fontSize: 11, background: '#ecfdf5', border: '1px solid #d1fae5', borderRadius: 4, padding: '2px 7px', color: '#065f46' }}>
                            {fmtCardio(c)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className={styles.card}>
                  <div className={styles.sectionLabel}>Finish session</div>
                  <div className={styles.grid2} style={{ marginBottom: 10 }}>
                    <div><label className={styles.fieldLabel}>Total duration (min)</label><input type="number" placeholder="60" min="1" value={form.duration} onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} /></div>
                    <div><label className={styles.fieldLabel}>Overall RPE (1–10)</label><input type="number" placeholder="7" min="1" max="10" value={form.rpe} onChange={e => setForm(f => ({ ...f, rpe: e.target.value }))} /></div>
                  </div>
                  <div style={{ marginBottom: 14 }}><label className={styles.fieldLabel}>Session notes</label><input type="text" placeholder="How you felt, anything notable…" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
                  <button className={styles.btnPrimary} style={{ width: '100%' }} onClick={finishSession} disabled={syncing}>
                    {syncing ? 'Finishing…' : 'Finish session'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className={styles.card}>
            <div className={styles.sectionLabel}>All sessions</div>
            {sessions.length === 0 ? (
              <p style={{ color: '#888', textAlign: 'center', padding: '30px 0', fontSize: 14 }}>No sessions yet.</p>
            ) : sessions.map(s => {
              const exs = exercises.filter(e => e.sessionId === s.id)
              const cars = cardio.filter(c => c.sessionId === s.id)
              const ref = reflections.find(r => r.sessionId === s.id)
              const bc = BADGE[s.type] || BADGE.Mixed
              return (
                <div key={s.id} className={styles.historyItem}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                        <span style={{ background: bc.bg, color: bc.color, padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600 }}>{s.type}</span>
                        {s.name && <span style={{ fontSize: 13, fontWeight: 500 }}>{s.name}</span>}
                      </div>
                      <div style={{ fontSize: 12, color: '#666' }}>
                        {fmtDate(s.date)} · {s.duration}min
                        {s.rpe && <span style={{ marginLeft: 6 }}><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: rpeColor(s.rpe), marginRight: 3, verticalAlign: 'middle' }}></span>RPE {s.rpe}</span>}
                      </div>
                      {s.notes && <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>{s.notes}</div>}
                    </div>
                    <button className={styles.btnGhost} style={{ fontSize: 11, padding: '4px 10px', marginLeft: 8 }} onClick={() => { setReflectSession(s); if (ref) setReflectForm({ energy: ref.energy, notes: ref.notes }); setTab('reflect') }}>
                      {ref ? '✓ Reflected' : 'Reflect'}
                    </button>
                  </div>
                  {exs.length > 0 && (
                    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {exs.map((e, i) => (
                        <span key={i} style={{ fontSize: 11, background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 4, padding: '2px 7px', color: '#555' }}>
                          {e.name}{fmtFigures(e) ? ' ' + fmtFigures(e) : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  {cars.length > 0 && (
                    <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {cars.map((c, i) => (
                        <span key={i} style={{ fontSize: 11, background: '#ecfdf5', border: '1px solid #d1fae5', borderRadius: 4, padding: '2px 7px', color: '#065f46' }}>
                          {fmtCardio(c)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {tab === 'progress' && (
          <div>
            <div className={styles.grid4} style={{ marginBottom: 12 }}>
              {[{ num: sessions.length, label: 'Sessions' }, { num: thisWeek, label: 'This week' }, { num: totalHrs, label: 'Total time' }, { num: avgRpe, label: 'Avg RPE' }].map(s => (
                <div key={s.label} className={styles.statCard}>
                  <div className={styles.statNum}>{s.num}</div>
                  <div className={styles.statLabel}>{s.label}</div>
                </div>
              ))}
            </div>

            <div className={styles.card}>
              <div className={styles.sectionLabel}>Sleep & check-ins</div>
              <div className={styles.grid2} style={{ marginBottom: 12 }}>
                {[['Last 7 days', summary7], ['Last 28 days', summary28]].map(([label, s]) => (
                  <div key={label} style={{ fontSize: 13 }}>
                    <div style={{ fontWeight: 500, marginBottom: 4 }}>{label}</div>
                    <div style={{ color: '#666' }}>Avg sleep opportunity: {s.avgMin != null ? fmtMinutes(s.avgMin) : '—'}</div>
                    <div style={{ color: '#666' }}>Lights-out by target: {s.pctOnTarget != null ? s.pctOnTarget + '%' : '—'}</div>
                  </div>
                ))}
              </div>
              {recentCheckIns.length === 0 ? (
                <p style={{ color: '#888', fontSize: 13 }}>No check-ins logged yet.</p>
              ) : recentCheckIns.map(c => (
                <div key={c.date} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#666', padding: '5px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <span>{fmtDate(c.date)}</span>
                  <span>{c.lightsOut && c.wakeTime ? `${c.lightsOut} → ${c.wakeTime}` : '—'}{c.quality ? ` · quality ${c.quality}/5` : ''}{c.stress ? ` · stress ${c.stress}/5` : ''}</span>
                </div>
              ))}
            </div>

            <div className={styles.card}>
              <div className={styles.sectionLabel}>8-week activity</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 72, marginBottom: 6 }}>
                {weeks.map((w, i) => (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                    <div style={{ background: '#111', opacity: w.count ? 0.15 + (w.count / maxWeek) * 0.75 : 0.07, borderRadius: '3px 3px 0 0', height: `${Math.max((w.count / maxWeek) * 100, 5)}%` }}></div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                {weeks.map((w, i) => (
                  <div key={i} style={{ flex: 1, fontSize: 10, color: '#aaa', textAlign: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                    {i === 7 ? 'Now' : w.label.split(' ')[0]}
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.card}>
              <div className={styles.sectionLabel}>Strength progress</div>
              {Object.keys(byEx).length === 0 ? (
                <p style={{ color: '#888', fontSize: 13 }}>Log some strength sessions to see progress.</p>
              ) : Object.entries(byEx).sort((a, b) => b[1].length - a[1].length).map(([name, sets]) => {
                const withKg = sets.filter(s => s.kg > 0)
                const best = withKg.length ? withKg.reduce((a, b) => b.kg > a.kg ? b : a) : null
                const trend = withKg.length >= 2 ? (withKg[withKg.length - 1].kg - withKg[0].kg) : null
                return (
                  <div key={name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '9px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13 }}>
                    <span style={{ fontWeight: 500 }}>{name}</span>
                    <span style={{ color: '#888', fontSize: 12 }}>
                      {sets.length} sets{best ? ` · best ${fmtFigures({ ...best, rpe: '' })}` : ''}
                      {trend !== null && trend !== 0 && <span style={{ color: trend > 0 ? '#16a34a' : '#dc2626', marginLeft: 5 }}>{trend > 0 ? '+' : ''}{trend}kg</span>}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'reflect' && (
          <div className={styles.card}>
            <div className={styles.sectionLabel}>Session reflection</div>
            {!reflectSession ? (
              <div>
                <p style={{ fontSize: 13, color: '#888', marginBottom: 14 }}>Select a session to reflect on:</p>
                {sessions.length === 0 && <p style={{ fontSize: 13, color: '#aaa' }}>No sessions logged yet.</p>}
                {sessions.slice(0, 10).map(s => {
                  const ref = reflections.find(r => r.sessionId === s.id)
                  return (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #f3f4f6' }}>
                      <div>
                        <span style={{ fontSize: 13, fontWeight: 500 }}>{s.name || s.type}</span>
                        <span style={{ fontSize: 12, color: '#888', marginLeft: 8 }}>{fmtDate(s.date)}</span>
                      </div>
                      <button className={ref ? styles.btnSecondary : styles.btnGhost} style={{ fontSize: 12 }} onClick={() => { setReflectSession(s); if (ref) setReflectForm({ energy: ref.energy, notes: ref.notes }) }}>
                        {ref ? '✓ Edit' : 'Add'}
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div>
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{reflectSession.name || reflectSession.type}</span>
                  <span style={{ fontSize: 12, color: '#888', marginLeft: 8 }}>{fmtDate(reflectSession.date)}</span>
                </div>
                <Slider label="Energy" value={reflectForm.energy} onChange={v => setReflectForm(f => ({ ...f, energy: v }))} />
                <div style={{ marginTop: 10, marginBottom: 14 }}>
                  <label className={styles.fieldLabel}>Notes — DOMS, how you felt, anything notable</label>
                  <textarea value={reflectForm.notes} onChange={e => setReflectForm(f => ({ ...f, notes: e.target.value }))} placeholder="e.g. Legs sore from yesterday's pilates, felt strong on bench…" />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className={styles.btnPrimary} onClick={saveReflection}>Save reflection</button>
                  <button className={styles.btnGhost} onClick={() => { setReflectSession(null); setReflectForm({ energy: 3, sleep: 3, stress: 3, notes: '' }) }}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'atlas' && (
          <div className={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div className={styles.sectionLabel} style={{ margin: 0 }}>Atlas — your coach</div>
              {chatHistory.length > 0 && <button className={styles.btnGhost} style={{ fontSize: 11 }} onClick={() => setChatHistory([])}>Clear</button>}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 14 }}>
              {[
                ['Plan my week', 'Hey Atlas, help me plan my training this week.'],
                ['Recovery check', 'How is my recovery looking based on my recent sessions?'],
                ['Strength progress', 'How is my strength progressing and where should I push the weight?'],
                ['Next session', 'What should I focus on in my next session?'],
                ['Consistency', 'How consistent have I been and am I on track for my health goals?'],
              ].map(([label, msg]) => (
                <button key={label} className={styles.btnGhost} onClick={() => sendChat(msg)}>{label}</button>
              ))}
            </div>
            <div ref={chatRef} style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto', marginBottom: 12 }}>
              {chatHistory.length === 0 && (
                <p style={{ color: '#aaa', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
                  Hey — I&apos;m Atlas. Tell me how you&apos;re feeling and what you&apos;ve got time for, and I&apos;ll help you train smart.
                </p>
              )}
              {chatHistory.map((m, i) => (
                <div key={i} style={{
                  padding: '10px 14px', borderRadius: 12, fontSize: 13, lineHeight: 1.6,
                  maxWidth: '90%', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  background: m.role === 'user' ? '#f3f4f6' : '#eff6ff',
                  color: m.role === 'user' ? '#111' : '#1e3a5f',
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  borderBottomRightRadius: m.role === 'user' ? 4 : 12,
                  borderBottomLeftRadius: m.role === 'user' ? 12 : 4,
                }}>
                  {m.content}
                </div>
              ))}
              {chatLoading && (
                <div style={{ padding: '10px 14px', borderRadius: 12, fontSize: 13, background: '#f9fafb', color: '#aaa', alignSelf: 'flex-start', fontStyle: 'italic' }}>
                  Atlas is thinking…
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="text" placeholder="Talk to Atlas…" value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()} style={{ flex: 1 }} />
              <button className={styles.btnPrimary} onClick={() => sendChat()} disabled={chatLoading}>Send</button>
            </div>
          </div>
        )}

        {tab === 'profile' && (
          <div className={styles.card}>
            <div className={styles.sectionLabel}>Your profile</div>
            <p style={{ fontSize: 12, color: '#888', marginBottom: 16, lineHeight: 1.6 }}>
              This is what Atlas knows about you. Update it any time — it&apos;s included in every conversation.
            </p>
            <div style={{ marginBottom: 12 }}>
              <label className={styles.fieldLabel}>Age</label>
              <input type="number" value={profile.age} onChange={e => setProfile(p => ({ ...p, age: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label className={styles.fieldLabel}>Training background</label>
              <textarea value={profile.experience} onChange={e => setProfile(p => ({ ...p, experience: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label className={styles.fieldLabel}>Injuries / limitations</label>
              <textarea value={profile.injuries} onChange={e => setProfile(p => ({ ...p, injuries: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label className={styles.fieldLabel}>Goals</label>
              <textarea value={profile.goals} onChange={e => setProfile(p => ({ ...p, goals: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label className={styles.fieldLabel}>Additional notes for Atlas</label>
              <textarea placeholder="Anything else Atlas should know…" value={profile.notes} onChange={e => setProfile(p => ({ ...p, notes: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label className={styles.fieldLabel}>Target bedtime (lights out)</label>
              <input type="time" value={profile.targetBedtime} onChange={e => setProfile(p => ({ ...p, targetBedtime: e.target.value }))} />
            </div>
            <button className={styles.btnPrimary} onClick={async () => { await api('saveProfile', { profile }); alert('Profile saved!') }}>
              Save profile
            </button>
          </div>
        )}

      </div>
    </div>
  )
}

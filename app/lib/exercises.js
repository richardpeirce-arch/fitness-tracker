// Shared exercise / programme helpers (client side).

export const CARDIO_TYPES = ['Treadmill','Bike','Rower','Ski erg','Cross trainer','Outdoor run','Outdoor cycle','Swimming','Other']
export const CARDIO_ZONES = ['Zone 1 — Recovery','Zone 2 — Easy / fat-burning','Zone 3 — Moderate / steady','Zone 4 — Hard / threshold','Zone 5 — Max / intervals','Mixed / circuit']
export const BASE_CATEGORIES = ['Push','Pull','Legs','Core','Mobility']
export const MEASURES = ['reps','seconds','metres']
export const MEASURE_LABEL = { reps: 'Reps', seconds: 'Seconds', metres: 'Metres' }
export const LOG_AS = ['exercise','tick','cardio']

export function findLibrary(library, name) {
  const n = (name || '').trim().toLowerCase()
  if (!n) return null
  return library.find(e => e.name.toLowerCase() === n) || null
}

export function measureOf(library, name) {
  return findLibrary(library, name)?.measure || 'reps'
}

export function categoriesFrom(library) {
  const extra = [...new Set(library.map(e => e.category).filter(c => c && !BASE_CATEGORIES.includes(c)))]
  return [...BASE_CATEGORIES, ...extra]
}

export function namesInCategory(library, category) {
  return library.filter(e => e.category === category).map(e => e.name).sort((a, b) => a.localeCompare(b))
}

// ---- near-duplicate suggestions -------------------------------------------

function tokens(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .map(t => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t))
}

function squash(s) { return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '') }

// Library entries that look like the typed name, best first.
export function suggestExercises(library, query, limit = 6) {
  const q = tokens(query)
  if (!q.length || squash(query).length < 2) return []
  const qs = squash(query)
  return library
    .map(e => {
      const t = tokens(e.name)
      // A word matches if one is a prefix of the other ("band" ~ "banded"); ignore 1–2 letter words like "a".
      const hits = q.filter(qt => t.some(nt => nt.startsWith(qt) || (nt.length >= 3 && qt.startsWith(nt)))).length
      let score = hits / q.length
      const whole = squash(e.name) === qs ? 2 : (squash(e.name).includes(qs) || qs.includes(squash(e.name))) ? 0.5 : 0
      return { e, score: score + whole, ratio: score, whole }
    })
    // Most of the typed words must match, so "band pull apart" doesn't list every "pull" exercise.
    .filter(x => x.whole > 0 || (x.ratio > 0 && (q.length === 1 || x.ratio >= 0.5)))
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map(x => x.e)
}

// ---- formatting ------------------------------------------------------------

export function fmtDate(d) { return new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) }

// "3×30s @ 20kg RPE6" — works for old rows (reps only) and new ones.
export function fmtFigures(e) {
  const amount = e.seconds ? `${e.seconds}s` : e.metres ? `${e.metres}m` : e.reps ? `${e.reps}` : ''
  let s = ''
  if (e.sets && amount) s = `${e.sets}×${amount}`
  else if (e.sets) s = `${e.sets} sets`
  else if (amount) s = amount
  if (e.kg) s += `${s ? ' ' : ''}@ ${e.kg}kg`
  if (e.rpe) s += `${s ? ' ' : ''}RPE${e.rpe}`
  return s
}

export function fmtCardio(c) {
  return `${c.type} ${c.duration}min${c.distance ? ' · ' + c.distance + 'km' : ''}${c.hr ? ' · ' + c.hr + 'bpm' : ''}${c.zone ? ' · ' + c.zone : ''}${c.calories ? ' · ' + c.calories + ' cal' : ''}`
}

// ---- zones -----------------------------------------------------------------

// Accepts the full label, "Zone 2", "Z2" or "2"; "Mixed" for the circuit option. Returns '' if no match.
export function matchZone(raw) {
  const v = (raw || '').trim().toLowerCase()
  if (!v) return ''
  const exact = CARDIO_ZONES.find(z => z.toLowerCase() === v)
  if (exact) return exact
  const n = v.match(/^(?:zone\s*|z\s*)?([1-5])\b/)
  if (n) return CARDIO_ZONES.find(z => z.startsWith(`Zone ${n[1]} `)) || ''
  return CARDIO_ZONES.find(z => z.toLowerCase().startsWith(v)) || ''
}

// ---- last-time lookups -----------------------------------------------------

export function lastExercise(exercises, name, excludeSessionId) {
  const n = (name || '').toLowerCase()
  let best = null
  exercises.forEach(e => {
    if ((e.name || '').toLowerCase() !== n || e.sessionId === excludeSessionId) return
    if (!best || (e.date || '') >= (best.date || '')) best = e
  })
  return best
}

export function lastCardio(cardio, type, excludeSessionId) {
  let best = null
  cardio.forEach(c => {
    if (c.type !== type || c.sessionId === excludeSessionId) return
    if (!best || (c.date || '') >= (best.date || '')) best = c
  })
  return best
}

// ---- programmes ------------------------------------------------------------

export function dayKey(programme, day) { return `${programme}||${day}` }

// [{ key, programme, day }] in the order they first appear in the sheet.
export function listDays(programmeRows) {
  const seen = new Map()
  programmeRows.forEach(r => {
    const k = dayKey(r.programme, r.day)
    if (!seen.has(k)) seen.set(k, { key: k, programme: r.programme, day: r.day })
  })
  return [...seen.values()]
}

function inferLogAs(r) {
  if (CARDIO_TYPES.some(t => t.toLowerCase() === r.exercise.toLowerCase())) return 'cardio'
  if (/warm/i.test(r.section)) return 'tick'
  return 'exercise'
}

// Rows for one day, sorted by order, each validated against the library / cardio types.
export function buildDayRows(programmeRows, programme, day, library) {
  const rows = programmeRows
    .filter(r => r.programme === programme && r.day === day)
    .map((r, i) => ({ ...r, _i: i, _order: parseFloat(r.order) }))
    .sort((a, b) => {
      const ao = Number.isNaN(a._order) ? Infinity : a._order
      const bo = Number.isNaN(b._order) ? Infinity : b._order
      return ao - bo || a._i - b._i
    })
  const keyCount = {}
  return rows.map(r => {
    const raw = r.logAs.toLowerCase()
    const logAs = raw ? raw : inferLogAs(r)
    const problems = []
    if (!LOG_AS.includes(logAs)) problems.push(`logAs "${r.logAs}" must be tick, exercise or cardio`)
    let exercise = r.exercise
    let known = false
    if (logAs === 'cardio') {
      const t = CARDIO_TYPES.find(t => t.toLowerCase() === r.exercise.toLowerCase())
      if (t) { exercise = t; known = true }
      else problems.push(`"${r.exercise || '(blank)'}" isn't one of the app's cardio types`)
    } else {
      const lib = findLibrary(library, r.exercise)
      if (lib) { exercise = lib.name; known = true }
      else problems.push(`"${r.exercise || '(blank)'}" isn't in your exercise library`)
    }
    const zone = logAs === 'cardio' ? matchZone(r.zone) : ''
    const zoneProblem = logAs === 'cardio' && r.zone && !zone ? `Zone "${r.zone}" doesn't match the app's zones` : ''
    const base = `${r.order}|${r.section}|${r.label}|${r.exercise}`
    keyCount[base] = (keyCount[base] || 0) + 1
    const key = keyCount[base] > 1 ? `${base}#${keyCount[base]}` : base
    return { ...r, key, logAs, exercise, templateExercise: r.exercise, known, problems, zone, zoneProblem }
  })
}

// Group rows into sections, keeping the order sections first appear.
export function groupSections(rows) {
  const out = []
  rows.forEach(r => {
    const name = r.section || 'Other'
    let g = out.find(s => s.name === name)
    if (!g) { g = { name, rows: [] }; out.push(g) }
    g.rows.push(r)
  })
  return out
}

// Plain-text programme summary for Atlas.
export function programmeContext(programmeRows, library) {
  return listDays(programmeRows).map(d => {
    const rows = buildDayRows(programmeRows, d.programme, d.day, library)
    const lines = groupSections(rows).map(sec => `  ${sec.name}: ` + sec.rows.map(r => {
      const parts = [r.sets && r.prescription ? `${r.sets} × ${r.prescription}` : (r.prescription || (r.sets ? r.sets + ' sets' : ''))]
      if (r.target) parts.push(r.target)
      if (r.zone) parts.push(r.zone)
      if (r.rest) parts.push('rest ' + r.rest)
      const detail = parts.filter(Boolean).join(', ')
      return `${r.label ? r.label + ' ' : ''}${r.templateExercise}${detail ? ' (' + detail + ')' : ''}${r.cue ? ' [cue: ' + r.cue + ']' : ''}`
    }).join('; '))
    return `${d.programme} — ${d.day}:\n${lines.join('\n')}`
  }).join('\n')
}

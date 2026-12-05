import { google } from 'googleapis'

const SHEET_ID = process.env.GOOGLE_SPREADSHEET_ID

async function getSheets() {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
  return google.sheets({ version: 'v4', auth })
}

async function appendRow(sheets, sheetName, values) {
  await sheets.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `${sheetName}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [values] },
  })
}

// Whole columns, so reads don't silently stop at row 1000.
async function getRows(sheets, sheetName) {
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: `${sheetName}!A:Z`,
    })
    return res.data.values || []
  } catch { return [] }
}

async function clearAndWrite(sheets, sheetName, values) {
  await sheets.spreadsheets.values.clear({
    spreadsheetId: SHEET_ID,
    range: `${sheetName}!A:Z`,
  })
  if (values.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${sheetName}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values },
    })
  }
}

function blank(v) {
  return v === '' || v == null || v === 0 || Number.isNaN(v) ? '' : v
}

// Exercises: A sessionId, B date, C category, D name, E sets, F reps, G kg, H rpe, I seconds, J metres
function exerciseRow(e) {
  return [e.sessionId, e.date, e.category, e.name, blank(e.sets), blank(e.reps), blank(e.kg), e.rpe || '', blank(e.seconds), blank(e.metres)]
}

// Cardio: A sessionId, B date, C type, D duration, E distance, F hr, G zone, H calories
function cardioRow(c) {
  return [c.sessionId, c.date, c.type, c.duration, c.distance || '', c.hr || '', c.zone || '', c.calories || '']
}

function normaliseMeasure(m) {
  const v = (m || '').trim().toLowerCase()
  return v === 'seconds' || v === 'metres' ? v : 'reps'
}

// Index of the last row whose text columns match exactly and numeric columns match by value.
function lastMatchingRow(rows, target, textCols, numCols) {
  const num = v => +v || 0
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    if (textCols.every(c => (r[c] ?? '') === String(target[c] ?? '')) && numCols.every(c => num(r[c]) === num(target[c]))) return i
  }
  return -1
}

async function deleteSheetRow(sheets, sheetName, rowIndex) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties(sheetId,title)' })
  const sheet = meta.data.sheets.find(s => s.properties.title === sheetName)
  if (!sheet) throw new Error(`Tab ${sheetName} not found`)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { requests: [{ deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: rowIndex, endIndex: rowIndex + 1 } } }] },
  })
}

export async function POST(request) {
  try {
    const body = await request.json()
    const { action } = body
    const sheets = await getSheets()

    if (action === 'saveSession') {
      const s = body.session
      await appendRow(sheets, 'Sessions', [s.id, s.date, s.name || '', s.duration, s.rpe, s.notes || '', s.type || 'Strength'])
      return Response.json({ ok: true })
    }

    if (action === 'updateSession') {
      const s = body.session
      const rows = await getRows(sheets, 'Sessions')
      const rowIndex = rows.findIndex(r => r[0] === s.id)
      if (rowIndex === -1) return Response.json({ error: 'Session not found' }, { status: 404 })
      await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `Sessions!A${rowIndex + 1}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [[s.id, s.date, s.name || '', s.duration, s.rpe, s.notes || '', s.type || 'Strength']] },
      })
      return Response.json({ ok: true })
    }

    if (action === 'getSessions') {
      const rows = await getRows(sheets, 'Sessions')
      const sessions = rows.map(r => ({
        id: r[0], date: r[1], name: r[2] || '', duration: +r[3],
        rpe: r[4], notes: r[5] || '', type: r[6] || 'Strength',
      }))
      return Response.json({ sessions: sessions.reverse() })
    }

    if (action === 'saveExercise') {
      await appendRow(sheets, 'Exercises', exerciseRow(body.exercise))
      return Response.json({ ok: true })
    }

    if (action === 'getExercises') {
      const rows = await getRows(sheets, 'Exercises')
      const exercises = rows.map(r => ({
        sessionId: r[0], date: r[1], category: r[2], name: r[3],
        sets: +r[4] || 0, reps: +r[5] || 0, kg: +r[6] || 0, rpe: r[7] || '',
        seconds: +r[8] || 0, metres: +r[9] || 0,
      }))
      return Response.json({ exercises })
    }

    // Undo a ticked programme row: delete the last row in this session with identical values.
    if (action === 'deleteExercise') {
      const target = exerciseRow(body.exercise)
      const rows = await getRows(sheets, 'Exercises')
      const idx = lastMatchingRow(rows, target, [0, 2, 3], [4, 5, 6, 7, 8, 9])
      if (idx === -1) return Response.json({ error: 'Logged row not found in Exercises sheet' }, { status: 404 })
      await deleteSheetRow(sheets, 'Exercises', idx)
      return Response.json({ ok: true })
    }

    if (action === 'saveCardio') {
      await appendRow(sheets, 'Cardio', cardioRow(body.cardio))
      return Response.json({ ok: true })
    }

    if (action === 'deleteCardio') {
      const target = cardioRow(body.cardio)
      const rows = await getRows(sheets, 'Cardio')
      const idx = lastMatchingRow(rows, target, [0, 2, 6], [3, 4, 5, 7])
      if (idx === -1) return Response.json({ error: 'Logged row not found in Cardio sheet' }, { status: 404 })
      await deleteSheetRow(sheets, 'Cardio', idx)
      return Response.json({ ok: true })
    }

    // ExerciseLibrary tab (no header): A name, B category, C measure
    if (action === 'getLibrary') {
      const rows = await getRows(sheets, 'ExerciseLibrary')
      const library = rows
        .filter(r => (r[0] || '').trim())
        .map(r => ({ name: r[0].trim(), category: (r[1] || '').trim(), measure: normaliseMeasure(r[2]) }))
      return Response.json({ library })
    }

    if (action === 'addLibraryExercise') {
      const e = body.exercise || {}
      const name = (e.name || '').trim().replace(/\s+/g, ' ')
      if (!name || !e.category) return Response.json({ error: 'Name and category are required' }, { status: 400 })
      const rows = await getRows(sheets, 'ExerciseLibrary')
      const existing = rows.find(r => (r[0] || '').trim().toLowerCase() === name.toLowerCase())
      if (existing) {
        return Response.json({ exists: true, exercise: { name: existing[0].trim(), category: (existing[1] || '').trim(), measure: normaliseMeasure(existing[2]) } })
      }
      const exercise = { name, category: e.category, measure: normaliseMeasure(e.measure) }
      await appendRow(sheets, 'ExerciseLibrary', [exercise.name, exercise.category, exercise.measure])
      return Response.json({ ok: true, exercise })
    }

    // Programmes tab (no header): A programme, B active, C day, D order, E section, F label,
    // G exercise, H logAs, I sets, J prescription, K target, L rest, M cue, N zone
    if (action === 'getProgrammes') {
      const rows = await getRows(sheets, 'Programmes')
      const programmes = rows
        .map((r, i) => ({
          sheetRow: i + 1,
          programme: (r[0] || '').trim(), active: (r[1] || '').trim(), day: (r[2] || '').trim(),
          order: (r[3] || '').trim(), section: (r[4] || '').trim(), label: (r[5] || '').trim(),
          exercise: (r[6] || '').trim(), logAs: (r[7] || '').trim(), sets: (r[8] || '').trim(),
          prescription: (r[9] || '').trim(), target: (r[10] || '').trim(), rest: (r[11] || '').trim(),
          cue: (r[12] || '').trim(), zone: (r[13] || '').trim(),
        }))
        .filter(p => p.programme && p.day && /^(y|yes|true)$/i.test(p.active))
      return Response.json({ programmes })
    }

    if (action === 'getCardio') {
      const rows = await getRows(sheets, 'Cardio')
      const cardio = rows.map(r => ({
        sessionId: r[0], date: r[1], type: r[2], duration: +r[3],
        distance: r[4] || '', hr: r[5] || '', zone: r[6] || '', calories: r[7] || '',
      }))
      return Response.json({ cardio })
    }

    if (action === 'saveReflection') {
      const r = body.reflection
      await appendRow(sheets, 'Reflections', [r.sessionId, r.date, r.energy, r.sleep || '', r.stress || '', r.notes || ''])
      return Response.json({ ok: true })
    }

    if (action === 'getReflections') {
      const rows = await getRows(sheets, 'Reflections')
      const reflections = rows.map(r => ({
        sessionId: r[0], date: r[1], energy: +r[2], sleep: +r[3], stress: +r[4], notes: r[5] || '',
      }))
      return Response.json({ reflections })
    }

    if (action === 'saveCheckIn') {
      const c = body.checkIn
      const rows = await getRows(sheets, 'CheckIns')
      const rowIndex = rows.findIndex(r => r[0] === c.date)
      const values = [c.date, new Date().toISOString(), c.lightsOut || '', c.wakeTime || '', c.wokenBy || '', c.quality || '', c.energy || '', c.stress || '', c.notes || '', c.sleepOpportunityMin != null ? c.sleepOpportunityMin : '']
      if (rowIndex === -1) {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SHEET_ID,
          range: 'CheckIns!A1',
          valueInputOption: 'RAW',
          requestBody: { values: [values] },
        })
      } else {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SHEET_ID,
          range: `CheckIns!A${rowIndex + 1}`,
          valueInputOption: 'RAW',
          requestBody: { values: [values] },
        })
      }
      return Response.json({ ok: true, loggedAt: values[1] })
    }

    if (action === 'getCheckIns') {
      const rows = await getRows(sheets, 'CheckIns')
      const checkIns = rows.map(r => ({
        date: r[0], loggedAt: r[1] || '', lightsOut: r[2] || '', wakeTime: r[3] || '',
        wokenBy: r[4] || '', quality: r[5] || '', energy: r[6] || '', stress: r[7] || '', notes: r[8] || '',
        sleepOpportunityMin: r[9] || '',
      }))
      return Response.json({ checkIns })
    }

    if (action === 'saveProfile') {
      const p = body.profile
      await clearAndWrite(sheets, 'Profile', [[p.age, p.experience, p.injuries, p.goals, p.notes, p.targetBedtime || '']])
      return Response.json({ ok: true })
    }

    if (action === 'getProfile') {
      const rows = await getRows(sheets, 'Profile')
      if (!rows.length) return Response.json({ profile: null })
      const r = rows[0]
      return Response.json({ profile: { age: r[0], experience: r[1], injuries: r[2], goals: r[3], notes: r[4], targetBedtime: r[5] || '21:30' } })
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 })
  } catch (error) {
    console.error('Sheets API error:', error)
    return Response.json({ error: error.message }, { status: 500 })
  }
}

'use client'
import { useState } from 'react'
import styles from '../page.module.css'
import NewExercisePanel from './NewExercisePanel'
import {
  CARDIO_TYPES, CARDIO_ZONES, MEASURE_LABEL, findLibrary, measureOf, namesInCategory,
  groupSections, lastExercise, lastCardio, fmtFigures, fmtCardio, fmtDate,
} from '../lib/exercises'

export function defaultDraft(row) {
  const sets = /^\d+(\.\d+)?$/.test(row.sets) ? row.sets : ''
  return { name: row.exercise, sets, amount: '', kg: '', rpe: '', duration: '', distance: '', hr: '', zone: row.zone || '', calories: '' }
}

export function isKnownName(row, name, library) {
  return row.logAs === 'cardio' ? CARDIO_TYPES.includes(name) : !!findLibrary(library, name)
}

const LOGAS_TAG = {
  tick: { text: 'Mobility', bg: '#ffedd5', color: '#9a3412' },
  cardio: { text: 'Cardio', bg: '#d1fae5', color: '#065f46' },
}

export default function ProgrammeDay({
  title, rows, library, categories, exercises, cardio, sessionId,
  ticked, drafts, busyKey, onDraft, onTick, onUndo, onAddToLibrary, onChangeDay,
}) {
  const [newFor, setNewFor] = useState(null) // { key, initialName }

  const doneCount = rows.filter(r => ticked[r.key]).length

  return (
    <div className={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div>
          <div className={styles.sectionLabel} style={{ margin: 0 }}>Programme day</div>
          <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{title}</div>
          <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{doneCount} of {rows.length} done · ticking a row saves it straight away</div>
        </div>
        {doneCount === 0 && onChangeDay && (
          <button className={styles.btnGhost} style={{ fontSize: 11, padding: '4px 10px' }} onClick={onChangeDay}>Change day</button>
        )}
      </div>

      {rows.length === 0 && (
        <p style={{ fontSize: 13, color: '#b45309' }}>This day is no longer in the Programmes tab (or isn&apos;t active). Anything already ticked is still saved.</p>
      )}

      {groupSections(rows).map(sec => (
        <div key={sec.name} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', margin: '6px 0 6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{sec.name}</div>
          {sec.rows.map(row => {
            const draft = drafts[row.key] || defaultDraft(row)
            const done = ticked[row.key]
            const nameOk = isKnownName(row, draft.name, library)
            const logAsBad = !['tick', 'exercise', 'cardio'].includes(row.logAs)
            const set = (field, value) => onDraft(row.key, field, value)
            const tag = LOGAS_TAG[row.logAs]
            const meta = [
              [row.sets && row.prescription ? `${row.sets} × ${row.prescription}` : (row.prescription || (row.sets ? `${row.sets} sets` : ''))],
              [row.target], [row.rest ? `Rest ${row.rest}` : ''],
            ].flat().filter(Boolean).join(' · ')

            if (done) {
              const s = done.saved
              return (
                <div key={row.key} className={styles.rowBlock} style={{ background: '#f0fdf4', borderColor: '#bbf7d0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 13 }}>
                      <span style={{ color: '#16a34a', fontWeight: 700, marginRight: 6 }}>✓</span>
                      {row.label && <span style={{ fontWeight: 700, marginRight: 6 }}>{row.label}</span>}
                      <span style={{ fontWeight: 500 }}>{done.kind === 'cardio' ? s.type : s.name}</span>
                      <span style={{ color: '#555', marginLeft: 6, fontSize: 12 }}>
                        {done.kind === 'cardio' ? fmtCardio(s).replace(s.type + ' ', '') : fmtFigures(s)}
                      </span>
                    </div>
                    <button className={styles.btnGhost} style={{ fontSize: 11, padding: '4px 10px', flexShrink: 0 }} disabled={busyKey === row.key} onClick={() => onUndo(row)}>
                      {busyKey === row.key ? '…' : 'Undo'}
                    </button>
                  </div>
                </div>
              )
            }

            let last = null
            if (row.logAs === 'cardio') {
              const c = lastCardio(cardio, draft.name, sessionId)
              last = c ? `${fmtDate(c.date)} · ${fmtCardio(c).replace(c.type + ' ', '')}` : null
            } else {
              const e = lastExercise(exercises, draft.name, sessionId)
              last = e ? `${fmtDate(e.date)} · ${fmtFigures(e) || 'done'}` : null
            }
            const measure = measureOf(library, draft.name)

            return (
              <div key={row.key} className={styles.rowBlock} style={!nameOk || logAsBad ? { borderColor: '#fca5a5', background: '#fef2f2' } : undefined}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  {row.label && <span className={styles.tag} style={{ background: '#111', color: '#fff' }}>{row.label}</span>}
                  {tag && <span className={styles.tag} style={{ background: tag.bg, color: tag.color }}>{tag.text}</span>}
                  <div style={{ flex: 1 }}>
                    <select
                      value={draft.name}
                      onChange={e => {
                        if (e.target.value === '__new__') setNewFor({ key: row.key, initialName: '' })
                        else set('name', e.target.value)
                      }}
                      style={{ padding: '6px 10px', fontWeight: 500 }}
                    >
                      {!nameOk && <option value={draft.name}>{draft.name || '(blank)'} — not recognised</option>}
                      {row.logAs === 'cardio'
                        ? CARDIO_TYPES.map(t => <option key={t}>{t}</option>)
                        : categories.map(cat => {
                          const names = namesInCategory(library, cat)
                          return names.length ? <optgroup key={cat} label={cat}>{names.map(n => <option key={n}>{n}</option>)}</optgroup> : null
                        })}
                      {row.logAs !== 'cardio' && <option value="__new__">+ New exercise…</option>}
                    </select>
                  </div>
                </div>

                {(!nameOk || logAsBad) && (
                  <div style={{ fontSize: 12, color: '#b91c1c', marginBottom: 6 }}>
                    ⚠ {logAsBad
                      ? `logAs "${row.logAs}" must be tick, exercise or cardio — fix it in the Programmes tab.`
                      : row.logAs === 'cardio'
                        ? `"${draft.name}" isn't one of the app's cardio types. Pick one above.`
                        : `"${draft.name}" isn't in your exercise library. Pick one above or add it.`}
                    {!logAsBad && row.logAs !== 'cardio' && draft.name && (
                      <button className={styles.btnGhost} style={{ fontSize: 11, padding: '2px 8px', marginLeft: 6 }} onClick={() => setNewFor({ key: row.key, initialName: draft.name })}>
                        Add “{draft.name}” to library
                      </button>
                    )}
                  </div>
                )}

                {newFor?.key === row.key && (
                  <NewExercisePanel
                    library={library}
                    categories={categories}
                    initialName={newFor.initialName}
                    defaultCategory={row.logAs === 'tick' ? 'Mobility' : (findLibrary(library, row.exercise)?.category || 'Push')}
                    onPick={entry => { set('name', entry.name); setNewFor(null) }}
                    onCreate={async entry => { const saved = await onAddToLibrary(entry); set('name', saved.name); setNewFor(null) }}
                    onCancel={() => setNewFor(null)}
                  />
                )}

                {meta && <div style={{ fontSize: 12, color: '#374151', marginBottom: 2 }}>{meta}</div>}
                {row.zoneProblem && <div style={{ fontSize: 11, color: '#b45309' }}>⚠ {row.zoneProblem} — pick the zone below.</div>}
                {row.cue && (
                  <details style={{ fontSize: 12, color: '#555', marginBottom: 2 }}>
                    <summary style={{ cursor: 'pointer', color: '#888' }}>Sharon&apos;s cue</summary>
                    <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{row.cue}</div>
                  </details>
                )}
                <div style={{ fontSize: 11, color: '#888', marginBottom: 8 }}>Last: {last || 'not logged before'}</div>

                {row.logAs === 'cardio' ? (
                  <>
                    <div className={styles.grid3} style={{ marginBottom: 8 }}>
                      <div><label className={styles.fieldLabel}>Duration (min)</label><input type="number" inputMode="decimal" step="0.5" value={draft.duration} onChange={e => set('duration', e.target.value)} /></div>
                      <div><label className={styles.fieldLabel}>Distance (km)</label><input type="number" inputMode="decimal" step="0.1" value={draft.distance} onChange={e => set('distance', e.target.value)} /></div>
                      <div><label className={styles.fieldLabel}>Avg HR</label><input type="number" inputMode="numeric" value={draft.hr} onChange={e => set('hr', e.target.value)} /></div>
                    </div>
                    <div className={styles.grid2} style={{ marginBottom: 8 }}>
                      <div>
                        <label className={styles.fieldLabel}>Zone</label>
                        <select value={draft.zone} onChange={e => set('zone', e.target.value)}>
                          <option value="">—</option>
                          {CARDIO_ZONES.map(z => <option key={z}>{z}</option>)}
                        </select>
                      </div>
                      <div><label className={styles.fieldLabel}>Calories</label><input type="number" inputMode="numeric" value={draft.calories} onChange={e => set('calories', e.target.value)} /></div>
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
                    <div><label className={styles.fieldLabel}>Sets</label><input type="number" inputMode="numeric" min="1" placeholder={row.logAs === 'tick' ? 'opt.' : ''} value={draft.sets} onChange={e => set('sets', e.target.value)} /></div>
                    <div><label className={styles.fieldLabel}>{MEASURE_LABEL[measure]}</label><input type="number" inputMode="decimal" min="0" placeholder={row.logAs === 'tick' ? 'opt.' : ''} value={draft.amount} onChange={e => set('amount', e.target.value)} /></div>
                    <div><label className={styles.fieldLabel}>kg</label><input type="number" inputMode="decimal" min="0" step="0.5" placeholder={row.logAs === 'tick' ? 'opt.' : ''} value={draft.kg} onChange={e => set('kg', e.target.value)} /></div>
                    <div><label className={styles.fieldLabel}>RPE</label><input type="number" inputMode="decimal" min="1" max="10" placeholder={row.logAs === 'tick' ? 'opt.' : ''} value={draft.rpe} onChange={e => set('rpe', e.target.value)} /></div>
                  </div>
                )}

                <button
                  className={styles.btnSecondary}
                  style={{ width: '100%', fontWeight: 600 }}
                  disabled={!nameOk || logAsBad || busyKey === row.key}
                  onClick={() => onTick(row, draft)}
                >
                  {busyKey === row.key ? 'Saving…' : '☐ Tick — log it'}
                </button>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

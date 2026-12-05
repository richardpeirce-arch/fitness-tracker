'use client'
import { useState } from 'react'
import styles from '../page.module.css'
import { MEASURES, MEASURE_LABEL, findLibrary, suggestExercises } from '../lib/exercises'

// Inline "+ New exercise" form. Shows existing look-alikes first so a near-duplicate isn't created.
// onPick(entry) — an existing library exercise was chosen.
// onCreate({ name, category, measure }) — async; writes to the library and resolves to the saved entry.
export default function NewExercisePanel({ library, categories, initialName = '', defaultCategory = 'Push', onPick, onCreate, onCancel }) {
  const [name, setName] = useState(initialName)
  const [category, setCategory] = useState(categories.includes(defaultCategory) ? defaultCategory : categories[0])
  const [measure, setMeasure] = useState('reps')
  const [saving, setSaving] = useState(false)

  const exact = findLibrary(library, name)
  const suggestions = suggestExercises(library, name).filter(e => e !== exact)

  async function create() {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) { alert('Enter a name for the exercise.'); return }
    if (exact) { onPick(exact); return }
    setSaving(true)
    try { await onCreate({ name: clean, category, measure }) }
    catch (e) { alert('Error adding exercise: ' + (e.message || e)) }
    setSaving(false)
  }

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 12, marginTop: 8, marginBottom: 8, background: '#fafafa' }}>
      <div className={styles.sectionLabel} style={{ marginBottom: 8 }}>New exercise</div>
      <label className={styles.fieldLabel}>Name</label>
      <input type="text" autoFocus placeholder="Start typing…" value={name} onChange={e => setName(e.target.value)} />

      {exact && (
        <div style={{ fontSize: 12, color: '#166534', marginTop: 6 }}>
          “{exact.name}” already exists ({exact.category}, {exact.measure}).{' '}
          <button className={styles.btnGhost} style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => onPick(exact)}>Use it</button>
        </div>
      )}

      {suggestions.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 11, color: '#888', marginBottom: 4 }}>Did you mean one of these?</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {suggestions.map(s => (
              <button key={s.name} className={styles.btnGhost} style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onPick(s)}>
                {s.name} <span style={{ color: '#aaa' }}>· {s.category}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!exact && (
        <>
          <div className={styles.grid2} style={{ marginTop: 10, marginBottom: 10 }}>
            <div>
              <label className={styles.fieldLabel}>Category</label>
              <select value={category} onChange={e => setCategory(e.target.value)}>
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={styles.fieldLabel}>Measured in</label>
              <select value={measure} onChange={e => setMeasure(e.target.value)}>
                {MEASURES.map(m => <option key={m} value={m}>{MEASURE_LABEL[m]}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className={styles.btnPrimary} onClick={create} disabled={saving || !name.trim()}>{saving ? 'Adding…' : 'Add to library'}</button>
            <button className={styles.btnGhost} onClick={onCancel}>Cancel</button>
          </div>
        </>
      )}
      {exact && <div style={{ marginTop: 8 }}><button className={styles.btnGhost} onClick={onCancel}>Cancel</button></div>}
    </div>
  )
}

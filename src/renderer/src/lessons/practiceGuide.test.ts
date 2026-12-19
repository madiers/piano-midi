import { describe, expect, it } from 'vitest'
import { ANCHORS } from '@shared/types'
import { ALL_LESSONS, getLesson } from './curriculum'
import { EXAMPLES } from './curriculum/examples'
import { accompaniment, cadence, firstDuet } from './curriculum/pieces'
import { generatePhrase, phraseFitsRange } from './generator'
import { PerformanceGrader } from './PerformanceGrader'
import { reviewBar, sequence, roundProgress } from './practiceGuide'

describe('guided practice', () => {
  it('gives every concept a playable demonstration inside its octave range', () => {
    const concepts = ALL_LESSONS.filter(l => l.kind === 'concept')
    expect(Object.keys(EXAMPLES).sort()).toEqual(concepts.map(l => l.id).sort())
    for (const lesson of concepts) {
      const { low, high } = ANCHORS[lesson.anchor ?? 'MID']
      const example = EXAMPLES[lesson.id]!
      expect(phraseFitsRange(example.phrase, low, high), lesson.id).toBe(true)
      expect(sequence(example.phrase).length).toBeGreaterThan(1)
    }
  })

  it('takes turns by bar until hands together is introduced', () => {
    for (const id of ['u4.4', 'u6.6', 'u7.7']) {
      const exercise = getLesson(id)!.exercise
      if (exercise?.kind !== 'sightRead') throw Error(id)
      const phrase = generatePhrase(exercise.generator, 7)
      for (let i = 0; i < phrase.bars; i++) {
        const notes = phrase.notes.filter(n => Math.floor(n.startBeats / 4) === i)
        expect([...new Set(notes.map(n => n.hand))]).toEqual([i % 2 ? 'right' : 'left'])
      }
    }
  })

  it('begins with whole notes in the left hand and a moving melody', () => {
    const bass = firstDuet.notes.filter(n => n.hand === 'left')
    expect(bass).toHaveLength(8)
    expect(bass.every(n => n.durationBeats === 4)).toBe(true)
    expect(sequence(firstDuet)[0]?.keys).toEqual([48, 60])
  })

  it('keeps the same harmony and tune when breaking up the chords', () => {
    const melody = (broken: boolean) => accompaniment(broken).notes.filter(n => n.hand === 'right')
    expect(melody(true).map(n => n.midi)).toEqual(melody(false).map(n => n.midi))
    expect(cadence.notes.map(n => n.midi[1])).toEqual([52,53,52,55,52,53,55,52])
    const bass = accompaniment(true).notes.filter(n => n.hand === 'left')
    cadence.notes.forEach((chord, i) => {
      expect(bass.slice(i * 4, i * 4 + 4).map(n => n.midi[0]))
        .toEqual([0, 2, 1, 2].map(j => chord.midi[j]))
    })
  })

  it('replays the most difficult bar slowly while keeping the original score intact', () => {
    expect(reviewBar(cadence, new Map())).toBeNull()
    const example = reviewBar(cadence, new Map([['n0', 'ok'], ['n3', 'missed']]))!
    expect(example.phrase.notes[0]).toMatchObject({ id: 'n3', startBeats: 0 })
    expect(example.phrase.tempoBpm).toBeLessThan(cadence.tempoBpm)
    expect(cadence.notes[3]?.startBeats).toBe(12)
  })

  it('keeps a partially played chord highlighted until its last pitch', () => {
    const grader = new PerformanceGrader(PerformanceGrader.fromPhrase(cadence, 60),
      { profile: 'standard', bpm: 60, waitMode: true })
    grader.noteOn(52, 1000, 80)
    expect(grader.pendingKeys).toEqual([48, 55])
  })

  it('requires the planned rounds and keeps earlier passes after a missed round', () => {
    const first = roundProgress(undefined, 2, true)
    expect(first).toEqual({ passedRounds: 1, completed: false })
    const saved = { ...first, lessonId: 'u12.8', bestScore: 1, bestPitchAccuracy: 1,
      bestTempoPercent: 100, stars: 3 as const, attempts: 1, lastPlayedAt: '' }
    expect(roundProgress(saved, 2, false)).toEqual(first)
    expect(roundProgress(saved, 2, true).completed).toBe(true)
  })

  it('retains the cost of incorrect guesses in Wait mode', () => {
    const phrase = EXAMPLES['u0.1']!.phrase
    const grader = new PerformanceGrader(PerformanceGrader.fromPhrase(phrase, 80),
      { profile: 'standard', bpm: 80, waitMode: true, tempoPercent: 0 })
    ;[62,60,60].forEach((midi,i) => grader.noteOn(midi, i * 1000, 80))
    expect(grader.complete()).toMatchObject({ totalExpected: 2, wrong: 1, pitchAccuracy: 2 / 3 })
  })
})

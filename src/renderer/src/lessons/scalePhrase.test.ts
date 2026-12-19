import { describe, expect, it } from 'vitest'
import { getLesson } from './curriculum'
import { scalePhrase } from './scalePhrase'
import { PerformanceGrader } from './PerformanceGrader'

function exercise(id: string) {
  const ex = getLesson(id)?.exercise
  if (ex?.kind !== 'scaleRun') throw Error('Expected a scale exercise')
  return scalePhrase(ex)
}

describe('scale lesson playback', () => {
  it('puts both hands on the same beats an octave apart', () => {
    const phrase = exercise('u12.6')
    expect(phrase.gradedHands).toBe('both')
    expect(new Set(phrase.notes.map(n => n.id)).size).toBe(16)
    for (let beat = 0; beat < 8; beat++) {
      const pair = phrase.notes.filter(n => n.startBeats === beat)
      expect(pair.map(n => n.hand)).toEqual(['right', 'left'])
      expect(pair[0]!.midi[0]! - pair[1]!.midi[0]!).toBe(12)
    }
  })

  it('accepts the left hand first at a simultaneous onset in wait mode', () => {
    const phrase = exercise('u12.6')
    const grader = new PerformanceGrader(PerformanceGrader.fromPhrase(phrase, 60),
      { profile: 'standard', bpm: 60, waitMode: true })
    for (let beat = 0; beat < 8; beat++) {
      for (const note of phrase.notes.filter(n => n.startBeats === beat).reverse()) {
        grader.noteOn(note.midi[0]!, beat * 1000, 80)
      }
    }
    expect(grader.isFinished).toBe(true)
    expect(grader.complete()).toMatchObject({ correct: 16, wrong: 0 })
  })

  it('identifies the uneven crossing separately for each hand', () => {
    const phrase = exercise('u12.6')
    const grader = new PerformanceGrader(PerformanceGrader.fromPhrase(phrase, 60),
      { profile: 'standard', bpm: 60 })
    grader.start(0)
    for (const n of phrase.notes) {
      const lag = n.hand === 'right' && n.startBeats >= 3 ? 80 : 0
      grader.noteOn(n.midi[0]!, n.startBeats * 1000 + lag, 80)
    }
    expect(grader.complete().largestGapError).toEqual({ from: 64, to: 65, ms: 80 })
  })

  it('continues the fingering across the octave boundary', () => {
    expect(exercise('u12.7').notes.map(n => n.fingers?.[0])).toEqual(
      [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5])
  })
})

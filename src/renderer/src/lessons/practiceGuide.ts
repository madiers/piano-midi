import type { LessonResult, Phrase } from '@shared/types'
import type { Example } from './curriculum/examples'
import type { NoteOutcome } from './grading'

export function sequence(phrase: Phrase) {
  const steps = new Map<number, Set<number>>()
  for (const note of phrase.notes) {
    const step = steps.get(note.startBeats) ?? new Set<number>()
    note.midi.forEach(midi => step.add(midi))
    steps.set(note.startBeats, step)
  }
  return [...steps.entries()].sort(([a], [b]) => a - b).map(([beat, keys]) => ({ beat, keys: [...keys] }))
}

// A repair exercise only ever reuses the attempted material. Fresh sight
// reading still gets a new seed when the learner takes the graded retry.
export function reviewBar(phrase: Phrase, outcomes: Map<string, NoteOutcome>): Example | null {
  const beats = phrase.timeSignature[0]
  const scores = new Map<number, number>()
  for (const note of phrase.notes) {
    const result = outcomes.get(note.id)
    const cost = result === 'wrong-pitch' || result === 'missed' ? 2 : result === 'ok' ? 1 : 0
    if (!cost) continue
    const bar = Math.floor(note.startBeats / beats)
    scores.set(bar, (scores.get(bar) ?? 0) + cost)
  }
  const worst = [...scores].sort((a, b) => b[1] - a[1])[0]
  if (!worst) return null
  const bar = worst[0]
  const notes = phrase.notes.filter(n => Math.floor(n.startBeats / beats) === bar)
    .map(n => ({ ...n, startBeats: n.startBeats - bar * beats }))
  return {
    cue: 'Focus on bar ' + (bar + 1) + '. Hear it slowly, then play the marked keys. This practice does not change your score.',
    phrase: { ...phrase, notes, bars: 1, tempoBpm: Math.round(phrase.tempoBpm * 0.65) },
    flats: phrase.keySignatureFifths < 0
  }
}

// Keep completed lessons from older versions unlocked. A slow rehearsal
// never consumes a round or erases earlier successful attempts.
export function roundProgress(previous: LessonResult | undefined, rounds: number, passed: boolean) {
  const count = previous?.completed ? rounds : previous?.passedRounds ?? 0
  const passedRounds = Math.min(rounds, count + Number(passed))
  return { passedRounds, completed: passedRounds >= rounds }
}

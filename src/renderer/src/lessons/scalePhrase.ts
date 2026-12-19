import type { Phrase, ScaleRunExercise } from '@shared/types'
import { scaleNotes, LH_MAJOR_SCALE_FINGERING, RH_MAJOR_SCALE_FINGERING } from '../music/scales'
import { phraseFromNotes } from './generator'

export function scalePhrase(exercise: ScaleRunExercise): Phrase {
  function part(hand: 'left' | 'right'): Phrase {
    const tonic = exercise.tonicMidi - (exercise.hands === 'both' && hand === 'left' ? 12 : 0)
    const pitches = scaleNotes(tonic, exercise.scaleType, exercise.octaves)
    const pattern = hand === 'left' ? LH_MAJOR_SCALE_FINGERING : RH_MAJOR_SCALE_FINGERING
    const fingers = pitches.map((_, i) => {
      if (i === pitches.length - 1) return pattern[7]
      if (hand === 'left' && i > 0 && i % 7 === 0) return 4
      return pattern[i % 7]!
    })
    return phraseFromNotes(pitches, { tempoBpm: exercise.tempoBpm, hand, fingers })
  }
  if (exercise.hands !== 'both') return part(exercise.hands === 'left' ? 'left' : 'right')
  const right = part('right')
  const left = part('left')
  return {
    ...right, gradedHands: 'both',
    notes: right.notes.flatMap((note, i) => [note, { ...left.notes[i]!, id: 'lh-' + note.id }])
  }
}

import { phraseFromSpec } from '../generator'
import { PRIMARY_CHORDS_C } from './helpers'

const { I, IV, V7 } = PRIMARY_CHORDS_C
const harmony = [I, IV, I, V7, I, IV, V7, I]

export const cadence = phraseFromSpec(
  harmony.map(midi => ({ midi, beats: 4, hand: 'left' })),
  { tempoBpm: 63, gradedHands: 'left' }
)

// Each bar belongs to the harmony at the same index above. The second
// statement answers the first one and closes on the tonic.
const tune = [
  [60, 64, 67], [69, 67, 65], [64, 62, 60], [62, 65, 67],
  [67, 64, 60], [60, 65, 69], [67, 65, 62], [64, 62, 60]
]
export function accompaniment(broken: boolean) {
  const left = harmony.flatMap(chord => broken
    ? [0, 2, 1, 2].map(i => ({ midi: [chord[i]!], beats: 1, hand: 'left' as const }))
    : [{ midi: chord, beats: 4, hand: 'left' as const }])
  const right = tune.flatMap(bar => bar.map((midi, index) => ({
    midi, beats: index === 2 ? 2 : 1, hand: 'right' as const
  })))
  return phraseFromSpec([...left, ...right], { tempoBpm: 60, gradedHands: 'both' })
}

export const firstDuet = phraseFromSpec([
  ...[48, 53, 52, 55, 48, 53, 55, 48].map(midi => ({ midi, hand: 'left' as const, beats: 4 })),
  ...[[60, 64], [65, 64], [62, 64], [67, 62], [60, 62, 64], [65, 64, 62],
    [67, 65, 62], [64, 62, 60]].flatMap(bar => bar.map((midi, i) => ({
      midi, beats: bar.length === 2 || i === 2 ? 2 : 1
    })))
], { tempoBpm: 60, gradedHands: 'both' })

// Begin with a common tone, then approach the dominant from both directions.
export function chordChanges(key: 'C' | 'F') {
  const [one, four, five] = key === 'C' ? [I, IV, V7] as const
    : [[41, 45, 48], [41, 46, 50], [46, 48, 52]] as const
  return phraseFromSpec([one, four, one, five, four, five, one, one]
    .map(midi => ({ midi: [...midi], beats: 2, hand: 'left' })),
    { tempoBpm: 56, keySignatureFifths: key === 'C' ? 0 : -1, gradedHands: 'left' })
}

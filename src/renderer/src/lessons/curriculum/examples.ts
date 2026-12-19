import type { Phrase } from '@shared/types'
import { phraseFromSpec } from '../generator'
import { PRIMARY_CHORDS_C } from './helpers'

export interface Example {
  cue: string
  phrase: Phrase
  flats?: boolean
  shortFromBeat?: number
}

function example(cue: string, notes: (number | number[])[], beats: number[] = [], flats = false): Example {
  return {
    cue, flats,
    phrase: phraseFromSpec(notes.map((midi, i) => ({ midi, beats: beats[i] ?? 1 })), { tempoBpm: 80 })
  }
}

const { I, IV, V7 } = PRIMARY_CHORDS_C
const tonic = [60, 64, 67]

// Short call-and-response examples. A step can be a single key or a whole
// chord. Timing here is illustrative. Only the pitches are checked.
export const EXAMPLES: Record<string, Example> = {
  'u0.1': example('Find the pair of black keys near the middle. Play the white key just to their left twice. You can also click the marked key.', [60, 60]),
  'u0.5': example('Let your arm hang loosely. Play three nearby keys with the same easy motion, then release your hand.', [60, 62, 64]),
  'u1.1': example('Say each finger number as you play. Right thumb, index, middle, ring, little finger. Come back to your thumb.', [60,62,64,65,67,65,64,62,60]),
  'u2.1': example('Count two groups of four aloud. Return to C on each “one” and keep every beat evenly spaced.', [60,62,62,62,60,62,62,62]),
  'u2.3': example('Count to four twice. Play C on beats one and three, then let G ring through the next four counts.', [60,60,67], [2,2,4]),
  'u2.5': example('Count “ONE two three”. Play three short notes in the first bar and one three-beat note in the second.', [60,64,67,60], [1,1,1,3]),
  'u3.1': example('Leave your right thumb on C. Walk to G and back without sliding your hand.', [60,62,64,65,67,65,64,62,60]),
  'u3.3': example('Step up once, repeat the same key, then skip a white key. Say “step, repeat, skip” as you move.', [60,62,62,65,62,60]),
  'u4.1': example('Start with your left little finger on C3. Play fingers 5, 4, 3, 2, 1 and return down the same path.', [48,50,52,53,55,53,52,50,48]),
  'u5.1': example('In the treble clef, E sits on the bottom line, F in the first space and G on the next line. Trace that staircase up and back.', [64,65,67,65,64]),
  'u5.2': example('Find middle C with the right thumb. Lift it, then play the same key with your left thumb.', [60,60]),
  'u5.4': example('Start on the short line below the staff. Climb to D, then E. Come straight back from E to C in one skip.', [60,62,64,60]),
  'u6.1': example('Picture the treble clef curling around its second line. Play that G twice, first softly and then more firmly.', [67,67]),
  'u6.3': example('The dots on the bass clef surround F. Find F3 with your left index finger and repeat it without looking down.', [53,53]),
  'u7.1': example('Hear C to D, then C to E. Which pair leaves a white key in between?', [60,62,60,64], [1,2,1,2]),
  'u7.3': example('Keep your thumb on C. Reach to F with finger 4, then to G with finger 5. Listen for the wider fifth.', [60,65,60,67], [1,2,1,2]),
  'u7.5': example('Play C and E separately, then together. Repeat with C and G. Listen for two pitches in one attack.', [48,52,[48,52],48,55,[48,55]], [1,1,2,1,1,2]),
  'u7.6': { shortFromBeat: 4, ...example('Join the first three notes smoothly. Repeat them with short releases. Listen to the silence between attacks.', [60,62,64,60,62,64], [1,1,2,1,1,2]) },
  'u8.1': example('Count “one and two and three four”. Play the first four notes twice as fast as the last two.', [60,62,64,62,60,60], [.5,.5,.5,.5,1,1]),
  'u8.3': example('Start with G on the quiet second beat. Arrive on C for the strong first beat of the next bar.', [67,60,64,60], [1,1,1,2]),
  'u9.1': example('E to F is one half step with no key in between. F to G is a whole step. Feel the difference.', [64,65,67,65,64]),
  'u9.2': example('Play F, then F sharp. Approach the same black key from G. From this direction, think of it as G flat.', [65,66,67,66]),
  'u9.4': example('Play F sharp twice. Now cancel the sharp and play F natural on the white key.', [66,66,65,65]),
  'u10.1': example('Stack two thirds. Play C, E and G one at a time, then press all three together.', [60,64,67,tonic], [1,1,1,3]),
  'u10.3': example('Keep C and G in place. Lower only the middle note by a half step to turn C major into C minor, then return.', [tonic,[60,63,67],tonic], [2,2,2], true),
  'u10.5': example('Move the lowest note up an octave each time. Listen for the same C major harmony above three different bass notes.', [I,[52,55,60],[55,60,64]], [2,2,2]),
  'u11.1': example('Listen for the pull home. Play C, F, G7 and C. Hold the final C until the tension has settled.', [I,IV,V7,I], [2,2,2,4]),
  'u11.2': example('Keep the left little finger on C for the first two chords. Move to F for the compact G7 and resolve back to C.', [I,IV,V7,I], [2,2,2,4]),
  'u11.4': example('Play low, high, middle, high. Keep the top note light while the lower notes outline the harmony.', [48,55,52,55,48,57,53,57]),
  'u12.1': example('Play C through F. Pause, then play G through C. Notice the half step at the end of each group.', [60,62,64,65,67,69,71,72], [1,1,1,2,1,1,1,2]),
  'u12.2': example('Say “whole, whole, half, whole, whole, whole, half” as you move up the seven steps.', [60,62,64,65,67,69,71,72]),
  'u13.1': example('Check your new low C, then the C one octave higher. Leave your keyboard in this position for F major.', [36,48,36]),
  'u13.2': example('Play F to C. Your fourth finger moves to the black key B flat. On the way back, keep that same flat.', [53,55,57,58,60,58,57,55,53], [], true),
  'u14.1': example('Hear F sharp lead up to G. Repeat the last two notes and let G settle.', [62,64,66,67,66,67], [1,1,1,2,1,2]),
  'u14.2': example('Place the right thumb on G3. Play G through D with one finger per white key, then return to G.', [55,57,59,60,62,60,59,57,55]),
  'u14.4': example('Move the cadence to G. Play G, C, D7 and G. Listen for F sharp resolving up to G.', [[55,59,62],[55,60,64],[54,60,62],[55,59,62]], [2,2,2,4]),
  'u15.4': example('Make a short ending of your own. First play this C major answer. Repeat it with a new rhythm, keeping the last C.', [60,64,67,69,67,64,62,60], [1,1,1,1,1,1,2,4])
}

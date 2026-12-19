import { DEFAULT_SETTINGS, type AppSettings } from '@shared/types'

export const defaultKeyRelease = DEFAULT_SETTINGS.audio.keyRelease
export type KeyRelease = AppSettings['audio']['keyRelease']

// Apply damping relative to the level at key-up, independent of velocity.
// Eight time constants take the voice below -69 dB before disconnecting it.
// Ring out leaves the recording (or synth's own decay) untouched.
export function damp(gain: AudioParam, now: number, mode: KeyRelease | 'silence'): number | null {
  if (mode === 'ring') return null
  const tau = mode === 'silence' ? 0.003 : mode === 'short' ? 0.045 : 0.46
  gain.cancelAndHoldAtTime(now)
  gain.setTargetAtTime(0, now, tau)
  return now + 8 * tau
}

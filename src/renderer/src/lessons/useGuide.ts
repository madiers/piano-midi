import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Phrase } from '@shared/types'
import { useAppStore } from '../store/appStore'
import { sequence } from './practiceGuide'
import { noteName } from '../music/pitch'
import type { Example } from './curriculum/examples'

export function useGuide(example: Example | undefined, preview: Phrase | null, bpm: number) {
  const audio = useAppStore(s => s.audio)
  const addTap = useAppStore(s => s.addMidiTap)
  const [playing, setPlaying] = useState(false)
  const [lit, setLit] = useState<number[]>([])
  const timers = useRef(new Set<number>())
  const active = useRef(new Set<number>())
  const steps = useMemo(() => example ? sequence(example.phrase) : [], [example])
  const [cursor, setCursor] = useState({ index: 0, received: [] as number[], message: '' })
  const reset = useCallback(() => setCursor({ index: 0, received: [], message: '' }), [])
  const stop = useCallback(() => {
    timers.current.forEach(id => window.clearTimeout(id))
    timers.current.clear()
    active.current.forEach(midi => audio.noteOff(midi, 'short'))
    active.current.clear()
    setLit([])
    setPlaying(false)
  }, [audio])

  useEffect(() => {
    reset()
    return stop
  }, [example, preview, reset, stop])

  useEffect(() => {
    if (!example || playing) return
    return addTap(e => {
      if (e.type !== 'noteon' || e.velocity < 8) return
      setCursor(prev => {
        const step = steps[prev.index]
        if (!step) return prev
        const pending = step.keys.filter(key => !prev.received.includes(key))
        if (!pending.includes(e.note)) {
          const distance = pending[0]! - e.note
          const direction = distance > 0 ? 'right' : 'left'
          return { ...prev, message: 'You played ' + noteName(e.note, example.flats) + '. Move ' +
            (Math.abs(distance) === 12 ? 'one octave ' : '') + 'to the ' + direction + '.' }
        }
        if (pending.length > 1) return { ...prev, received: [...prev.received, e.note], message: '' }
        return { index: prev.index + 1, received: [], message: '' }
      })
    })
  }, [addTap, example, playing, steps])

  function listen(): void {
    if (playing) return stop()
    const phrase = example?.phrase ?? preview
    if (!phrase) return
    void audio.resume()
    setPlaying(true)
    const beatMs = 60000 / (example ? phrase.tempoBpm : bpm)
    const later = (fn: () => void, delay: number): void => {
      const id = window.setTimeout(() => { timers.current.delete(id); fn() }, delay)
      timers.current.add(id)
    }
    let end = 0
    for (const note of phrase.notes) {
      const start = note.startBeats * beatMs
      const length = example?.shortFromBeat === undefined ? 0.92
        : note.startBeats >= example.shortFromBeat ? 0.25 : 1
      const release = start + note.durationBeats * beatMs * length
      later(() => {
        for (const midi of note.midi) {
          active.current.add(midi)
          audio.noteOn(midi, note.hand === 'left' ? 68 : 84)
        }
        setLit([...active.current])
      }, start)
      later(() => {
        for (const midi of note.midi) {
          active.current.delete(midi)
          audio.noteOff(midi, 'short')
        }
        setLit([...active.current])
      }, release)
      end = Math.max(end, release)
    }
    later(stop, end + 50)
  }

  const targets = steps[cursor.index]?.keys.filter(m => !cursor.received.includes(m)) ?? []
  return { playing, listen, stop, reset, targets: playing ? lit : targets,
    index: cursor.index, total: steps.length, message: cursor.message,
    done: steps.length > 0 && cursor.index === steps.length }
}

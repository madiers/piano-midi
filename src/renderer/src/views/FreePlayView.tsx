import { useEffect, useState } from 'react'
import { Keyboard, Timer, VolumeX } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { PianoKeyboard } from '../components/PianoKeyboard'
import { Instruments, ReleaseControl, SoundSlider } from '../components/SoundControls'
import { Slider } from '../feed/slider/Slider'
import { noteName } from '../music/pitch'
import { identifyChord, chordName } from '../music/chords'
import { intervalName, semitoneInterval } from '../music/intervals'

import { useTypingPiano } from '../components/useTypingPiano'

export function FreePlayView(): React.JSX.Element {
  const held = useAppStore(s => s.heldNotes)
  const audio = useAppStore(s => s.audio)
  const settings = useAppStore(s => s.settings)
  const virtual = useAppStore(s => s.virtualKey)
  const shortcuts = useTypingPiano(48)
  const silence = useAppStore(s => s.silence)
  const pedal = useAppStore(s => s.sustainDown)
  const [playing, setPlaying] = useState(false)
  const [bpm, setBpm] = useState(90)
  const [hints, setHints] = useState(true)

  useEffect(() => () => audio.metronome.stop(), [audio])

  const sounding = [...held.keys()].sort((a, b) => a - b)
  const chord = sounding.length >= 3 ? identifyChord(sounding) : null
  const interval = sounding.length === 2 ? semitoneInterval(sounding[0]!, sounding[1]!) : null
  const notes = sounding.map(m => noteName(m)).join('  ·  ')
  const description = chord ? (chord.quality === 'major' && chord.inversion === 0 ? chordName(chord) + ' major' : chordName(chord)) : interval !== null ? intervalName(interval) :
    sounding.length === 1 ? notes : sounding.length ? sounding.length + ' notes' : 'Play a note'
  const range = settings.calibration

  return <div className="workspace studio">
    <div className="flex items-center justify-between gap-3">
      <h1 className="page-heading">Free play</h1>
      <Instruments />
      <button className="minor" onClick={silence}><VolumeX size={15} /> Silence notes</button>
    </div>
    <div className="mixer">
      <SoundSlider param="masterVolume" /><SoundSlider param="tone" /><SoundSlider param="room" />
    </div>
    <div className="readout" aria-live="polite">
      <div className="eyebrow">{pedal ? 'Sustain pedal on' : 'Live notes'}</div>
      <h2>{description}</h2>
      <p>{sounding.length > 1 ? notes : sounding.length ? 'Single note' : 'Click the keys, type a chord or play your MIDI keyboard.'}</p>
    </div>
    <div className="transport">
      <button className="minor" aria-pressed={playing} onClick={() => {
        if (playing) audio.metronome.stop()
        else {
          void audio.resume()
          audio.metronome.setTempo(bpm)
          audio.metronome.setTimeSignature(4)
          audio.metronome.start()
        }
        setPlaying(!playing)
      }}><Timer size={16} />{playing ? 'Stop metronome' : 'Metronome'}</button>
      <div className="w-40"><Slider aria-label="Tempo" size="sm" min={40} max={200} value={bpm}
        formatValue={v => v + ' BPM'} onValueChange={v => { setBpm(v); audio.metronome.setTempo(v) }} /></div>
      <span className="text-xs tabular-nums">{bpm} BPM</span>
      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-ink-300">Key release</span>
        <ReleaseControl />
      </div>
      <button className="minor" aria-pressed={hints} onClick={() => setHints(!hints)}><Keyboard size={16} /> Key hints</button>
    </div>
    <div className="keybed">
      <PianoKeyboard low={48} high={72} held={held} showCNames showNames={settings.practice.showNoteNames}
        shortcuts={hints ? shortcuts : undefined} height={198}
        deviceRange={range ? [range.deviceLow + settings.midi.transpose, range.deviceHigh + settings.midi.transpose] : null}
        onKeyDown={m => virtual(m, true)} onKeyUp={m => virtual(m, false)} />
    </div>
    <p className="mt-4 text-center text-xs text-ink-300">Z starts at C3 · Q is middle C · Try Q, E and T together for C major</p>
  </div>
}

import { useEffect, useState } from 'react'
import { Slider } from '../feed/slider/Slider'
import { SegmentedControl } from '../feed/segmented-control/SegmentedControl'
import { useAppStore } from '../store/appStore'
import type { AppSettings } from '@shared/types'

type Instrument = AppSettings['audio']['instrument']

export function Instruments(): React.JSX.Element {
  const selected = useAppStore(s => s.settings.audio.instrument)
  const update = useAppStore(s => s.updateSettings)
  return <SegmentedControl<Instrument> aria-label="Instrument" options={[
    { value: 'grand', label: 'Grand piano' },
    { value: 'electric', label: 'FM electric' },
    { value: 'bright', label: 'Bright keys' }
  ]} value={selected} onValueChange={instrument => void update({ audio: { instrument, engine: 'samples' } })} />
}

export function ReleaseControl(): React.JSX.Element {
  const release = useAppStore(s => s.settings.audio.keyRelease)
  const update = useAppStore(s => s.updateSettings)
  return <SegmentedControl<AppSettings['audio']['keyRelease']> aria-label="Key release" size="sm"
    options={[
      { value: 'short', label: 'Short' },
      { value: 'natural', label: 'Natural' },
      { value: 'ring', label: 'Ring out' }
    ]}
    value={release} onValueChange={keyRelease => void update({ audio: { keyRelease } })} />
}

const labels = { masterVolume: 'Volume', tone: 'Tone', room: 'Room', metronomeVolume: 'Metronome volume', sampleTailSeconds: 'Sample length' }

export function SoundSlider({ param }: { param: keyof typeof labels }): React.JSX.Element {
  const settings = useAppStore(s => s.settings.audio)
  const audio = useAppStore(s => s.audio)
  const update = useAppStore(s => s.updateSettings)
  const [value, setValue] = useState(settings[param])
  useEffect(() => setValue(settings[param]), [settings, param])
  const seconds = param === 'sampleTailSeconds'
  const format = (v: number): string => seconds ? v + 's' : Math.round(v * 100) + '%'
  return <div className="sound-slider">
    <span>{labels[param]}</span>
    <Slider aria-label={labels[param]} min={seconds ? 2 : 0} max={seconds ? 16 : 1}
      step={seconds ? 1 : 0.01} size="sm" value={value} formatValue={format}
      onValueChange={v => {
        setValue(v)
        if (param === 'masterVolume') audio.setMasterVolume(v)
        if (param === 'metronomeVolume') audio.setMetronomeVolume(v)
        if (param === 'tone') audio.setColor(v, settings.room)
        if (param === 'room') audio.setColor(settings.tone, v)
      }}
      onValueCommit={v => void update({ audio: { [param]: v } })} />
    <output>{format(value)}</output>
  </div>
}

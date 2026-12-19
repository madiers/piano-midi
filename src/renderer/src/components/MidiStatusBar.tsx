import { useState, type ReactNode } from 'react'
import { ChevronDown, Piano, Plug, Volume2 } from 'lucide-react'
import { useAppStore } from '../store/appStore'

export function MidiStatusBar({ children }: { children: ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const devices = useAppStore(s => s.devices)
  const active = useAppStore(s => s.activeDeviceId)
  const status = useAppStore(s => s.midiStatus)
  const settings = useAppStore(s => s.settings.midi)
  const select = useAppStore(s => s.selectDevice)
  const shift = useAppStore(s => s.setTranspose)
  const sound = useAppStore(s => s.audioStatus)
  const progress = useAppStore(s => s.audioProgress)
  const error = useAppStore(s => s.audioError)
  const selected = devices.find(d => d.id === active)
  const connected = devices.filter(d => d.state === 'connected')
  return <header className="drag-region relative z-10 shrink-0 border-b border-ink-700">
    <div className="topbar">
      <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <Piano size={23} /> Piano MIDI
      </div>
      {children}
      <div className="no-drag flex min-w-0 items-center justify-end gap-3">
        {sound === 'loading' && <span className="text-xs text-ink-300" role="status">Loading {progress ? Math.round(progress.loaded / progress.total * 100) + '%' : '…'}</span>}
        <button className="device" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Plug size={15} /><span className="truncate">{selected?.name ?? (status === 'ready' ? 'Connect MIDI' : 'MIDI setup')}</span><ChevronDown size={14} />
        </button>
      </div>
    </div>
    {error && <p className="pb-2 text-center text-xs" role="alert">{error}</p>}
    {open && <div className="no-drag mx-auto max-w-4xl space-y-3 px-6 pb-5 text-sm text-ink-200">
      {connected.length ? <div className="flex items-center gap-3">
        <select aria-label="MIDI input" value={settings.preferredDeviceId ?? ''} onChange={e => select(e.target.value || null)}>
          <option value="">Auto-detect</option>
          {connected.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        Octave
        <button className="minor" disabled={settings.transpose <= -48} aria-label="Octave down" onClick={() => shift(settings.transpose - 12)}>−</button>
        {settings.transpose / 12}
        <button className="minor" disabled={settings.transpose >= 48} aria-label="Octave up" onClick={() => shift(settings.transpose + 12)}>+</button>
      </div> : <>
        <p className="font-semibold">{status === 'ready' ? 'No MIDI device connected' : 'MIDI access is ' + status}</p>
        <p>Plug in a USB data cable or pair Bluetooth in Audio MIDI Setup on Mac. Close other apps using the port. Your keyboard will connect automatically.</p>
        <p className="flex items-center gap-2"><Volume2 size={16} /> You can also play with your computer keyboard in Free play.</p>
      </>}
    </div>}
  </header>
}

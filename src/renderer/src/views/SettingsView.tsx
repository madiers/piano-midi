import { useShallow } from 'zustand/react/shallow'
import { Instruments, ReleaseControl, SoundSlider } from '../components/SoundControls'
import { Switch } from '../feed/switch/Switch'
import { SegmentedControl } from '../feed/segmented-control/SegmentedControl'
import { useAppStore } from '../store/appStore'
import type { GradingProfileId } from '@shared/types'
import { noteName } from '../music/pitch'
import { UpdatePanel } from '../components/UpdatePanel'
import { CalibrationPanel } from '../components/CalibrationPanel'

export function SettingsView(): React.JSX.Element {
  const {
    settings,
    updateSettings,
    devices,
    activeDeviceId,
    selectDevice,
    audio,
    audioStatus,
    appInfo,
    resetProgress
  } = useAppStore(useShallow(s => ({
    settings: s.settings, updateSettings: s.updateSettings, devices: s.devices,
    activeDeviceId: s.activeDeviceId, selectDevice: s.selectDevice, audio: s.audio,
    audioStatus: s.audioStatus, appInfo: s.appInfo, resetProgress: s.resetProgress
  })))

  const samplerInfo = audio.getSamplerInfo()
  const calibration = settings.calibration

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-8 py-8 pb-16">
      <h1 className="page-heading">Settings</h1>

      <Section title="Sound">
        <Row label="Instrument"><Instruments /></Row>
        <SoundSlider param="masterVolume" />
        <SoundSlider param="tone" />
        <SoundSlider param="room" />
        <SoundSlider param="metronomeVolume" />
        <Row label="Key release" hint="Choose how long notes ring after you lift a key. Ring out lets the sample finish.">
          <ReleaseControl />
        </Row>
        <SoundSlider param="sampleTailSeconds" />
        <Row label="Engine">
          <div className="text-sm text-ink-300">
            {audioStatus === 'ready-samples' && samplerInfo
              ? `${samplerInfo.samples} samples loaded · ${samplerInfo.memoryMB} MB · ${audio.getLatencyMs()} ms latency`
              : audioStatus === 'ready-synth'
                ? 'Synthesised tone (no sample pack found)'
                : 'Loading…'}
          </div>
        </Row>
        <p className="text-xs text-ink-500">
          Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0) · FreePats FM Piano 1 &amp; 2 (CC0).
        </p>
      </Section>

      <Section title="MIDI keyboard">
        <Row label="Device">
          <select aria-label="MIDI device"
            className="rounded-md border border-ink-600 bg-ink-800 px-2 py-1.5 text-sm text-ink-200"
            value={settings.midi.preferredDeviceId ?? ''}
            onChange={(e) => selectDevice(e.target.value || null)}
          >
            <option value="">Auto-detect</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id} disabled={d.state !== 'connected'}>
                {d.name}
                {d.state !== 'connected' ? ' (disconnected)' : ''}
              </option>
            ))}
          </select>
        </Row>
        <Row
          label="Octave shift"
          hint="Moves your keyboard, not the music. Written notes always mean the same key."
        >
          <div className="flex items-center gap-2">
            <button
              className="rounded border border-ink-600 bg-ink-800 px-2 py-1 text-sm text-ink-200 hover:bg-ink-700"
              aria-label="Octave down" disabled={settings.midi.transpose === -48}
              onClick={() => void updateSettings({ midi: { transpose: settings.midi.transpose - 12 } })}
            >
              −
            </button>
            <span className="w-16 text-center font-mono text-sm text-ink-200">
              {settings.midi.transpose === 0
                ? 'none'
                : `${settings.midi.transpose > 0 ? '+' : ''}${settings.midi.transpose / 12} oct`}
            </span>
            <button
              className="rounded border border-ink-600 bg-ink-800 px-2 py-1 text-sm text-ink-200 hover:bg-ink-700"
              aria-label="Octave up" disabled={settings.midi.transpose === +48}
              onClick={() => void updateSettings({ midi: { transpose: settings.midi.transpose + 12 } })}
            >
              +
            </button>
          </div>
        </Row>
        {calibration && (
          <Row label="Detected range">
            <span className="font-mono text-sm text-ink-300">
              {noteName(calibration.deviceLow)} – {noteName(calibration.deviceHigh)} (
              {calibration.keyCount} keys)
            </span>
          </Row>
        )}
        {activeDeviceId === null && devices.length === 0 && (
          <p className="text-xs text-warn-500">
            No keyboard connected. Plug one in — it will be picked up automatically.
          </p>
        )}
      </Section>

      <CalibrationPanel />

      <Section title="Practice">
        <Row label="Difficulty" hint="Sets how tight the timing windows are.">
          <SegmentedControl<GradingProfileId> aria-label="Difficulty"
            value={settings.practice.gradingProfile}
            onValueChange={gradingProfile => void updateSettings({ practice: { gradingProfile } })}
            options={[{ value: 'beginner', label: 'Beginner' }, { value: 'standard', label: 'Standard' }, { value: 'strict', label: 'Strict' }]} />
        </Row>
        <Toggle
          label="Metronome during exercises"
          checked={settings.practice.metronomeEnabled}
          onChange={(v) => void updateSettings({ practice: { metronomeEnabled: v } })}
        />
        <Toggle
          label="Show note names on keys"
          checked={settings.practice.showNoteNames}
          onChange={(v) => void updateSettings({ practice: { showNoteNames: v } })}
        />
        <Toggle
          label="Show finger numbers"
          checked={settings.practice.showFingerNumbers}
          onChange={(v) => void updateSettings({ practice: { showFingerNumbers: v } })}
        />
        <Toggle
          label="Show falling notes"
          hint="Reading lessons always keep a staff-only pass, so this cannot replace reading."
          checked={settings.practice.showFallingNotes}
          onChange={(v) => void updateSettings({ practice: { showFallingNotes: v } })}
        />
        <Row label="Count-in">
          <select
            aria-label="Count-in"
            className="rounded-md border border-ink-600 bg-ink-800 px-2 py-1.5 text-sm text-ink-200"
            value={settings.practice.countInBars}
            onChange={(e) =>
              void updateSettings({ practice: { countInBars: Number(e.target.value) } })
            }
          >
            <option value={0}>None</option>
            <option value={1}>1 bar</option>
            <option value={2}>2 bars</option>
          </select>
        </Row>
      </Section>

      <UpdatePanel />

      <Section title="About">
        {appInfo && (
          <div className="space-y-1 font-mono text-xs text-ink-400">
            <div>Piano MIDI {appInfo.version}</div>
            <div>
              Electron {appInfo.electron} · Chromium {appInfo.chrome} · Node {appInfo.node}
            </div>
            <div>
              {appInfo.platform} {appInfo.arch}
              {appInfo.isPackaged ? '' : ' · development build'}
            </div>
          </div>
        )}
        <button
          onClick={() => {
            if (confirm('Reset all lesson progress? This cannot be undone.')) void resetProgress()
          }}
          className="mt-3 rounded border border-bad-500/40 bg-bad-500/10 px-3 py-1.5 text-xs text-bad-500 hover:bg-bad-500/20"
        >
          Reset all progress
        </button>
      </Section>
    </div>
  )
}

function Section({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="rounded-xl border border-ink-700 bg-ink-850 p-5">
      <h2 className="mb-4 text-sm font-semibold text-ink-100">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  )
}

function Row({
  label,
  hint,
  children
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-6">
      <div className="min-w-0">
        <div className="text-sm text-ink-200">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-ink-500">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Toggle({
  label,
  hint,
  checked,
  onChange
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (value: boolean) => void
}): React.JSX.Element {
  return <Switch label={label} description={hint} labelPosition="start"
    checked={checked} onCheckedChange={onChange} />
}

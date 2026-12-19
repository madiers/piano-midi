/**
 * Global app state.
 *
 * The MIDI engine and audio engine are long-lived singletons that live OUTSIDE
 * React — they must not be torn down and rebuilt by a re-render, and an
 * AudioContext is expensive to recreate. The store holds references to them and
 * mirrors only the parts React needs to draw.
 */

import { create } from 'zustand'
import type { AppSettings, UserProgress } from '@shared/types'
import { DEFAULT_SETTINGS, createEmptyProgress } from '@shared/types'
import type { AudioManifest, AppInfo, DeepPartial, UpdateState } from '@shared/ipc'
import { MidiEngine } from '../midi/MidiEngine'
import type { MidiDeviceInfo, MidiEvent, MidiStatus } from '../midi/types'
import { AudioEngine, type AudioEngineStatus } from '../audio/AudioEngine'

/** Extra listeners that want raw MIDI (lesson runners, calibration). */
type MidiTap = (event: MidiEvent) => void

interface AppState {
  // Engines (stable references, never replaced)
  midi: MidiEngine
  audio: AudioEngine

  // Mirrored MIDI state
  midiStatus: MidiStatus
  midiStatusDetail: string | undefined
  devices: MidiDeviceInfo[]
  activeDeviceId: string | null
  /** Notes currently held down, for the on-screen keyboard. */
  heldNotes: Map<number, number>
  lastNote: { midi: number; velocity: number } | null
  sustainDown: boolean

  // Audio
  audioStatus: AudioEngineStatus
  audioProgress: { loaded: number; total: number } | null
  audioError: string | null

  // Persisted
  settings: AppSettings
  progress: UserProgress
  appInfo: AppInfo | null
  updateState: UpdateState | null

  bootstrapped: boolean
  saveError: string | null
  virtualKey: (note: number, down: boolean, source?: string) => void
  releaseVirtual: () => void
  silence: () => void

  // Actions
  bootstrap: () => Promise<void>
  selectDevice: (deviceId: string | null) => void
  setTranspose: (semitones: number) => void
  updateSettings: (patch: DeepPartial<AppSettings>) => Promise<void>
  /**
   * Accepts an updater so writes always apply to the CURRENT progress rather
   * than to whatever a component captured when it rendered. Several call sites
   * write progress from effects and callbacks, and passing a plain object
   * there silently drops any write that landed in between.
   */
  saveProgress: (update: UserProgress | ((previous: UserProgress) => UserProgress)) => Promise<void>
  resetProgress: () => Promise<void>
  addMidiTap: (tap: MidiTap) => () => void
}

// DeepPartial comes from the shared IPC contract so both sides agree.

/** Taps live outside the store so adding one never triggers a re-render. */
const midiTaps = new Set<MidiTap>()

export const useAppStore = create<AppState>((set, get) => {
  const midi = new MidiEngine()
  const audio = new AudioEngine()
  let starting = false
  let manifest: AudioManifest | null = null
  const heldBy = new Map<string, number>()
  const virtual = new Map<string, number>()
  let loadId = 0

  const loadSound = async (settings: AppSettings['audio']): Promise<void> => {
    const id = ++loadId
    set({ audioStatus: 'loading', audioProgress: null, audioError: null })
    await audio.loadSamples(manifest, get().appInfo!.audioBaseUrl, settings, progress => {
      if (progress.loaded % 4 === 0) set({ audioProgress: progress })
    })
    if (loadId === id) set({
      audioStatus: audio.getStatus(), audioError: audio.getError(), audioProgress: null
    })
  }

  function dispatch(event: MidiEvent): void {
    if (event.type === 'noteon' || event.type === 'noteoff') {
      const id = JSON.stringify([event.deviceId, event.channel, event.rawNote])
      const held = new Map(get().heldNotes)
      if (event.type === 'noteon') {
        heldBy.set(id, event.note)
        audio.noteOn(event.note, event.velocity)
        held.set(event.note, event.velocity)
        set({ heldNotes: held, lastNote: { midi: event.note, velocity: event.velocity } })
      } else {
        if (!heldBy.delete(id)) return
        if (![...heldBy.values()].includes(event.note)) {
          audio.noteOff(event.note, get().settings.audio.keyRelease)
          held.delete(event.note)
          set({ heldNotes: held })
        }
      }
    } else if (event.type === 'sustain') {
      audio.setSustain(event.down)
      set({ sustainDown: event.down })
    } else if (event.type === 'cc' && [120, 123].includes(event.controller)) {
      get().silence()
    }
    for (const tap of midiTaps) tap(event)
  }

  return {
    midi,
    audio,

    midiStatus: 'idle',
    midiStatusDetail: undefined,
    devices: [],
    activeDeviceId: null,
    heldNotes: new Map(),
    lastNote: null,
    sustainDown: false,

    audioStatus: 'idle',
    audioProgress: null,
    audioError: null,

    settings: DEFAULT_SETTINGS,
    progress: createEmptyProgress(),
    appInfo: null,
    updateState: null,

    bootstrapped: false,
    saveError: null,

    virtualKey(note, down, source = 'pointer') {
      const deviceId = 'screen-' + source
      const key = source + ':' + note
      if (down === virtual.has(key)) return
      if (down) virtual.set(key, note)
      else virtual.delete(key)
      const common = { note, rawNote: note, channel: 0, time: performance.now(), deviceId }
      dispatch(down ? { ...common, type: 'noteon', velocity: 86 } : { ...common, type: 'noteoff' })
    },

    releaseVirtual() {
      for (const [key, note] of virtual) get().virtualKey(note, false, key.split(':')[0])
    },

    silence() {
      heldBy.clear()
      virtual.clear()
      audio.allNotesOff()
      set({ heldNotes: new Map(), sustainDown: false, lastNote: null })
    },

    async bootstrap() {
      if (starting || get().bootstrapped) return
      starting = true

      const [settings, progress, appInfo, pack] = await Promise.all([
        window.api.getSettings(),
        window.api.getProgress(),
        window.api.getAppInfo(),
        window.api.getAudioManifest()
      ])

      set({ settings, progress, appInfo })

      // ---- audio ----
      audio.setMasterVolume(settings.audio.masterVolume)
      audio.setMetronomeVolume(settings.audio.metronomeVolume)
      manifest = pack
      audio.setColor(settings.audio.tone, settings.audio.room)
      void loadSound(settings.audio)
      window.addEventListener('blur', () => get().releaseVirtual())

      // ---- midi ----
      midi.setTranspose(settings.midi.transpose)

      midi.onStatus((status, detail) => set({ midiStatus: status, midiStatusDetail: detail }))

      midi.onDevices((devices) => {
        const activeDeviceId = midi.getActiveDeviceId()
        if (activeDeviceId !== get().activeDeviceId) get().silence()
        set({ devices, activeDeviceId })
      })

      midi.onEvent(dispatch)

      if (settings.midi.preferredDeviceId) {
        midi.selectDevice(settings.midi.preferredDeviceId)
      }
      await midi.start()
      set({ devices: midi.listDevices(), activeDeviceId: midi.getActiveDeviceId() })

      // ---- updates ----
      window.api.onUpdateState((updateState) => set({ updateState }))

      set({ bootstrapped: true })
    },

    selectDevice(deviceId) {
      get().midi.selectDevice(deviceId)
      set({ activeDeviceId: get().midi.getActiveDeviceId(), devices: get().midi.listDevices() })
      void get().updateSettings({ midi: { preferredDeviceId: deviceId } })
    },

    setTranspose(semitones) {
      void get().updateSettings({ midi: { transpose: semitones } })
    },

    async updateSettings(patch) {
      if (patch.midi?.transpose !== undefined) {
        patch = { ...patch, midi: { ...patch.midi, transpose: Math.max(-48, Math.min(48, patch.midi.transpose)) } }
      }
      try {
        const settings = await window.api.setSettings(patch)
        const prev = get().settings
        set({ settings, saveError: null })
        if (prev.midi.transpose !== settings.midi.transpose) {
          get().silence()
          midi.setTranspose(settings.midi.transpose)
        }
        const next = settings.audio
        audio.setMasterVolume(next.masterVolume)
        audio.setMetronomeVolume(next.metronomeVolume)
        audio.setColor(next.tone, next.room)
        if (next.engine !== prev.audio.engine || next.instrument !== prev.audio.instrument ||
            next.sampleTailSeconds !== prev.audio.sampleTailSeconds) void loadSound(next)
      } catch {
        set({ saveError: 'Settings could not be saved. Check available disk space and try again.' })
      }
    },

    async saveProgress(update) {
      const previous = get().progress
      const next = typeof update === 'function' ? update(previous) : update
      if (next === previous) return
      // A second completion may arrive before the first IPC response.
      set({ progress: next })
      try {
        await window.api.setProgress(next)
        if (get().progress === next) set({ saveError: null })
      } catch {
        set({ saveError: 'Practice progress is only in memory. Check available disk space.' })
      }
    },

    async resetProgress() {
      try {
        const fresh = await window.api.resetProgress()
        set({ progress: fresh, saveError: null })
      } catch {
        set({ saveError: 'Could not reset your progress.' })
      }
    },

    addMidiTap(tap) {
      midiTaps.add(tap)
      return () => {
        midiTaps.delete(tap)
      }
    }
  }
})

/**
 * The renderer's single audio entry point.
 *
 * Owns the AudioContext, the master gain, the piano voice (sampled, with a
 * synth fallback) and the metronome, and provides the one conversion everything
 * else depends on: mapping `performance.now()` timestamps from MIDI events onto
 * the AudioContext clock, so grading and playback share one timeline.
 */

import type { AppSettings } from '@shared/types'
import type { AudioManifest } from '@shared/ipc'
import { PianoSampler, type SamplerLoadProgress } from './PianoSampler'
import { SynthPiano } from './SynthPiano'
import { defaultKeyRelease, type KeyRelease } from './release'
import { Metronome } from './Metronome'

export type AudioEngineStatus =
  | 'idle'
  | 'loading'
  | 'ready-samples'
  | 'ready-synth'
  | 'error'

export class AudioEngine {
  readonly context: AudioContext
  private readonly master: GainNode
  private readonly metronomeGain: GainNode

  private sampler: PianoSampler | null = null
  private readonly synth: SynthPiano
  readonly metronome: Metronome

  private status: AudioEngineStatus = 'idle'
  private errorMessage: string | null = null
  private loading: PianoSampler | null = null
  private sustain = false
  private readonly tone: BiquadFilterNode
  private readonly wet: GainNode

  /**
   * performance.now() minus AudioContext.currentTime*1000, refreshed
   * periodically. MIDI timestamps are on the performance clock; audio is on the
   * context clock, and the two drift.
   */
  private perfToContextOffsetMs = 0
  private offsetTimer: ReturnType<typeof setInterval> | null = null

  constructor() {
    // 'interactive' asks the platform for the smallest buffer it will give us.
    this.context = new AudioContext({ latencyHint: 'interactive' })

    this.master = this.context.createGain()
    this.master.gain.value = 0.8
    this.tone = this.context.createBiquadFilter()
    this.tone.type = 'highshelf'
    this.tone.frequency.value = 2200
    this.master.connect(this.tone)

    // Keep the direct path free of compressor lookahead. A soft knee above
    // -6 dB leaves quiet playing unchanged while protecting loud chords.
    const ceiling = this.context.createWaveShaper()
    ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * 4
      return Math.abs(x) < 0.5 ? x : Math.sign(x) * (0.5 + 0.49 * Math.tanh((Math.abs(x) - 0.5) / 0.49))
    })
    const bus = this.context.createGain()
    bus.gain.value = 0.25
    this.tone.connect(bus).connect(ceiling).connect(this.context.destination)

    // Stereo early reflections and diffuse decay, generated once, locally.
    const room = this.context.createConvolver()
    const rate = this.context.sampleRate
    const impulse = this.context.createBuffer(2, Math.floor(rate * 1.7), rate)
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch)
      let noise = 0
      for (let i = Math.floor(rate * 0.013); i < data.length; i++) {
        noise = 0.76 * noise + 0.24 * (Math.random() * 2 - 1)
        data[i] = noise * Math.exp(-4.5 * i / rate)
      }
    }
    room.buffer = impulse
    this.wet = this.context.createGain()
    this.wet.gain.value = 0
    this.tone.connect(room).connect(this.wet).connect(bus)

    this.metronomeGain = this.context.createGain()
    this.metronomeGain.gain.value = 0.5
    this.metronomeGain.connect(bus)

    this.synth = new SynthPiano(this.context, this.master)
    this.metronome = new Metronome(this.context, this.metronomeGain)

    this.refreshClockOffset()
    this.offsetTimer = setInterval(() => this.refreshClockOffset(), 5000)
  }

  getStatus(): AudioEngineStatus {
    return this.status
  }

  getError(): string | null {
    return this.errorMessage
  }

  /** Reported output latency in ms, for the diagnostics panel. */
  getLatencyMs(): number {
    const base = this.context.baseLatency ?? 0
    const output = this.context.outputLatency ?? 0
    return Math.round((base + output) * 1000)
  }

  getSamplerInfo(): { samples: number; memoryMB: number } | null {
    if (!this.sampler?.isReady) return null
    return {
      samples: this.sampler.sampleCount,
      memoryMB: Math.round((this.sampler.memoryBytes / 1048576) * 10) / 10
    }
  }

  /**
   * Browsers suspend a context created outside a user gesture. Call this from
   * any click, and again on the first MIDI note, so the first key press is
   * never silent.
   */
  async resume(): Promise<void> {
    if (this.context.state === 'suspended') {
      try {
        await this.context.resume()
      } catch (err) {
        console.warn('[audio] resume failed:', err)
      }
    }
  }

  async loadSamples(
    manifest: AudioManifest | null,
    baseUrl: string,
    settings: AppSettings['audio'],
    onProgress?: (progress: SamplerLoadProgress) => void
  ): Promise<void> {
    this.loading?.dispose()
    this.loading = null
    this.errorMessage = null
    if (settings.engine === 'synth' || !manifest) {
      this.sampler?.dispose()
      this.sampler = null
      this.status = 'ready-synth'
      if (!manifest && settings.engine !== 'synth') this.errorMessage = 'Recordings unavailable. Using the built-in synth.'
      return
    }

    this.status = 'loading'
    const sampler = new PianoSampler(this.context, this.master, settings.sampleTailSeconds)
    sampler.setSustain(this.sustain)
    this.loading = sampler
    const layers = settings.instrument === 'grand' ? manifest.layers : manifest.electric?.[settings.instrument]
    try {
      await sampler.load(layers ?? [], baseUrl, p => {
        if (this.loading === sampler) onProgress?.(p)
      })
      if (this.loading !== sampler) return
      this.sampler?.dispose()
      this.sampler = sampler
      sampler.setSustain(this.sustain)
      this.status = 'ready-samples'
    } catch (err) {
      if (this.loading !== sampler) return
      sampler.dispose()
      this.sampler?.dispose()
      this.sampler = null
      this.status = 'ready-synth'
      this.errorMessage = err instanceof Error ? err.message : 'Using the built-in synth.'
    } finally {
      if (this.loading === sampler) this.loading = null
    }
  }

  // --------------------------------------------------------------- playing

  noteOn(midi: number, velocity = 80): void {
    void this.resume()
    if (this.sampler?.isReady) this.sampler.noteOn(midi, velocity)
    else if (this.loading?.canPlay(midi)) this.loading.noteOn(midi, velocity)
    else this.synth.noteOn(midi, velocity)
  }

  noteOff(midi: number, mode: KeyRelease = defaultKeyRelease): void {
    this.loading?.noteOff(midi, mode)
    this.sampler?.noteOff(midi, mode)
    this.synth.noteOff(midi, mode)
  }

  setSustain(down: boolean): void {
    this.sustain = down
    this.loading?.setSustain(down)
    this.sampler?.setSustain(down)
    this.synth.setSustain(down)
  }

  allNotesOff(): void {
    this.sustain = false
    this.loading?.allNotesOff()
    this.sampler?.allNotesOff()
    this.synth.allNotesOff()
  }

  // ---------------------------------------------------------------- levels

  setMasterVolume(value: number): void {
    this.master.gain.setTargetAtTime(clamp01(value), this.context.currentTime, 0.01)
  }

  setMetronomeVolume(value: number): void {
    this.metronomeGain.gain.setTargetAtTime(clamp01(value), this.context.currentTime, 0.01)
  }

  setColor(tone: number, room: number): void {
    this.tone.gain.setTargetAtTime((clamp01(tone) - 0.5) * 16, this.context.currentTime, 0.02)
    this.wet.gain.setTargetAtTime(clamp01(room) * 0.75, this.context.currentTime, 0.02)
  }

  // ----------------------------------------------------------------- clock

  private refreshClockOffset(): void {
    // getOutputTimestamp gives a matched pair of the two clocks, which is more
    // accurate than reading them separately.
    const stamp = this.context.getOutputTimestamp?.()
    if (stamp && stamp.contextTime !== undefined && stamp.performanceTime !== undefined) {
      this.perfToContextOffsetMs = stamp.performanceTime - stamp.contextTime * 1000
    } else {
      this.perfToContextOffsetMs = performance.now() - this.context.currentTime * 1000
    }
  }

  /** Convert a MIDI event timestamp (performance clock) to AudioContext seconds. */
  performanceToContextTime(performanceMs: number): number {
    return (performanceMs - this.perfToContextOffsetMs) / 1000
  }

  /** Convert an AudioContext time to the performance clock, for grading. */
  contextToPerformanceMs(contextSeconds: number): number {
    return contextSeconds * 1000 + this.perfToContextOffsetMs
  }

  dispose(): void {
    if (this.offsetTimer !== null) clearInterval(this.offsetTimer)
    this.offsetTimer = null
    this.metronome.stop()
    this.allNotesOff()
    this.sampler?.dispose()
    this.loading?.dispose()
    this.loading = null
    void this.context.close()
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

import { damp, defaultKeyRelease, type KeyRelease } from './release'
import type { AudioLayer, AudioSampleEntry } from '@shared/ipc'

export interface SamplerLoadProgress {
  loaded: number
  total: number
}
type Recording = AudioSampleEntry & { url: string; velocity: number }
interface Sample extends Recording {
  buffer: AudioBuffer
  level: number
}
interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
  note: number
  released: boolean
}

// The grand's layer numbers are 1–16, FreePats labels its strikes in MIDI units.
export function strikeVelocity(layer: number): number {
  return layer <= 16 ? layer * 8 - 4 : layer
}

function closest<T extends { midi: number; velocity: number }>(
  samples: Iterable<T>, midi: number, velocity: number
): T | undefined {
  let best: T | undefined
  let distance = Infinity
  for (const sample of samples) {
    const d = Math.abs(sample.midi - midi) * 128 + Math.abs(sample.velocity - velocity)
    if (d < distance) {
      best = sample
      distance = d
    }
  }
  return best
}

// Match perceived strike levels between different sample packs. Limit the
// correction on quiet recordings so we don't amplify the noise floor.
function levelFor(buffer: AudioBuffer): number {
  const samples = buffer.getChannelData(0)
  const n = Math.min(samples.length, Math.floor(buffer.sampleRate * 0.6))
  let energy = 0
  for (let i = 0; i < n; i += 4) energy += samples[i]! ** 2
  return Math.min(3, 0.115 / Math.max(0.01, Math.sqrt(energy * 4 / n)))
}

export class PianoSampler {
  private recordings: Recording[] = []
  private samples = new Map<string, Sample>()
  private readonly pending = new Set<string>()
  private readonly extra = new Set<string>()
  private readonly abort = new AbortController()
  private readonly voices = new Set<Voice>()
  private readonly sustained = new Set<number>()
  private sustainDown = false

  constructor(
    private readonly context: AudioContext,
    private readonly output: AudioNode,
    private readonly tailSeconds: number
  ) {}

  get isReady(): boolean { return this.samples.size > 0 }
  get sampleCount(): number { return this.samples.size }
  get memoryBytes(): number {
    let bytes = 0
    for (const { buffer } of this.samples.values()) {
      bytes += buffer.length * buffer.numberOfChannels * 4
    }
    return bytes
  }

  canPlay(midi: number): boolean {
    const nearest = closest(this.samples.values(), midi, 80)
    return !!nearest && Math.abs(nearest.midi - midi) <= 3
  }

  async load(layers: AudioLayer[], baseUrl: string, onProgress?: (p: SamplerLoadProgress) => void): Promise<void> {
    this.recordings = layers.flatMap(layer => layer.samples.map(entry => ({
      ...entry,
      velocity: strikeVelocity(layer.velocity),
      url: baseUrl + layer.dir + '/' + encodeURIComponent(entry.file)
    })))
    // Keep a complete middle layer, plus every dynamic in the course's two
    // central octaves. Elsewhere the nearest resident strike plays immediately
    // while the requested dynamic is warmed for subsequent notes.
    const middle = closest(this.recordings, 60, 78)?.velocity
    const queue = this.recordings.filter(r =>
      r.velocity === middle || (r.midi >= 48 && r.midi <= 72) || layers.length <= 3
    )
    const priority = (r: Recording): number => Math.abs(r.midi - 60) + (r.velocity === middle ? 0 : 14)
    queue.sort((a, b) => priority(a) - priority(b))
    const total = queue.length
    let loaded = 0
    const worker = async (): Promise<void> => {
      while (!this.abort.signal.aborted) {
        const entry = queue.shift()
        if (!entry) break
        await this.decode(entry)
        onProgress?.({ loaded: ++loaded, total })
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    if (!this.isReady) throw new Error('No recordings could be decoded. Using the built-in synth.')
  }

  private async decode(entry: Recording, extra = false): Promise<void> {
    this.pending.add(entry.url)
    try {
      const response = await fetch(entry.url, { signal: this.abort.signal })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const decoded = await this.context.decodeAudioData(await response.arrayBuffer())
      if (this.abort.signal.aborted) return
      const buffer = this.trim(decoded)
      this.samples.set(entry.url, { ...entry, buffer, level: levelFor(buffer) })
      if (extra) {
        this.extra.add(entry.url)
        if (this.extra.size > 16) {
          const oldest = this.extra.values().next().value!
          this.extra.delete(oldest)
          this.samples.delete(oldest)
        }
      }
    } catch (error) {
      if (!this.abort.signal.aborted) console.warn('[audio] unavailable', entry.file, error)
    } finally {
      this.pending.delete(entry.url)
    }
  }

  private trim(buffer: AudioBuffer): AudioBuffer {
    const length = Math.floor(this.tailSeconds * buffer.sampleRate)
    if (buffer.length <= length) return buffer
    const fade = Math.min(Math.floor(buffer.sampleRate * 0.15), length)
    const trimmed = this.context.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate)
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = trimmed.getChannelData(channel)
      data.set(buffer.getChannelData(channel).subarray(0, length))
      for (let i = 0; i < fade; i++) {
        const index = length - fade + i
        data[index] = data[index]! * (1 - i / fade)
      }
    }
    return trimmed
  }

  noteOn(midi: number, velocity = 80): void {
    const target = closest(this.recordings, midi, velocity)
    if (!target) return
    const cached = this.samples.get(target.url)
    if (!cached && this.pending.size < 4 && !this.pending.has(target.url)) {
      void this.decode(target, true)
    }
    const sample = cached ?? closest(this.samples.values(), midi, velocity)
    if (!sample) return
    this.sustained.delete(midi)
    const now = this.context.currentTime
    if (this.voices.size >= 48) {
      const oldest = this.voices.values().next().value!
      this.release(oldest, 'silence')
      this.voices.delete(oldest)
    }
    const source = this.context.createBufferSource()
    source.buffer = sample.buffer
    source.playbackRate.value = 2 ** ((midi - sample.midi) / 12)
    const gain = this.context.createGain()
    gain.gain.value = sample.level * (Math.max(1, Math.min(127, velocity)) / 127) ** 1.35
    source.connect(gain).connect(this.output)
    const voice = { source, gain, note: midi, released: false }
    this.voices.add(voice)
    source.onended = () => {
      this.voices.delete(voice)
      source.disconnect()
      gain.disconnect()
    }
    source.start(now)
  }

  noteOff(midi: number, mode: KeyRelease = defaultKeyRelease): void {
    if (this.sustainDown) this.sustained.add(midi)
    else for (const voice of this.voices) {
      if (voice.note === midi && !voice.released) this.release(voice, mode)
    }
  }

  private release(voice: Voice, mode: KeyRelease | 'silence'): void {
    voice.released = true
    const end = damp(voice.gain.gain, this.context.currentTime, mode)
    if (end !== null) voice.source.stop(end)
  }

  setSustain(down: boolean): void {
    this.sustainDown = down
    if (!down) {
      for (const midi of this.sustained) this.noteOff(midi, 'short')
      this.sustained.clear()
    }
  }

  allNotesOff(): void {
    this.sustainDown = false
    this.sustained.clear()
    for (const voice of this.voices) this.release(voice, 'silence')
    this.voices.clear()
  }

  dispose(): void {
    this.abort.abort()
    this.allNotesOff()
    this.samples.clear()
    this.extra.clear()
  }
}

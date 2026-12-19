import { afterEach, describe, expect, it, vi } from 'vitest'
import { PianoSampler } from './PianoSampler'

afterEach(() => vi.unstubAllGlobals())

function fixture() {
  const sources: { buffer: { id: number }; stop: ReturnType<typeof vi.fn> }[] = []
  vi.stubGlobal('fetch', async (url: string) => ({ ok: true, arrayBuffer: () => Number(url.split('/')[0]) }))
  const context = {
    decodeAudioData: async (id: number) => ({
      id, length: 64, sampleRate: 44100, numberOfChannels: 1,
      getChannelData: () => new Float32Array(64).fill(0.1)
    }),
    currentTime: 0,
    createBufferSource() {
      const source = { buffer: { id: 0 }, playbackRate: { value: 1 }, start: vi.fn(),
        stop: vi.fn(), connect: () => ({ connect: vi.fn() }) }
      sources.push(source)
      return source
    },
    createGain: () => ({ gain: { cancelAndHoldAtTime: vi.fn(), setTargetAtTime: vi.fn() } })
  } as unknown as AudioContext
  const sampler = new PianoSampler(context, {} as AudioNode, 6)
  const layers = [2, 6, 10, 14, 16].map(velocity => ({
    velocity, dir: String(velocity), samples: [21, 60].map(midi => ({ midi, file: midi + '.mp3' }))
  }))
  return { sampler, sources, layers }
}

describe('sample playback', () => {
  it('uses all five dynamics without loading every bass tail', async () => {
    const { sampler, sources, layers } = fixture()
    await sampler.load(layers, '')
    expect(sampler.sampleCount).toBe(6)
    for (const velocity of [10, 40, 80, 105, 125]) sampler.noteOn(60, velocity)
    expect(sources.map(s => s.buffer.id)).toEqual([2, 6, 10, 14, 16])
    sampler.noteOn(21, 12)
    expect(sources.at(-1)?.buffer.id).toBe(10)
    await vi.waitFor(() => expect(sampler.sampleCount).toBe(7))
    sampler.noteOn(21, 12)
    expect(sources.at(-1)?.buffer.id).toBe(2)
  })
  it('lets a released key ring to the end by default, including after a restrike', async () => {
    const { sampler, sources, layers } = fixture()
    await sampler.load(layers, '')
    for (let strike = 0; strike < 2; strike++) {
      sampler.noteOn(60)
      sampler.noteOff(60)
    }
    for (const source of sources) expect(source.stop).not.toHaveBeenCalled()
    sampler.allNotesOff()
    for (const source of sources) expect(source.stop).toHaveBeenCalledOnce()
  })

  it('lets key-up decay, keeps the next strike independent and still silences ringing notes', async () => {
    const { sampler, sources, layers } = fixture()
    await sampler.load(layers, '')
    sampler.noteOn(60)
    sampler.noteOff(60, 'natural')
    expect(sources[0]!.stop.mock.calls[0]![0]).toBeCloseTo(3.68)
    sampler.noteOn(60)
    sampler.noteOff(60, 'ring')
    sampler.noteOn(60)
    sampler.noteOff(60, 'short')
    expect(sources[1]!.stop).not.toHaveBeenCalled()
    expect(sources[2]!.stop.mock.calls[0]![0]).toBeCloseTo(0.36)
    sampler.allNotesOff()
    for (const source of sources) expect(source.stop).toHaveBeenLastCalledWith(0.024)
  })

  it('lets the physical pedal defer damping until it lifts', async () => {
    const { sampler, sources, layers } = fixture()
    await sampler.load(layers, '')
    sampler.setSustain(true)
    sampler.noteOn(60)
    sampler.noteOff(60)
    expect(sources[0]!.stop).not.toHaveBeenCalled()
    sampler.setSustain(false)
    expect(sources[0]!.stop.mock.calls[0]![0]).toBeCloseTo(0.36)
  })

  it('keeps a restruck key sounding when the pedal lifts and caps polyphony', async () => {
    const { sampler, sources, layers } = fixture()
    await sampler.load(layers, '')
    sampler.setSustain(true)
    sampler.noteOn(60)
    sampler.noteOff(60)
    sampler.noteOn(60)
    sampler.setSustain(false)
    expect(sources[1]?.stop).not.toHaveBeenCalled()
    sampler.noteOff(60, 'natural')
    expect(sources[1]?.stop).toHaveBeenCalledOnce()
    for (let i = 0; i < 55; i++) sampler.noteOn(60)
    expect(sources[2]?.stop).toHaveBeenCalled()
    sampler.dispose()
    expect(sampler.sampleCount).toBe(0)
  })
})

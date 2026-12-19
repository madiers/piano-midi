import { Headphones, RotateCcw, Square } from 'lucide-react'
import type { Example } from '../lessons/curriculum/examples'
import type { useGuide } from '../lessons/useGuide'
import { noteName } from '../music/pitch'

type Guide = ReturnType<typeof useGuide>

export function ListenButton({ guide }: { guide: Guide }): React.JSX.Element {
  return <button className="minor" aria-pressed={guide.playing} onClick={guide.listen}>
    {guide.playing ? <Square size={14} /> : <Headphones size={16} />}
    {guide.playing ? 'Stop example' : 'Hear example'}
  </button>
}

export function PracticeGuide({ example, guide }: { example: Example; guide: Guide }): React.JSX.Element {
  const names = guide.targets.map(m => noteName(m, example.flats)).join(' + ')
  return <section className="panel mt-5" aria-label="Guided practice">
    <div className="flex items-center gap-3">
      <h2 className="mr-auto text-base font-semibold">Try it on the keys</h2>
      <ListenButton guide={guide} />
      <button className="minor" onClick={() => { guide.stop(); guide.reset() }}><RotateCcw size={14} /> Restart</button>
    </div>
    <p className="mt-3 text-sm leading-relaxed text-ink-200">{example.cue}</p>
    <div className="mt-4 flex items-center justify-between gap-4 border-t border-ink-700 pt-4 text-sm" role="status">
      <strong>{guide.playing ? 'Listening' : guide.done ? 'Pattern complete' : 'Play'} {names}</strong>
      {!guide.playing && <span className="text-ink-200">{guide.message}</span>}
      <span className="shrink-0 text-xs text-ink-300">{guide.index} / {guide.total} steps</span>
    </div>
  </section>
}

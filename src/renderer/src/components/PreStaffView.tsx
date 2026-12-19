import { LH_C_POSITION, RH_C_POSITION } from '../lessons/curriculum/helpers'
import type { Phrase } from '@shared/types'
import type { NoteOutcome } from '../lessons/grading'

export interface PreStaffViewProps {
  firstBar?: number
  phrase: Phrase
  outcomes?: Map<string, NoteOutcome>
  currentNoteId?: string | null
  className?: string
}

const OUTCOME_STYLE: Record<NoteOutcome, string> = {
  perfect: 'border-good-500 bg-good-500/20 text-good-500',
  good: 'border-good-500 bg-good-500/20 text-good-500',
  ok: 'border-warn-500 bg-warn-500/20 text-warn-500',
  'wrong-pitch': 'border-bad-500 bg-bad-500/20 text-bad-500',
  missed: 'border-ink-600 bg-ink-800 text-ink-500',
  extra: 'border-bad-500 bg-bad-500/20 text-bad-500'
}

/**
 * Pre-staff notation: finger numbers in sequence, no staff.
 *
 * Units 3 and 4 deliberately come before the staff is introduced — the student
 * builds five-finger control with zero notation load, which is how every
 * mainstream method sequences it. Rendering a staff there teaches the student
 * to ignore something they cannot yet read, and one of those lessons literally
 * promises "no staff yet".
 *
 * Duration is shown by the width of each card plus a note-value glyph, so
 * rhythm is still visible without requiring staff reading.
 */
export function PreStaffView({
  firstBar = 0,
  phrase,
  outcomes,
  currentNoteId,
  className = ''
}: PreStaffViewProps): React.JSX.Element {
  // The hand stays in C position even if this phrase omits part of the scale.
  const bars = Array.from({ length: phrase.bars }, (_, i) =>
    phrase.notes.filter(n => Math.floor(n.startBeats / phrase.timeSignature[0]) === i)
  )
  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-4">
      {bars.map((notes, bar) => {
        const hand = notes[0]?.hand ?? 'right'
        const position = hand === 'right' ? RH_C_POSITION : LH_C_POSITION
        return (
          <div key={bar}>
            <p className="mb-1.5 text-[11px] uppercase tracking-wide text-ink-400">
              Bar {firstBar + bar + 1} · {hand === 'right' ? 'Right hand' : 'Left hand'}
            </p>
            <div className="flex flex-wrap items-stretch gap-1.5">
              {notes.map(note => {
                const index = position.indexOf(note.midi[0]!)
                const finger = hand === 'right' ? index + 1 : 5 - index
                const outcome = outcomes?.get(note.id)
                const isCurrent = note.id === currentNoteId

                return (
                  <div key={note.id} className="flex items-stretch">
                    <div
                      className={[
                        'flex flex-col items-center justify-center rounded-lg border-2 py-3',
                        'transition-colors duration-100',
                        isCurrent
                          ? 'border-brand-400 bg-brand-500/25 text-brand-400'
                          : outcome
                            ? OUTCOME_STYLE[outcome]
                            : 'border-ink-600 bg-ink-800 text-ink-100'
                      ].join(' ')}
                      // Width tracks duration so a half note plainly lasts
                      // twice as long as a quarter.
                      style={{ width: 34 + note.durationBeats * 22 }}
                    >
                      <span className="text-2xl font-bold leading-none">
                        {finger}
                        {outcome && <sup>{['wrong-pitch', 'missed', 'extra'].includes(outcome) ? '×' : '✓'}</sup>}
                      </span>
                      <span className="mt-1.5 opacity-80">
                        <DurationGlyph beats={note.durationBeats} />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
      </div>

      <p className="mt-3 text-xs text-ink-500">
        Finger numbers, left to right. Wider means hold it longer. No staff yet — that arrives in
        Unit 5.
      </p>
    </div>
  )
}

/**
 * A note-value glyph, drawn rather than typed.
 *
 * The Unicode musical symbols for half and whole notes (U+1D15D/U+1D15E) live
 * in a plane most system fonts do not cover, so they render as tofu boxes. A
 * few SVG primitives always draw.
 */
function DurationGlyph({ beats }: { beats: number }): React.JSX.Element {
  const hollow = beats >= 2
  const stem = beats < 4
  const dotted = beats === 3 || beats === 1.5
  const flag = beats < 1

  return (
    <svg width="18" height="20" viewBox="0 0 18 20" aria-label={`${beats} beat note`} role="img">
      <ellipse
        cx="6"
        cy="14"
        rx="4.6"
        ry="3.4"
        transform="rotate(-20 6 14)"
        fill={hollow ? 'none' : 'currentColor'}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {stem && <line x1="10.4" y1="13" x2="10.4" y2="2" stroke="currentColor" strokeWidth="1.5" />}
      {flag && (
        <path
          d="M10.4 2 q4 2 3 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
      {dotted && <circle cx="14.5" cy="14" r="1.3" fill="currentColor" />}
    </svg>
  )
}

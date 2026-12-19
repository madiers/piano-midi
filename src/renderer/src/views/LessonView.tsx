import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Lesson, Phrase, TempoStep } from '@shared/types'
import { ANCHORS } from '@shared/types'
import { useTypingPiano } from '../components/useTypingPiano'
import { useAppStore } from '../store/appStore'
import { PianoKeyboard, type KeyMark } from '../components/PianoKeyboard'
import { StaffView } from '../components/StaffView'
import { PreStaffView } from '../components/PreStaffView'
import { FallingNotes } from '../components/FallingNotes'
import { ConceptBlocks } from '../components/ConceptBlocks'
import { ResultPanel } from '../components/ResultPanel'
import { AnchorCheck } from '../components/AnchorCheck'
import { DrillPanel } from './DrillPanel'
import { CalibrationLessonPanel } from './CalibrationLessonPanel'
import { isDrillExercise } from '../lessons/exerciseKinds'
import { useExerciseRunner } from '../lessons/useExerciseRunner'
import { generatePhrase, generateRhythm, randomSeed } from '../lessons/generator'
import { scalePhrase } from '../lessons/scalePhrase'
import { nextLesson } from '../lessons/curriculum'
import type { PerformanceResult } from '../lessons/PerformanceGrader'
import { EXAMPLES } from '../lessons/curriculum/examples'
import { reviewBar, roundProgress } from '../lessons/practiceGuide'
import { useGuide } from '../lessons/useGuide'
import { ListenButton, PracticeGuide } from '../components/PracticeGuide'
import { recordPractice } from '../lessons/practiceStats'

export interface LessonViewProps {
  lesson: Lesson
  onExit: () => void
  onAdvance: (lessonId: string) => void
}

/** Build the phrase an exercise needs, for a given attempt seed. */
function buildPhrase(lesson: Lesson, seed: number): Phrase | null {
  const exercise = lesson.exercise
  if (!exercise) return null

  switch (exercise.kind) {
    case 'sightRead':
      return generatePhrase(exercise.generator, seed)
    case 'rhythmTap':
      return generateRhythm(exercise.generator, seed)
    case 'playAlong':
      return exercise.phrase
    case 'scaleRun':
      return scalePhrase(exercise)
    default:
      return null
  }
}

export function LessonView({ lesson, onExit, onAdvance }: LessonViewProps): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const held = useAppStore((s) => s.heldNotes)
  const virtualKey = useAppStore(s => s.virtualKey)
  const record = useAppStore(s => s.progress.lessons[lesson.id])
  const completed = record?.completed
  const rounds = lesson.exercise?.rounds ?? 1
  const round = Math.min(rounds, (record?.passedRounds ?? 0) + 1)
  const assessment = lesson.kind === 'assess'
  const fromMemory = lesson.id === 'u15.3'
  const device = useAppStore(s => s.activeDeviceId)
  const devices = useAppStore(s => s.devices)
  const saveProgress = useAppStore((s) => s.saveProgress)
  const updateSettings = useAppStore((s) => s.updateSettings)

  // A fresh seed per attempt. Reusing it would turn sight-reading into
  // memorisation, which is the one thing the exercise must not become.
  const [seed, setSeed] = useState(() => randomSeed())
  const [started, setStarted] = useState(false)
  // Practice time counts from opening the lesson, not from launching the app:
  // rewarding time-with-the-app-open is how a streak stops meaning practice.
  const openedAt = useRef(performance.now())

  const phrase = useMemo(() => buildPhrase(lesson, seed), [lesson, seed])
  const tempo: TempoStep = settings.practice.tempoStep
  const resultTempo = useRef(tempo)

  // What the keyboard and falling-note lane DISPLAY. This is the whole anchor,
  // not the lesson's requiredRange: requiredRange says which notes the exercise
  // may ask for (and is what the curriculum test validates), but drawing only
  // those would show a three-key stub with no context for where the hand sits.
  const displayRange: [number, number] = lesson.anchor
    ? [ANCHORS[lesson.anchor].low, ANCHORS[lesson.anchor].high]
    : [48, 72]

  const shortcuts = useTypingPiano(displayRange[0])

  const recordResult = useCallback(
    (result: PerformanceResult) => {
      const tempoPercent = tempo === 'wait' ? 0 : tempo
      const passed =
        result.final >= lesson.mastery.minScore && tempoPercent >= lesson.mastery.minTempoPercent

      void saveProgress((previous) => {
        const existing = previous.lessons[lesson.id]
        return {
        ...previous,
        lessons: {
          ...previous.lessons,
          [lesson.id]: {
            lessonId: lesson.id,
            stars: Math.max(existing?.stars ?? 0, result.stars) as 0 | 1 | 2 | 3,
            bestScore: Math.max(existing?.bestScore ?? 0, result.final),
            bestPitchAccuracy: Math.max(existing?.bestPitchAccuracy ?? 0, result.pitchAccuracy),
            attempts: (existing?.attempts ?? 0) + 1,
            bestTempoPercent: Math.max(existing?.bestTempoPercent ?? 0, passed ? tempoPercent : 0),
            ...roundProgress(existing, rounds, passed),
            lastPlayedAt: new Date().toISOString()
          }
        },
        stats: recordPractice(
          previous.stats,
          performance.now() - openedAt.current,
          result.correct
        ).stats
        }
      })
    },
    [lesson, rounds, saveProgress, tempo]
  )

  const runner = useExerciseRunner({
    phrase: phrase ?? { timeSignature: [4, 4], keySignatureFifths: 0, tempoBpm: 72, bars: 1, notes: [], gradedHands: 'either' },
    profile: settings.practice.gradingProfile,
    tempo,
    countInBars: settings.practice.countInBars,
    metronome: settings.practice.metronomeEnabled,
    // "Tap any key" has to mean it.
    ignorePitch: lesson.exercise?.kind === 'rhythmTap',
    onComplete: recordResult
  })

  const guideExample = useMemo(() => {
    if (lesson.kind === 'concept') return EXAMPLES[lesson.id]
    if (runner.result && phrase) return reviewBar(phrase, runner.outcomes) ?? undefined
    return undefined
  }, [lesson, runner.result, runner.outcomes, phrase])
  const guide = useGuide(guideExample, phrase, runner.effectiveBpm)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (started || runner.result) scroller.current?.scrollTo({ top: 0 })
  }, [started, runner.result])

  /** Drills score as a simple proportion correct; there is no timing to grade. */
  const recordDrillResult = useCallback(
    (score: number) => {
      const passed = score >= lesson.mastery.minScore
      const stars: 0 | 1 | 2 | 3 = score >= 0.93 ? 3 : score >= 0.8 ? 2 : score >= 0.6 ? 1 : 0

      void saveProgress((previous) => {
        const existing = previous.lessons[lesson.id]
        return {
        ...previous,
        lessons: {
          ...previous.lessons,
          [lesson.id]: {
            lessonId: lesson.id,
            stars: Math.max(existing?.stars ?? 0, stars) as 0 | 1 | 2 | 3,
            bestScore: Math.max(existing?.bestScore ?? 0, score),
            bestPitchAccuracy: Math.max(existing?.bestPitchAccuracy ?? 0, score),
            attempts: (existing?.attempts ?? 0) + 1,
            // Drills have no tempo, so passing one satisfies its tempo gate.
            bestTempoPercent: 100,
            completed: existing?.completed || passed,
            lastPlayedAt: new Date().toISOString()
          }
        },
        stats: recordPractice(previous.stats, performance.now() - openedAt.current, 0).stats
        }
      })
    },
    [lesson, saveProgress]
  )

  /** Marks a lesson complete that has nothing to score — setup steps, sandboxes. */
  const markComplete = useCallback(() => {
    void saveProgress((previous) => {
      if (previous.lessons[lesson.id]?.completed) return previous
      return {
        ...previous,
        lessons: {
          ...previous.lessons,
          [lesson.id]: {
            lessonId: lesson.id,
            stars: 0,
            bestScore: 1,
            bestPitchAccuracy: 1,
            attempts: 1,
            bestTempoPercent: 100,
            completed: true,
            lastPlayedAt: new Date().toISOString()
          }
        }
      }
    })
  }, [lesson.id, saveProgress])

  // Starting over discards the unfinished attempt and keeps the same score.
  // A completed sight-reading retry below gets new music.
  const startAttempt = () => {
    if (started) runner.reset()
    openedAt.current = performance.now()
    resultTempo.current = tempo
    setStarted(true)
    runner.start()
    scroller.current?.scrollTo({ top: 0 })
  }

  const retry = useCallback(() => {
    guide.stop()
    openedAt.current = performance.now()
    setSeed(randomSeed())
    runner.reset()
    setStarted(false)
  }, [runner, guide.stop])

  const marks = useMemo(() => {
    const map = new Map<number, KeyMark>()
    if (guideExample || guide.playing) {
      for (const midi of guide.targets) map.set(midi, 'target')
    } else if (!assessment && runner.currentNoteId && !runner.result && lesson.exercise?.kind !== 'rhythmTap') {
      for (const midi of runner.pendingKeys) map.set(midi, 'target')
    }
    return map
  }, [runner.currentNoteId, runner.pendingKeys, runner.result, guideExample, guide.playing, guide.targets, lesson, assessment])

  const fingers = useMemo(() => {
    const map = new Map<number, number>()
    if (!phrase || assessment || !settings.practice.showFingerNumbers) return map
    for (const note of phrase.notes) {
      note.fingers?.forEach((finger, index) => {
        const midi = note.midi[index]
        if (midi !== undefined && finger) map.set(midi, finger)
      })
    }
    const beat = phrase.notes.find(note => note.id === runner.currentNoteId)?.startBeats
    for (const note of phrase.notes.filter(n => n.startBeats === (beat ?? 0))) {
      note.fingers?.forEach((finger, i) => {
        if (finger && note.midi[i] !== undefined) map.set(note.midi[i]!, finger)
      })
    }
    if (guideExample) map.clear()
    return map
  }, [phrase, settings.practice.showFingerNumbers, runner.currentNoteId, assessment, guideExample])

  // Units 3 and 4 precede the staff, so they show finger numbers instead.
  const preStaff = lesson.exercise?.kind === 'sightRead' && lesson.exercise.preStaff === true

  // Keep the active system visible above the keys without requiring scrolling.
  const currentBeat = phrase?.notes.find(n => n.id === runner.currentNoteId)?.startBeats ?? 0
  const pageSize = 4
  const firstBar = phrase ? Math.floor(currentBeat / (phrase.timeSignature[0] * pageSize)) * pageSize : 0
  const visiblePhrase = useMemo(() => {
    if (!phrase || !started || phrase.bars <= pageSize) return phrase
    const start = firstBar * phrase.timeSignature[0]
    const end = start + pageSize * phrase.timeSignature[0]
    return { ...phrase, bars: Math.min(pageSize, phrase.bars - firstBar),
      notes: phrase.notes.filter(n => n.startBeats >= start && n.startBeats < end)
        .map(n => ({ ...n, startBeats: n.startBeats - start })) }
  }, [firstBar, phrase, started, pageSize])

  const next = nextLesson(lesson.id)
  const showFalling =
    !assessment &&
    tempo !== 'wait' &&
    settings.practice.showFallingNotes &&
    !preStaff &&
    !(lesson.exercise?.kind === 'sightRead' && lesson.exercise.staffOnly)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-ink-900">
      <header className="drag-region flex items-center gap-3 border-b border-ink-700 bg-ink-850 px-6 py-3 pl-20">
        <button
          onClick={onExit}
          className="no-drag rounded-md border border-ink-600 bg-ink-800 px-3 py-1 text-xs text-ink-200 hover:bg-ink-700"
        >
          ← Lessons
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-ink-100">{lesson.title}</h1>
          <p className="text-[11px] uppercase tracking-wide text-ink-400">
            {lesson.kind} · {lesson.id}
          </p>
        </div>

        {lesson.unitId === 'u0' && <span className="ml-auto max-w-56 truncate text-xs text-ink-300">
          {devices.find(d => d.id === device)?.name ?? 'On-screen keyboard'}
        </span>}
        {/* Tempo only applies to timed performances. Drills, calibration steps
            and the sandbox have no beat, so the control would be meaningless. */}
        {lesson.exercise &&
          lesson.exercise.kind !== 'freePlay' &&
          lesson.exercise.kind !== 'calibration' &&
          !isDrillExercise(lesson.exercise) && (
          <div className="no-drag ml-auto flex items-center gap-2">
            <span className="text-xs text-ink-400">Tempo</span>
            {(['wait', 60, 80, 100] as TempoStep[]).map((step) => (
              <button
                key={String(step)}
                disabled={guide.playing || (started && !runner.result)}
                aria-pressed={tempo === step}
                onClick={() => void updateSettings({ practice: { tempoStep: step } })}
                className={`rounded px-2 py-1 text-xs ${
                  tempo === step
                    ? 'bg-brand-600 text-white'
                    : 'border border-ink-600 bg-ink-800 text-ink-300 hover:bg-ink-700'
                }`}
              >
                {step === 'wait' ? 'Wait' : `${step}%`}
              </button>
            ))}
          </div>
        )}
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-8 py-6">
          {!started && lesson.anchor && <AnchorCheck anchor={lesson.anchor} />}

          {!started && lesson.blocks.length > 0 && <ConceptBlocks blocks={lesson.blocks} />}

          {runner.result && (
            <ResultPanel
              result={runner.result}
              lesson={lesson}
              tempo={resultTempo.current}
              onRetry={retry}
              nextRound={!completed && rounds > 1 ? round : undefined}
              onNext={next && completed ? () => onAdvance(next.id) : undefined}
            />
          )}

          {guideExample && <PracticeGuide example={guideExample} guide={guide} />}

          {lesson.exercise?.kind === 'calibration' && !device && (
            <p className="mt-4 text-sm text-ink-200">Connect a MIDI device to calibrate it, or use the on-screen keyboard and set up MIDI later in Settings.</p>
          )}
          {lesson.exercise?.kind === 'calibration' && device && (
            <CalibrationLessonPanel exercise={lesson.exercise} onComplete={markComplete} />
          )}

          {lesson.exercise?.kind === 'freePlay' && (
            <section className="mt-6 rounded-xl border border-ink-700 bg-ink-850 p-6 text-center">
              <p className="text-sm text-ink-300">
                Play freely on the keyboard below. Continue when you are ready.
              </p>
            </section>
          )}

          {isDrillExercise(lesson.exercise) && (
            <DrillPanel
              lesson={lesson}
              exercise={lesson.exercise}
              onComplete={recordDrillResult}
            />
          )}

          {phrase && visiblePhrase && !runner.result && (
            <section className="mt-6 rounded-xl border border-ink-700 bg-ink-850 p-5">
              <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
                {!started ? <>
                  {!assessment && <ListenButton guide={guide} />}
                  {rounds > 1 && !completed && <strong>Round {round} of {rounds}</strong>}
                  <span className="mr-auto text-xs text-ink-300">
                    Goal {Math.round(lesson.mastery.minScore * 100)}%
                    {lesson.mastery.minTempoPercent > 0 && ' at ' + lesson.mastery.minTempoPercent + '% tempo or faster'}
                  </span>

                <button
                  onClick={startAttempt}
                  disabled={guide.playing}
                  className="rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-500"
                >
                  {tempo === 'wait'
                    ? 'Start — play each note when you are ready'
                    : `Start at ${runner.effectiveBpm.toFixed(0)} BPM`}
                </button>
                </> : <>
                  <strong role="status">{runner.phase === 'counting-in' ? 'Count in · ' + runner.countInBeat :
                    tempo === 'wait' ? 'At your pace' : Math.round(runner.effectiveBpm) + ' BPM'}</strong>
                  {phrase.bars > pageSize && <span className="text-xs text-ink-300">Bars {firstBar + 1}–{firstBar + visiblePhrase.bars} of {phrase.bars}</span>}
                  <span className="mr-auto text-ink-300">{runner.hint}</span>
                  <button className="minor" onClick={startAttempt}>Start over</button>
                  <button className="minor" onClick={() => { runner.reset(); setStarted(false) }}>Stop</button>
                </>}
              </div>
              {!started && tempo === 'wait' && lesson.mastery.minTempoPercent > 0 &&
                <p className="mb-3 text-xs text-ink-300">Wait mode is for practice. Choose {lesson.mastery.minTempoPercent}% or higher to complete the lesson.</p>}

              {fromMemory ? (
                <p className="py-6 text-center">Play C major from memory. Start on C3 and C4 together, then climb one octave in quarter notes.</p>
              ) : preStaff ? (
                <PreStaffView
                  firstBar={firstBar}
                  phrase={visiblePhrase}
                  outcomes={runner.outcomes}
                  currentNoteId={runner.currentNoteId}
                  className="rounded-lg border border-ink-700 bg-ink-900 p-4"
                />
              ) : (
                <StaffView
                  phrase={visiblePhrase}
                  outcomes={runner.outcomes}
                  currentNoteId={runner.currentNoteId}
                  showFingers={!assessment && settings.practice.showFingerNumbers}
                  width={760}
                  className="overflow-x-auto rounded-lg bg-ink-100 p-2"
                />
              )}

            </section>
          )}

          {/*
            Anything without a graded result needs its own way forward. Leaving
            a kind out of this condition strands the lesson with no Continue
            button and no completion — which is exactly what happened to the
            Unit 0 calibration steps.
          */}
          {(lesson.kind === 'concept' ||
            (isDrillExercise(lesson.exercise) && completed) ||
            lesson.exercise?.kind === 'calibration' ||
            lesson.exercise?.kind === 'freePlay') && (
            <div className="mt-8 flex justify-end">
              {next ? (
                <button
                  onClick={() => {
                    if (lesson.kind === 'concept' || lesson.exercise?.kind === 'freePlay' || lesson.exercise?.kind === 'calibration') markComplete()
                    onAdvance(next.id)
                  }}
                  className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-500"
                >
                  {lesson.exercise?.kind === 'calibration' && !completed
                    ? device ? 'Skip setup step' : 'Use on-screen keys instead'
                    : 'Continue →'}
                </button>
              ) : <button className="primary" onClick={() => { markComplete(); onExit() }}>Finish course</button>}
            </div>
          )}
        </div>
      </div>

      <footer className="border-t border-ink-700 bg-ink-850 px-6 pb-6 pt-4">
        {showFalling && phrase && started && !runner.result && (
          <FallingNotes
            phrase={phrase}
            low={displayRange[0]}
            high={displayRange[1]}
            getPositionBeats={runner.getPositionBeats}
            outcomes={runner.outcomes}
            height={180}
            className="mb-1 rounded-t-lg bg-ink-950"
          />
        )}
        <PianoKeyboard
          low={displayRange[0]}
          high={displayRange[1]}
          held={held}
          className="lesson-keys"
          shortcuts={!device && !assessment ? shortcuts : undefined}
          marks={marks}
          fingers={fingers}
          showNames={settings.practice.showNoteNames}
          height={140}
          onKeyDown={midi => virtualKey(midi, true)}
          onKeyUp={midi => virtualKey(midi, false)}
        />
      </footer>
    </div>
  )
}

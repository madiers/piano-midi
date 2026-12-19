import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Clock3, Flame, LockKeyhole, Music2, Piano, Play, Star } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { ALL_LESSONS, CURRICULUM, firstIncompleteLesson, isLessonUnlocked, summariseUnit } from '../lessons/curriculum'
import { formatPracticeTime, totalStars } from '../lessons/practiceStats'
import { ProgressRing } from '../feed/progress-ring/ProgressRing'
import cover from '../assets/grand.jpg'

const kinds = { concept: 'Learn', drill: 'Drill', play: 'Play', review: 'Review', assess: 'Test' }

export function HomeView({ onOpenLesson, onPlay }: {
  onOpenLesson: (id: string) => void
  onPlay: () => void
}): React.JSX.Element {
  const progress = useAppStore(s => s.progress)
  const resume = firstIncompleteLesson(progress)
  const current = CURRICULUM.find(u => u.lessons.includes(resume))!
  const [expanded, setExpanded] = useState<string | null>(current.id)
  const done = ALL_LESSONS.filter(l => progress.lessons[l.id]?.completed).length
  const complete = done === ALL_LESSONS.length
  const stats = progress.stats

  return <div className="workspace">
    <section className="cover">
      <img src={cover} alt="" />
      <div className="relative">
        <p className="eyebrow">{complete ? 'Course complete' : 'Unit ' + current.index + '  /  ' + current.title}</p>
        <h1>{resume.title}</h1>
        <button className="primary" onClick={() => onOpenLesson(resume.id)}>
          {complete ? 'Review course' : done ? 'Continue lesson' : 'Start lesson'} <ArrowRight size={16} />
        </button>
      </div>
    </section>
    <div className="course-layout">
      <div>
        <div className="section-title"><h2>Course outline</h2><span>{CURRICULUM.length} units</span></div>
        {CURRICULUM.map(unit => {
          const summary = summariseUnit(unit, progress)
          const open = expanded === unit.id
          return <section key={unit.id} className="unit">
            <button className="unit-title" aria-expanded={open} onClick={() => setExpanded(open ? null : unit.id)}>
              <span className="unit-number">{String(unit.index).padStart(2, '0')}</span>
              <span className="grow">{unit.title}</span>
              {!summary.unlocked && <LockKeyhole size={14} aria-label="Locked" />}
              <span className="text-xs font-normal tabular-nums text-ink-300">{summary.completed} / {summary.total}</span>
              <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
            </button>
            {open && <>
              <p className="unit-goal">{unit.goal}</p>
              <ul>{unit.lessons.map(lesson => {
                const record = progress.lessons[lesson.id]
                const unlocked = isLessonUnlocked(lesson.id, progress)
                const next = lesson === resume && !complete
                return <li key={lesson.id}>
                  <button className="lesson-link" data-next={next} disabled={!unlocked} onClick={() => onOpenLesson(lesson.id)}>
                    {record?.completed ? <Check size={16} aria-label="Complete" /> : unlocked ? <Play size={14} fill="currentColor" /> : <LockKeyhole size={14} />}
                    <span className="grow">{lesson.title}</span>
                    {record?.stars ? <span aria-label={record.stars + ' stars'}>{'★'.repeat(record.stars)}</span> : null}
                    <span className="text-xs text-ink-300">{lesson.exercise?.kind === 'calibration' ? 'Setup' : kinds[lesson.kind]}</span>
                  </button>
                </li>
              })}</ul>
              {!summary.unlocked && <p className="unit-goal">Finish the last lesson in Unit {unit.index - 1} to unlock this unit.</p>}
            </>}
          </section>
        })}
      </div>
      <aside>
        <div className="section-title"><h2>Your practice</h2></div>
        <section className="panel">
          <div className="flex items-center gap-4 border-b border-ink-700 pb-5">
            <ProgressRing value={done / ALL_LESSONS.length * 100} size={64} thickness={5} label="Course progress" color="white" track="#383838" />
            <div><strong className="text-lg font-medium">{done} of {ALL_LESSONS.length}</strong><p className="text-xs text-ink-300">Lessons complete</p></div>
          </div>
          <dl className="practice-stats">
            <dt><Flame />Day streak</dt><dd>{stats.streakDays}</dd>
            <dt><Clock3 />Practice time</dt><dd>{formatPracticeTime(stats.totalPracticeMs)}</dd>
            <dt><Music2 />Notes played</dt><dd>{stats.notesPlayed.toLocaleString()}</dd>
            <dt><Star />Stars earned</dt><dd>{totalStars(progress)}</dd>
          </dl>
        </section>
        <button className="play-link" onClick={onPlay}><Piano size={20} /> Open Free play <ArrowRight className="ml-auto" size={17} /></button>
      </aside>
    </div>
  </div>
}

import { lazy, Suspense, useEffect, useState } from 'react'
import { BookOpen, Piano, Settings2 } from 'lucide-react'
import { useAppStore } from './store/appStore'
import { MidiStatusBar } from './components/MidiStatusBar'
import { SegmentedControl } from './feed/segmented-control/SegmentedControl'
import { HomeView } from './views/HomeView'
import { FreePlayView } from './views/FreePlayView'
import { SettingsView } from './views/SettingsView'
import { getLesson } from './lessons/curriculum'

const LessonView = lazy(() => import('./views/LessonView').then(m => ({ default: m.LessonView })))
type Page = 'home' | 'freeplay' | 'settings'
const tabs = [
  { value: 'home', label: 'Lessons', icon: <BookOpen /> },
  { value: 'freeplay', label: 'Free play', icon: <Piano /> },
  { value: 'settings', label: 'Settings', icon: <Settings2 /> }
] as const

export default function App(): React.JSX.Element {
  const bootstrap = useAppStore(s => s.bootstrap)
  const ready = useAppStore(s => s.bootstrapped)
  const error = useAppStore(s => s.saveError)
  const [failed, setFailed] = useState(false)
  const [page, setPage] = useState<Page>('home')
  const [lessonId, openLesson] = useState('')
  const lesson = getLesson(lessonId)

  useEffect(() => { void bootstrap().catch(() => setFailed(true)) }, [bootstrap])

  if (failed) return <div className="grid h-full place-content-center gap-4" role="alert">
    Could not open your practice data.
    <button className="primary" onClick={() => location.reload()}>Try again</button>
  </div>
  if (!ready) return <div className="grid h-full place-items-center" role="status">Starting piano…</div>

  return <div className="flex h-full flex-col">
    {error && <p role="alert" className="bg-white p-2 text-center text-sm text-black">{error}</p>}
    {lesson ? <Suspense fallback={<p role="status" className="m-auto">Opening lesson…</p>}>
      <LessonView key={lesson.id} lesson={lesson} onExit={() => openLesson('')} onAdvance={openLesson} />
    </Suspense> : <>
      <MidiStatusBar>
        <nav className="no-drag" aria-label="Workspace">
          <SegmentedControl<Page> aria-label="Workspace" options={[...tabs]} value={page} onValueChange={setPage} />
        </nav>
      </MidiStatusBar>
      <main key={page} className="min-h-0 flex-1 overflow-y-auto">
        {page === 'home' && <HomeView onOpenLesson={openLesson} onPlay={() => setPage('freeplay')} />}
        {page === 'freeplay' && <FreePlayView />}
        {page === 'settings' && <SettingsView />}
      </main>
    </>}
  </div>
}

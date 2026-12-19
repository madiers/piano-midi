import { lazy, Suspense } from 'react'
import type { StaffViewProps } from './EngravedStaff'

export type { StaffViewProps }
const EngravedStaff = lazy(() => import('./EngravedStaff'))

export function StaffView(props: StaffViewProps): React.JSX.Element {
  return <Suspense fallback={<p role="status" className="p-6 text-center">Preparing sheet music…</p>}>
    <EngravedStaff {...props} />
  </Suspense>
}

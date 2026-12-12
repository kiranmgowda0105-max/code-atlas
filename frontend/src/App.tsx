import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Landing from './pages/Landing'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FullScreenLoader } from './components/FullScreenLoader'
import NotFound from './pages/NotFound'

const loadWorkspace = () => import('./pages/Workspace')
const Workspace = lazy(loadWorkspace)
// warm the workspace chunk while the visitor reads the landing page
if (typeof window !== 'undefined') setTimeout(() => void loadWorkspace().catch(() => undefined), 2500)

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route
        path="/atlas/:id"
        element={
          <ErrorBoundary full>
            <Suspense fallback={<FullScreenLoader label="Loading workspace" />}>
              <Workspace />
            </Suspense>
          </ErrorBoundary>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

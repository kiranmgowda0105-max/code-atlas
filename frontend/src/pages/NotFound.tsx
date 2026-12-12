import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 text-center">
      <Logo size={40} />
      <h1 className="text-2xl font-semibold text-white">This part of the map is uncharted</h1>
      <p className="text-sm text-slate-400">The page you are looking for does not exist.</p>
      <Link to="/" className="btn-primary mt-2">Back to CodeAtlas</Link>
    </div>
  )
}

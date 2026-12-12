import { Navigate, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'

export default function ProtectedRoute({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, loading, isAdmin } = useAuth()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (loading) return <main className="auth-shell"><div className="auth-card"><div className="eyebrow">ONLINESTORY</div><h1>Opening your <em>library.</em></h1><p>Checking your secure session…</p></div></main>
  if (!user) return <Navigate to="/login" replace search={{ from: pathname }} />
  if (admin && !isAdmin) return <Navigate to="/profile" replace />
  return <>{children}</>
}

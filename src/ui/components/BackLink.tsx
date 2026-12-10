import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useGoBack } from '../useGoBack'

/** A link that goes back where the user came from, or to `to` when the screen was opened directly. */
export function BackLink({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  const goBack = useGoBack(to)
  return (
    <Link
      className="ico"
      to={to}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault()
        goBack()
      }}
    >
      {children}
    </Link>
  )
}

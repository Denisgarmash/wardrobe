import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { uk } from '../../i18n/uk'
import { useScrollTop } from '../wardrobeState'

/** A screen with a back arrow and a title, for the pages under settings. */
export function SubScreen({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  useScrollTop()
  return (
    <main className="screen">
      <header className="bar">
        <Link className="ico" to={back} aria-label={uk.back}>
          ←
        </Link>
        <h1>{title}</h1>
        <span style={{ width: 38 }} />
      </header>
      {children}
    </main>
  )
}

import type { ReactNode } from 'react'
import { uk } from '../../i18n/uk'
import { BackLink } from './BackLink'
import { useScrollTop } from '../wardrobeState'

/** A screen with a back arrow and a title, for the pages under settings. */
export function SubScreen({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  useScrollTop()
  return (
    <main className="screen">
      <header className="bar">
        <BackLink to={back} label={uk.back}>
          ←
        </BackLink>
        <h1>{title}</h1>
        <span style={{ width: 38 }} />
      </header>
      {children}
    </main>
  )
}

import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { useSettings } from './hooks'
import { Onboarding } from './screens/Onboarding'
import { Wardrobe } from './screens/Wardrobe'
import { applyTheme } from './theme'

function Placeholder({ name }: { name: string }) {
  return <p>{name}</p>
}

export function AppRoutes() {
  const settings = useSettings()

  const theme = settings?.theme
  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])

  if (!settings) return null
  if (!settings.kind) return <Onboarding />

  return (
    <Routes>
      <Route path="/" element={<Wardrobe />} />
      <Route path="/add" element={<Placeholder name="add" />} />
      <Route path="/item/:id" element={<Placeholder name="item" />} />
      <Route path="/discarded" element={<Placeholder name="discarded" />} />
      <Route path="/settings" element={<Placeholder name="settings" />} />
      <Route path="/settings/places" element={<Placeholder name="places" />} />
      <Route path="/settings/types" element={<Placeholder name="types" />} />
    </Routes>
  )
}

export function App() {
  return (
    <HashRouter>
      <div className="app">
        <AppRoutes />
      </div>
    </HashRouter>
  )
}

import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { useSettings } from './hooks'
import { ToastProvider } from './components/Toast'
import { Add } from './screens/Add'
import { Discarded } from './screens/Discarded'
import { Item } from './screens/Item'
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
    <ToastProvider>
    <Routes>
      <Route path="/" element={<Wardrobe />} />
      <Route path="/add" element={<Add />} />
      <Route path="/item/:id" element={<Item />} />
      <Route path="/discarded" element={<Discarded />} />
      <Route path="/settings" element={<Placeholder name="settings" />} />
      <Route path="/settings/places" element={<Placeholder name="places" />} />
      <Route path="/settings/types" element={<Placeholder name="types" />} />
    </Routes>
    </ToastProvider>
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

import { Loading } from './components/Loading'
import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { useSettings } from './hooks'
import { useCutoutQueue } from './useCutoutQueue'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ModelConsent } from './components/ModelConsent'
import { ToastProvider } from './components/Toast'
import { Add } from './screens/Add'
import { CustomTypes } from './screens/CustomTypes'
import { Discarded } from './screens/Discarded'
import { Item } from './screens/Item'
import { Onboarding } from './screens/Onboarding'
import { Places } from './screens/Places'
import { Settings } from './screens/Settings'
import { Wardrobe } from './screens/Wardrobe'
import { applyTheme } from './theme'
import { WardrobeStateProvider } from './WardrobeStateProvider'

export function AppRoutes() {
  const settings = useSettings()
  useCutoutQueue()

  const theme = settings?.theme
  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])

  if (!settings) return <Loading />
  if (!settings.kind) return <Onboarding />

  return (
    <ToastProvider>
    <WardrobeStateProvider>
    <Routes>
      <Route path="/" element={<Wardrobe />} />
      <Route path="/add" element={<Add />} />
      <Route path="/item/:id" element={<Item />} />
      <Route path="/discarded" element={<Discarded />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/settings/places" element={<Places />} />
      <Route path="/settings/types" element={<CustomTypes />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </WardrobeStateProvider>
    <ModelConsent />
    </ToastProvider>
  )
}

export function App() {
  return (
    <HashRouter>
      <div className="app">
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </div>
    </HashRouter>
  )
}

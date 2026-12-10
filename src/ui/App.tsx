import { HashRouter, Route, Routes } from 'react-router'
import { uk } from '../i18n/uk'

function Placeholder({ name }: { name: string }) {
  return <p>{name}</p>
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Placeholder name={uk.appName} />} />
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

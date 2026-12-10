import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ensurePersistent } from './db/persist'
import { App } from './ui/App'
import { applyTheme } from './ui/theme'
import './ui/theme.css'
import './ui/app.css'

applyTheme('auto')
void ensurePersistent()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

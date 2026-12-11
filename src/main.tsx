import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { clearImportLeftovers } from './backup/import'
import { removeOldModelLeftovers } from './cutout/oldCaches'
import { ensurePersistent } from './db/persist'
import { App } from './ui/App'
import { applyTheme, storedTheme } from './ui/theme'
import './ui/theme.css'
import './ui/app.css'

applyTheme(storedTheme())
void ensurePersistent()
void clearImportLeftovers()
void removeOldModelLeftovers()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

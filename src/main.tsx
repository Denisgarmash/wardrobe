import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { applyTheme } from './ui/theme'
import './ui/theme.css'
import './ui/app.css'

applyTheme('auto')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

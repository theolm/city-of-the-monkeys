import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './assets/main.css'
import {
  applyThemeToDocument,
  loadStoredColorScheme,
  loadStoredThemeMode
} from './lib/themes'
import { App } from './App'

// Apply persisted appearance and color scheme synchronously before first paint
applyThemeToDocument(loadStoredThemeMode(), loadStoredColorScheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './assets/main.css'
import {
  applyChatFontSizeToDocument,
  applyThemeToDocument,
  loadStoredChatFontSize,
  loadStoredColorScheme,
  loadStoredThemeMode
} from './lib/themes'
import { App } from './App'

// Apply persisted appearance, color scheme, and chat typography synchronously before first paint
applyThemeToDocument(loadStoredThemeMode(), loadStoredColorScheme())
applyChatFontSizeToDocument(loadStoredChatFontSize())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

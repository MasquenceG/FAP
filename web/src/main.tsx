import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { captureInstallPrompt } from './device'
import { openSharedPoll } from './share'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/dm-sans'
import './styles.css'

captureInstallPrompt()
openSharedPoll()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initInstallPrompt } from './utils/installPrompt'
import { initNewVersionReload, initVersionWatch } from './utils/newVersion'

initInstallPrompt()
initNewVersionReload()
initVersionWatch()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initInstallPrompt } from './utils/installPrompt'
import { initNewVersionReload } from './utils/newVersion'

initInstallPrompt()
initNewVersionReload()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

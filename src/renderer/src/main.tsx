import './styles/app.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { createWebApi } from './web-api'

// In the portable web build there is no Electron preload, so install the
// fetch-based API that talks to the local server. Electron already provides
// window.api via the preload bridge, so this is a no-op there.
if (!window.api) {
  window.api = createWebApi()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

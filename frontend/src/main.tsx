import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// The demo build (`vite build --mode demo`, see .env.demo) renders the static
// public demo instead of the backend-connected app. The two entries are
// dynamically imported so each build only ships the code it actually uses.
const isDemoBuild = import.meta.env.VITE_DEMO === 'true'
const root = createRoot(document.getElementById('root')!)

async function mount() {
  if (isDemoBuild) {
    const { DemoApp } = await import('./demo/demo-app')
    root.render(
      <StrictMode>
        <DemoApp />
      </StrictMode>,
    )
  } else {
    const { default: App } = await import('./App')
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  }
}

void mount()

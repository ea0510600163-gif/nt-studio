import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import HudOverlay from './components/computer/HudOverlay'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HudOverlay />
  </StrictMode>
)

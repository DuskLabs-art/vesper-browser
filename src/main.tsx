import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ConfirmationPreview } from './components/overlays/ConfirmationPreview'

const preview = new URLSearchParams(window.location.search).get('preview')
createRoot(document.getElementById('root')!).render(
  preview === 'confirmation' ? <ConfirmationPreview /> : <App />
)

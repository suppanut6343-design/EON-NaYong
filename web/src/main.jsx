import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import App from './App.jsx'
import { supabase } from './lib/supabase'

// Links in Supabase emails (confirm sign-up, reset password) return with tokens in the URL hash,
// which the hash router would otherwise treat as a page. Let Supabase read them first.
async function start() {
  if (/^#(access_token|error)=/.test(window.location.hash)) {
    const recovery = window.location.hash.includes('type=recovery')
    await supabase.auth.getSession()
    window.location.hash = recovery ? '#/reset' : '#/login'
  }
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
start()

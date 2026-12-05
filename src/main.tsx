import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { configMissing } from './supabase'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Invitation from './pages/Invitation'
import Home from './pages/Home'
import Branches from './pages/Branches'
import BranchQr from './pages/BranchQr'
import Attend from './pages/Attend'
import Employees from './pages/Employees'
import Review from './pages/Review'
import Reports from './pages/Reports'
import MyAttendance from './pages/MyAttendance'
import './styles.css'

function App() {
  const { recovery } = useAuth()
  if (configMissing) {
    return (
      <main className="card">
        <h1>Falta configurar Supabase</h1>
        <p>Copia <code>.env.example</code> como <code>.env.local</code>, pon tu URL y tu clave pública, y reinicia <code>npm run dev</code>.</p>
      </main>
    )
  }
  if (recovery) return <ResetPassword />
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/invitacion/:token" element={<Invitation />} />
      <Route path="/sucursales" element={<Branches />} />
      <Route path="/sucursales/:id/qr" element={<BranchQr />} />
      <Route path="/empleados" element={<Employees />} />
      <Route path="/asistencias" element={<Review />} />
      <Route path="/mis-registros" element={<MyAttendance />} />
      <Route path="/reportes" element={<Reports />} />
      <Route path="/a/:token" element={<Attend />} />
      <Route path="/" element={<Home />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

// Si se publicó una versión nueva mientras la página estaba abierta, los archivos viejos ya no existen: se recarga una vez.
window.addEventListener('vite:preloadError', () => {
  try {
    if (sessionStorage.getItem('jovi_reloaded')) return
    sessionStorage.setItem('jovi_reloaded', '1')
  } catch { /* sin almacenamiento: no se recarga solo */ return }
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)

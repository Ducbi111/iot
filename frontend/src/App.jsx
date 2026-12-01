/* Root component: đăng nhập và điều hướng giữa các trang chính. */
import { useEffect, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import Dashboard from './pages/Dashboard.jsx'
import DataSensor from './pages/DataSensor.jsx'
import ActionHistory from './pages/ActionHistory.jsx'
import Profile from './pages/Profile.jsx'
import Login from './pages/Login.jsx'
import { clearStoredAuth, getJson, getStoredAuth } from './api.js'

export default function App() {
  const [page, setPage] = useState('dashboard')
  const [auth, setAuth] = useState(() => getStoredAuth())

  useEffect(() => {
    const handleUnauthorized = () => setAuth(null)
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    if (auth) getJson('/api/auth/me').then((user) => setAuth((current) => current ? { ...current, user } : null)).catch(() => setAuth(null))
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [])

  const logout = () => { clearStoredAuth(); setAuth(null); setPage('dashboard') }
  if (!auth) return <Login onLogin={setAuth} />

  return (
    <div className="app-container">
      <Sidebar page={page} setPage={setPage} user={auth.user} onLogout={logout} />
      <main className="content-area">
        {page === 'dashboard' && <Dashboard />}
        {page === 'sensor-data' && <DataSensor />}
        {page === 'action-history' && <ActionHistory />}
        {page === 'profile' && <Profile />}
      </main>
    </div>
  )
}

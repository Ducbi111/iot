/* Trang Login: gửi username/password tới Backend, lưu JWT nếu đăng nhập thành công. */

import { useState } from 'react'
import { postJson, storeAuth } from '../api.js'

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('student')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Submit form gọi API login, lưu JWT rồi báo App chuyển sang Dashboard.
  const handleSubmit = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const auth = await postJson('/api/auth/login', { username, password })
      storeAuth(auth)
      onLogin(auth)
    } catch (err) {
      setError(err.message || 'Không thể đăng nhập.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-brand">IoT Monitor</div>
        <h1>Đăng nhập</h1>
        <p className="login-subtitle">Đăng nhập để quản lý hệ thống IoT</p>
        <label htmlFor="login-username">Username</label>
        <input id="login-username" className="form-control" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
        <label htmlFor="login-password">Password</label>
        <input id="login-password" type="password" className="form-control" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="btn btn-primary login-button" type="submit" disabled={loading}>
          {loading ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
    </main>
  )
}

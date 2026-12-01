/* Trang Profile tải thông tin người dùng hiện tại bằng JWT từ /api/profile. */

import { useEffect, useState } from 'react'
import { getJson } from '../api.js'

export default function Profile() {
  const [profile, setProfile] = useState({})
  const [error, setError] = useState('')

  // Tải profile của user hiện tại; Backend xác định user bằng JWT.
  useEffect(() => {
    getJson('/api/profile')
      .then(setProfile)
      .catch((err) => setError(err.message || 'Khong tai duoc Profile.'))
  }, [])

  const emptyValue = 'Chưa cập nhật'
  const link = (url, label) => url
    ? <a href={url} target="_blank" rel="noreferrer">{label}</a>
    : <span className="profile-empty">{emptyValue}</span>

  return (
    <section className="page-section active">
      <header className="page-header profile-page-header">
        <h1>{'Th\u00f4ng Tin Sinh Vi\u00ean (Profile)'}</h1>
      </header>
      {error && <div className="card" role="alert" style={{ color: '#b42318' }}>{error}</div>}
      <div className="card profile-card">
        <div className="profile-summary">
          <div className="profile-avatar">
            <img src="/assets/profile-photo.jpg" alt="Ảnh đại diện sinh viên Vũ Thanh Toàn" className="avatar-img" />
          </div>
          <h2>{profile.fullName || emptyValue}</h2>
          <p>{profile.studentCode || emptyValue}</p>
          <span className="profile-badge">Sinh viên</span>
        </div>

        <div className="profile-details">
          <h3>Thông tin cá nhân</h3>
          <dl className="profile-info-list">
            <div className="profile-item"><dt>Họ và tên</dt><dd>{profile.fullName || emptyValue}</dd></div>
            <div className="profile-item"><dt>Mã sinh viên</dt><dd>{profile.studentCode || emptyValue}</dd></div>
            <div className="profile-item"><dt>Lớp</dt><dd>{profile.className || emptyValue}</dd></div>
            <div className="profile-item"><dt>Email</dt><dd>{profile.mail || emptyValue}</dd></div>
            <div className="profile-item"><dt>GitHub</dt><dd>{link(profile.githubUrl, 'Mở trang GitHub')}</dd></div>
            <div className="profile-item"><dt>Figma</dt><dd>{link(profile.figmaUrl, 'Mở trang Figma')}</dd></div>
            <div className="profile-item"><dt>Postman</dt><dd>{link(profile.postmanUrl, 'Mở Postman Collection')}</dd></div>
            <div className="profile-item"><dt>PDF</dt><dd>{link(profile.pdfUrl, 'Mở tài liệu PDF')}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  )
}

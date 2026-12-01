/* Menu điều hướng bên trái của ứng dụng. */
const items = [
  { id: 'dashboard', label: '1. Dashboard' },
  { id: 'sensor-data', label: '2. Data Sensor' },
  { id: 'action-history', label: '3. Action History' },
  { id: 'profile', label: '4. Profile' },
]

export default function Sidebar({ page, setPage, user, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header"><h2>IoT Dashboard</h2></div>
      <nav className="sidebar-nav"><ul>
        {items.map((item) => <li key={item.id} className={'nav-item' + (page === item.id ? ' active' : '')} onClick={() => setPage(item.id)}>
          <span className="nav-text">{item.label}</span>
        </li>)}
      </ul></nav>
      <div className="sidebar-account">
        <span>{user?.fullName || user?.username}</span>
        <button className="btn sidebar-logout" type="button" onClick={onLogout}>Đăng xuất</button>
      </div>
    </aside>
  )
}

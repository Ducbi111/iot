/* Action History: lọc/phân trang lịch sử và tự tải lại khi có command mới/có kết quả. */

import { useEffect, useMemo, useState } from 'react'
import { getJson } from '../api.js'
import { createSocket } from '../socket.js'
import Pagination from '../components/Pagination.jsx'

const statusStyle = (status) => {
  if (status === 'SUCCESS') return { color: '#27ae60', fontWeight: 'bold' }
  if (status === 'FAILED') return { color: '#e74c3c', fontWeight: 'bold' }
  return { color: '#f39c12', fontWeight: 'bold' }
}

export default function ActionHistory() {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loadError, setLoadError] = useState('')
  const [device, setDevice] = useState('all')
  const [action, setAction] = useState('all')
  const [status, setStatus] = useState('all')
  const [timeInput, setTimeInput] = useState('')
  const [appliedTime, setAppliedTime] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Tạo query gồm thiết bị, action, status, thời gian và phân trang.
  const queryString = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    if (device !== 'all') params.set('device', device)
    if (action !== 'all') params.set('action', action)
    if (status !== 'all') params.set('status', status)
    if (appliedTime) params.set('time', appliedTime)
    return params.toString()
  }, [device, action, status, appliedTime, page, pageSize])

  // Tải lịch sử theo query hiện tại và refresh khi có event command/history.
  useEffect(() => {
    let mounted = true
    let requestId = 0
    const load = async () => {
      const currentRequest = ++requestId
      try {
        const result = await getJson(`/api/device-history?${queryString}`)
        if (!mounted || currentRequest !== requestId) return
        setRows(result.items)
        setTotal(result.total)
        setTotalPages(result.totalPages)
        if (result.page !== page) setPage(result.page)
        setLoadError('')
      } catch (err) {
        if (mounted && currentRequest === requestId) {
          setLoadError(err.message || 'Không tải được lịch sử điều khiển.')
        }
      }
    }

    load()
    const socket = createSocket()
    socket.on('action-history:update', load)
    socket.on('command:result', load)
    return () => { mounted = false; socket.disconnect() }
  }, [queryString, page])

  const handleSelectChange = (setter) => (event) => {
    setter(event.target.value)
    setPage(1)
  }

  const handleSearch = (event) => {
    event.preventDefault()
    setAppliedTime(timeInput.trim())
    setPage(1)
  }

  const handleReset = () => {
    setDevice('all')
    setAction('all')
    setStatus('all')
    setTimeInput('')
    setAppliedTime('')
    setPage(1)
  }

  return (
    <section className="page-section active">
      <header className="page-header"><h1>Lịch Sử Thao Tác (Action History)</h1></header>

      <div className="card filter-card">
        <form className="filter-form" onSubmit={handleSearch}>
          <div className="filter-group">
            <label htmlFor="device-select">Thiết bị:</label>
            <select id="device-select" className="form-control" value={device} onChange={handleSelectChange(setDevice)}>
              <option value="all">Tất cả</option>
              <option value={'\u0110\u00e8n 1'}>&#272;&#232;n 1</option>
              <option value={'\u0110\u00e8n 2'}>&#272;&#232;n 2</option>
              <option value={'\u0110\u00e8n 3'}>&#272;&#232;n 3</option>
              <option value="Quạt">Quạt</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="action-status-select">Hành động:</label>
            <select id="action-status-select" className="form-control" value={action} onChange={handleSelectChange(setAction)}>
              <option value="all">Tất cả</option>
              <option value="ON">Bật</option>
              <option value="OFF">Tắt</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="result-status-select">Trạng thái:</label>
            <select id="result-status-select" className="form-control" value={status} onChange={handleSelectChange(setStatus)}>
              <option value="all">Tất cả</option>
              <option value="SUCCESS">SUCCESS</option>
              <option value="FAILED">FAILED</option>
              <option value="PENDING">PENDING</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="action-time-input">Thời gian:</label>
            <input id="action-time-input" type="text" className="form-control" placeholder="VD: 2026-08-19 08:00" value={timeInput} onChange={(event) => setTimeInput(event.target.value)} />
          </div>
          <div className="filter-group"><button type="submit" className="btn btn-primary">Tìm kiếm</button></div>
          <div className="filter-group"><button type="button" className="btn" onClick={handleReset}>Đặt lại</button></div>
        </form>
      </div>

      {loadError && <div className="card" role="alert" style={{ color: '#b42318' }}>{loadError}</div>}
      <div className="card table-card">
        <div className="table-toolbar">
          <span>Tổng số bản ghi: <strong>{total}</strong></span>
          <div className="page-size-control">
            <label htmlFor="action-page-size">Hiển thị:</label>
            <select id="action-page-size" className="form-control" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1) }}>
              <option value={10}>10</option><option value={20}>20</option><option value={50}>50</option>
            </select>
            <span>dòng / trang</span>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>ID</th><th>Device Code</th><th>Device Name</th><th>Action</th><th>Status</th><th>User</th><th>Time</th></tr></thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan="7" className="empty-table">Không có dữ liệu phù hợp</td></tr>
              ) : rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.id}</td><td>{row.deviceCode}</td><td>{row.deviceName}</td><td>{row.action}</td>
                  <td style={statusStyle(row.status)}>{row.status}</td><td>{row.user}</td><td>{row.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination page={page} totalPages={totalPages} onPageChange={setPage} label="Phân trang lịch sử thao tác" />
      </div>
    </section>
  )
}

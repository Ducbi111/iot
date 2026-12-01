/* Data Sensor: tạo query filter/page và tải danh sách sensor từ /api/sensors. */
import { useEffect, useMemo, useState } from 'react'
import { getJson } from '../api.js'
import { createSocket } from '../socket.js'
import Pagination from '../components/Pagination.jsx'
import { getPageItems } from '../pagination.js'

export default function DataSensor() {
  const [sensorData, setSensorData] = useState([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loadError, setLoadError] = useState('')
  // State nháp (chọn/nhập chưa lọc ngay) và state đã áp dụng (bấm Tìm kiếm mới lọc)
  const [filterType, setFilterType] = useState('all')
  const [filterValue, setFilterValue] = useState('')
  const [applied, setApplied] = useState({ type: 'all', value: '' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Chuyển filter/page thành query string gửi tới GET /api/sensors.
  const queryString = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    const { type, value } = applied
    if (type === 'time') {
      if (value !== '') params.set('time', value)
    } else if (type !== 'all') {
      params.set('type', type)
      if (value !== '') params.set('value', value)
    } else if (value !== '') {
      params.set('value', value)
    }
    return params.toString()
  }, [applied, page, pageSize])

  useEffect(() => {
    let mounted = true
    let requestId = 0
    const load = async () => {
      const currentRequest = ++requestId
      try {
        const result = await getJson(`/api/sensors?${queryString}`)
        if (!mounted || currentRequest !== requestId) return
        // Tương thích với backend đang chạy phiên bản cũ cho đến lần restart kế tiếp.
        // Phiên bản mới trả object đã phân trang; phiên bản cũ trả toàn bộ mảng.
        if (Array.isArray(result)) {
          const legacyTotalPages = Math.max(1, Math.ceil(result.length / pageSize))
          const legacyPage = Math.min(page, legacyTotalPages)
          const start = (legacyPage - 1) * pageSize
          setSensorData(result.slice(start, start + pageSize))
          setTotal(result.length)
          setTotalPages(legacyTotalPages)
          if (legacyPage !== page) setPage(legacyPage)
        } else {
          setSensorData(result.items)
          setTotal(result.total)
          setTotalPages(result.totalPages)
          if (result.page !== page) setPage(result.page)
        }
        setLoadError('')
      } catch (err) {
        if (mounted && currentRequest === requestId) {
          setLoadError(err.message || 'Không tải được dữ liệu cảm biến.')
        }
      }
    }
    load()
    const socket = createSocket()
    socket.on('sensor:update', load)
    socket.on('random-sensor:update', load)
    return () => { mounted = false; socket.disconnect() }
  }, [page, pageSize, queryString])

  const pageItems = useMemo(() => getPageItems(page, totalPages), [page, totalPages])

  // Bấm Tìm kiếm: chốt tiêu chí nháp thành tiêu chí lọc + về trang 1
  // Chốt bộ lọc nháp và đưa về trang đầu khi người dùng bấm Tìm kiếm.
  const handleSearch = (e) => {
    e.preventDefault() // Chặn form tải lại trang
    setApplied({ type: filterType, value: filterValue })
    setPage(1)
  }

  // Bấm Đặt lại: xóa hết điều kiện, về mặc định
  const handleReset = () => {
    setFilterType('all')
    setFilterValue('')
    setApplied({ type: 'all', value: '' })
    setPage(1)
  }

  // Đổi tiêu chí -> xóa giá trị cũ (ô số và ô ngày giờ định dạng khác nhau)
  const handleTypeChange = (e) => {
    setFilterType(e.target.value)
    setFilterValue('')
  }

  return (
    <section className="page-section active">
      <header className="page-header">
        <h1>Dữ Liệu Cảm Biến (Data Sensor)</h1>
      </header>

      {/* Một khu vực lọc nằm ngang: dropdown tiêu chí + ô giá trị + 2 nút */}
      <div className="card filter-card">
        <form className="filter-form" onSubmit={handleSearch}>
          <div className="filter-group">
            <label htmlFor="sensor-filter-type">Tiêu chí:</label>
            <select
              id="sensor-filter-type"
              className="form-control"
              value={filterType}
              onChange={handleTypeChange}
            >
              <option value="all">T&#7845;t c&#7843;</option>
              <option value="temperature">Nhi&#7879;t &#273;&#7897;</option>
              <option value="humidity">&#272;&#7897; &#7849;m</option>
              <option value="light">&#193;nh s&#225;ng</option>
              <option value="random">Random Sensor</option>
              <option value="time">Th&#7901;i gian</option>
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="sensor-filter-value">
              {filterType === 'time' ? 'Ngày giờ:' : 'Giá trị:'}
            </label>
            {/* Chọn Thời gian -> ô text (tìm mờ); còn lại -> ô nhập số */}
            {filterType === 'all' ? (
              <input
                id="sensor-filter-value"
                type="text"
                className="form-control"
                placeholder="Không cần nhập giá trị"
                value=""
                disabled
              />
            ) : filterType === 'time' ? (
              <input
                id="sensor-filter-value"
                type="text"
                className="form-control"
                placeholder="VD: 2026-08-19 08:00"
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
              />
            ) : (
              <input
                id="sensor-filter-value"
                type="number"
                step="any"
                className="form-control"
                placeholder="Nhập giá trị số"
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
              />
            )}
          </div>

          <div className="filter-group">
            <button type="submit" className="btn btn-primary">Tìm kiếm</button>
          </div>
          <div className="filter-group">
            {/* type="button" để không kích hoạt submit của form */}
            <button type="button" className="btn" onClick={handleReset}>Đặt lại</button>
          </div>
        </form>
      </div>

      {loadError && <div className="card" role="alert" style={{ color: '#b42318' }}>{loadError}</div>}
      <div className="card table-card">
        {/* Tổng số bản ghi (trái) + chọn số dòng/trang (phải) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <span>Tổng số bản ghi: <strong>{total}</strong></span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label htmlFor="sensor-page-size">Hiển thị:</label>
            <select
              id="sensor-page-size"
              className="form-control"
              style={{ minWidth: '80px' }}
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1) }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
            <span>dòng / trang</span>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th><th>M&#227; c&#7843;m bi&#7871;n</th><th>T&#234;n c&#7843;m bi&#7871;n</th>
                <th>Gi&#225; tr&#7883;</th><th>&#272;&#417;n v&#7883;</th><th>Th&#7901;i gian ghi nh&#7853;n</th>
              </tr>
            </thead>
            <tbody>
              {sensorData.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: '#888' }}>
                    Không có dữ liệu phù hợp
                  </td>
                </tr>
              ) : (
                sensorData.map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    <td>{row.sensorCode}</td>
                    <td>{row.sensorName}</td>
                    <td>{row.value}</td>
                    <td>{row.unit}</td>
                    <td>{row.recordedTime}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <nav className="pagination" aria-label="Phân trang dữ liệu cảm biến">
          <button
            className="btn btn-page"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            &laquo; Trước
          </button>
          {pageItems.map((item) => typeof item === 'number' ? (
              <button
                key={item}
                className={'btn btn-page' + (item === page ? ' active' : '')}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => setPage(item)}
              >
                {item}
              </button>
            ) : (
              <span key={item} className="pagination-ellipsis" aria-hidden="true">…</span>
            ))}
          <button
            className="btn btn-page"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Sau &raquo;
          </button>
        </nav>
      </div>
    </section>
  )
}

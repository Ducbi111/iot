/* Dashboard: 4 sensor cards, 2 biểu đồ Chart.js và 4 nút thiết bị realtime. */
import { useEffect, useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend } from 'chart.js'
import { getJson, postJson } from '../api.js'
import { createSocket } from '../socket.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend)

const sensorDefaults = { temperature: null, humidity: null, light: null, random: null, recorded_at: null }
const chartDefaults = { labels: [], recordedAt: [], temperature: [], humidity: [], light: [] }
const randomChartDefaults = { labels: [], recordedAt: [], values: [] }

function paddedRange(values) {
  const finiteValues = values.filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value))).map(Number)
  if (!finiteValues.length) return { min: 0, max: 1 }
  const max = Math.max(...finiteValues)
  return { min: 0, max: Math.max(10, Math.ceil(max * 1.15)) }
}

export default function Dashboard() {
  const [latest, setLatest] = useState(sensorDefaults)
  const [chart, setChart] = useState(chartDefaults)
  const [randomChart, setRandomChart] = useState(randomChartDefaults)
  const [devices, setDevices] = useState([])
  const [busy, setBusy] = useState({})
  const [error, setError] = useState('')
  const [mqttConnected, setMqttConnected] = useState(false)

  // Nạp snapshot REST ban đầu; Socket.IO tiếp tục đẩy dữ liệu và trạng thái thiết bị realtime.
  useEffect(() => {
    let mounted = true
    const loadInitial = async () => {
      try {
        const [sensor, environmentalChart, randomData, deviceRows] = await Promise.all([
          getJson('/api/sensors/latest'),
          getJson('/api/sensors/chart?limit=30'),
          getJson('/api/sensors/random/chart?limit=30'),
          getJson('/api/devices'),
        ])
        if (!mounted) return
        setLatest(sensor)
        setChart(environmentalChart)
        setRandomChart(randomData)
        setDevices(deviceRows)
        setError('')
      } catch (err) {
        if (mounted) setError(err.message || 'Không thể tải dữ liệu từ Backend.')
      }
    }
    loadInitial()

    const socket = createSocket()
    socket.on('sensor:update', setLatest)
    socket.on('chart:update', setChart)
    socket.on('random-sensor:update', setRandomChart)
    socket.on('device:update', (rows) => {
      setDevices(rows)
      setBusy({})
    })
    socket.on('command:result', (result) => {
      setBusy((current) => ({ ...current, [result.deviceIds?.[0]]: false }))
    })
    socket.on('mqtt:status', (data) => setMqttConnected(Boolean(data.connected)))
    socket.on('connect', () => setError(''))
    socket.on('connect_error', () => setError('Không kết nối được Socket.IO. Hãy kiểm tra Backend.'))

    return () => { mounted = false; socket.disconnect() }
  }, [])

  const envLabels = chart.labels || []
  const temperature = chart.temperature || []
  const humidity = chart.humidity || []
  const light = chart.light || []
  const envRange = useMemo(() => paddedRange([...temperature, ...humidity]), [temperature, humidity])

  // Biểu đồ 1: nhiệt độ + độ ẩm dùng chung một trục °C/%.
  const climateData = useMemo(() => ({
    labels: envLabels,
    datasets: [
      { label: 'Nhiệt độ (°C)', data: temperature, borderColor: '#e74c3c', backgroundColor: 'rgba(231,76,60,0.1)', borderWidth: 2, fill: false, tension: 0.2, pointRadius: 3 },
      { label: 'Độ ẩm (%)', data: humidity, borderColor: '#3498db', backgroundColor: 'rgba(52,152,219,0.1)', borderWidth: 2, fill: false, tension: 0.2, pointRadius: 3 },
    ],
  }), [envLabels, temperature, humidity])

  const climateOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'top' } },
    scales: {
      x: { title: { display: true, text: 'Thời gian' } },
      y: { min: envRange.min, max: envRange.max, title: { display: true, text: '°C / %' } },
    },
  }), [envRange])

  // Biểu đồ 2: ánh sáng (ADC) + random (%). Trục trái ADC, trục phải %.
  // Gộp timestamp của 2 nguồn thành 1 trục thời gian chung; mỗi đường chỉ có điểm tại
  // đúng thời điểm nó ghi, chỗ trống để null và spanGaps nối qua.
  const lightRandomData = useMemo(() => {
    const toKey = (value) => String(value ?? '').slice(0, 19)

    const toValue = (value) => {
      if (value === null || value === undefined || value === '') return null
      const number = Number(value)
      return Number.isFinite(number) ? number : null
    }

    const buildMap = (timestamps, values) => {
      const map = new Map()
      timestamps.forEach((stamp, index) => {
        const key = toKey(stamp)
        const value = toValue(values[index])
        if (!key || value === null) return
        map.set(key, value)
      })
      return map
    }

    const lightMap = buildMap(chart.recordedAt || [], chart.light || [])
    const randomMap = buildMap(randomChart.recordedAt || [], randomChart.values || [])

    // Trục thời gian chung, sắp xếp theo chuỗi 'YYYY-MM-DD HH:MM:SS' là đã đúng thứ tự thời gian.
    const keys = [...new Set([...lightMap.keys(), ...randomMap.keys()])].sort()

    return {
      labels: keys.map((key) => key.slice(11, 19)),
      datasets: [
        { label: 'Ánh sáng (ADC)', data: keys.map((key) => (lightMap.has(key) ? lightMap.get(key) : null)), borderColor: '#f39c12', backgroundColor: 'rgba(243,156,18,0.1)', borderWidth: 2, fill: false, tension: 0.2, pointRadius: 4, yAxisID: 'yLight', spanGaps: true },
        { label: 'Random (%)', data: keys.map((key) => (randomMap.has(key) ? randomMap.get(key) : null)), borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,0.12)', borderWidth: 2, fill: false, tension: 0.25, pointRadius: 4, yAxisID: 'yRandom', spanGaps: true },
      ],
    }
  }, [chart, randomChart])

  const lightRandomOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'top' } },
    scales: {
      x: { title: { display: true, text: 'Thời gian' } },
      yLight: { type: 'linear', position: 'left', min: 0, suggestedMax: 1023, title: { display: true, text: 'Giá trị ADC' } },
      yRandom: { type: 'linear', position: 'right', min: 0, max: 100, title: { display: true, text: 'Giá trị (%)' }, grid: { drawOnChartArea: false } },
    },
  }), [])

  const orderedDevices = useMemo(() => [...devices].sort((a, b) => {
    if (a.deviceType !== b.deviceType) return a.deviceType === 'LIGHT' ? -1 : 1
    return a.deviceCode.localeCompare(b.deviceCode)
  }), [devices])

  const controlDevice = async (device) => {
    const action = devices.find((item) => item.id === device.id)?.status === 'ON' ? 'OFF' : 'ON'
    setBusy((current) => ({ ...current, [device.id]: true }))
    setError('')
    try {
      const result = await postJson(`/api/devices/${device.id}/control`, { action })
      if (result.alreadyInState) {
        setDevices((current) => current.map((item) => item.id === device.id ? { ...item, status: action } : item))
        setBusy((current) => ({ ...current, [device.id]: false }))
      }
    } catch (err) {
      setError(err.message || `Không gửi được lệnh tới ${device.deviceName}.`)
      setBusy((current) => ({ ...current, [device.id]: false }))
    }
  }

  return (
    <section className="page-section active dashboard-page">
      <header className="page-header dashboard-header">
        <h1>Tổng Quan Hệ Thống (Dashboard)</h1>
        <span className={`connection-indicator${mqttConnected ? ' connected' : ''}`}>
          <span className="connection-dot" />{mqttConnected ? 'Connected' : 'Disconnected'}
        </span>
      </header>

      {error && <div className="card dashboard-error" role="alert">{error}</div>}

      <div className="sensor-cards">
        <article className="card sensor-card temp-card"><div className="card-title">Nhiệt độ</div><div className="card-value">{latest.temperature == null ? '--' : `${latest.temperature} °C`}</div><span className="sensor-icon">🌡</span></article>
        <article className="card sensor-card humid-card"><div className="card-title">Độ ẩm</div><div className="card-value">{latest.humidity == null ? '--' : `${latest.humidity} %`}</div><span className="sensor-icon">💧</span></article>
        <article className="card sensor-card light-card"><div className="card-title">Light Sensor</div><div className="card-value">{latest.light == null ? '--' : `${latest.light} ADC`}</div><span className="sensor-icon">☀</span></article>
        <article className="card sensor-card random-card"><div className="card-title">Random Sensor</div><div className="card-value">{latest.random == null ? '--' : `${latest.random} %`}</div><span className="sensor-icon">〰</span></article>
      </div>

      <div className="dashboard-grid">
        <article className="card chart-card chart-card-sm">
          <h3>Nhiệt độ & Độ ẩm</h3>
          <div className="chart-container"><Line data={climateData} options={climateOptions} /></div>
        </article>
        <article className="card chart-card chart-card-sm">
          <h3>Ánh sáng & Random</h3>
          <div className="chart-container"><Line data={lightRandomData} options={lightRandomOptions} /></div>
        </article>
      </div>

      <div className="device-control-grid" aria-label="Điều khiển thiết bị">
        {orderedDevices.map((device) => {
          const isOn = device.status === 'ON'
          const isBusy = Boolean(busy[device.id])
          const icon = device.deviceType === 'FAN' ? '✣' : '♧'
          return (
            <article className="card device-control-card" key={device.id}>
              <div className="device-control-topline">
                <h3><span aria-hidden="true">{icon}</span>{device.deviceName}</h3>
                <span className={`device-pill ${isOn ? 'device-pill-on' : ''}`}>{isBusy ? 'PENDING' : isOn ? 'ON' : 'OFF'}</span>
              </div>
              <div className="device-control-bottomline">
                <span>{isBusy ? 'Đang xử lý...' : isOn ? 'Đã bật' : 'Đã tắt'}</span>
                <button
                  type="button"
                  role="switch"
                  aria-label={`${isOn ? 'Tắt' : 'Bật'} ${device.deviceName}`}
                  aria-checked={isOn}
                  className={`switch-control${isOn ? ' switch-on' : ''}`}
                  disabled={isBusy || !mqttConnected}
                  onClick={() => controlDevice(device)}
                ><span /></button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

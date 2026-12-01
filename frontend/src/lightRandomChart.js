/* Helper thuần cho biểu đồ "Ánh sáng & Random": chuyển recorded_at + value thành
 * điểm {x, y} trên trục thời gian thật (epoch ms), không phụ thuộc React/Chart.js
 * nên unit-test được bằng node:test. */

const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/

// "YYYY-MM-DD HH:MM:SS" (giờ địa phương) -> epoch ms; sai định dạng -> null.
export function parseLocalTimestamp(value) {
  const match = TIMESTAMP_RE.exec(String(value ?? ''))
  if (!match) return null
  const [, y, mo, d, h, mi, s] = match.map(Number)
  return new Date(y, mo - 1, d, h, mi, s).getTime()
}

const pad2 = (n) => String(n).padStart(2, '0')

// epoch ms -> "HH:MM:SS" (giờ địa phương).
export function formatClockTick(ms) {
  const date = new Date(ms)
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

// value hợp lệ: không rỗng/null/undefined và ép được thành số hữu hạn.
function toFiniteValue(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function toPoints(timestamps = [], values = []) {
  const points = []
  timestamps.forEach((stamp, index) => {
    const x = parseLocalTimestamp(stamp)
    const y = toFiniteValue(values[index])
    if (x === null || y === null) return
    points.push({ x, y })
  })
  points.sort((a, b) => a.x - b.x)
  return points
}

// Dựng điểm cho hai đường. xMin/xMax theo series Random (series luôn chạy);
// khi có khoảng, đường Ánh sáng chỉ giữ điểm nằm trong [xMin, xMax] (quyết định (i)).
export function buildLightRandomChart(chart = {}, randomChart = {}) {
  const randomData = toPoints(randomChart.recordedAt, randomChart.values)
  let lightData = toPoints(chart.recordedAt, chart.light)

  const xMin = randomData.length ? randomData[0].x : null
  const xMax = randomData.length ? randomData[randomData.length - 1].x : null

  if (xMin !== null && xMax !== null) {
    lightData = lightData.filter((point) => point.x >= xMin && point.x <= xMax)
  }

  return { lightData, randomData, xMin, xMax }
}

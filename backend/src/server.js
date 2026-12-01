/* Backend: REST API + Socket.IO + MQTT + SQLite cho 3 đèn, 1 quạt và 4 luồng sensor. */
import 'dotenv/config'
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import mqtt from 'mqtt'
import { Server as SocketIOServer } from 'socket.io'
import { db, initDatabase, localDateTime } from './db.js'
import { authenticateToken, createAccessToken, verifyAccessToken, verifyPassword } from './auth.js'

await initDatabase()
const PORT = Number(process.env.PORT || 3000)
const MQTT_HOST = process.env.MQTT_HOST || '127.0.0.1'
const MQTT_PORT = Number(process.env.MQTT_PORT || 11226)
const COMMAND_TIMEOUT_MS = Number(process.env.COMMAND_TIMEOUT_MS || 15000)
const MIN_PENDING_MS = Math.max(0, Number(process.env.MIN_PENDING_MS || 1000))
const RESTORE_DEVICE_STATE = String(process.env.RESTORE_DEVICE_STATE || 'true').toLowerCase() === 'true'
const RANDOM_SENSOR_INTERVAL_MS = Math.max(0, Number(process.env.RANDOM_SENSOR_INTERVAL_MS || 5000))
const mqttUrl = `${process.env.MQTT_PROTOCOL || 'mqtt'}://${MQTT_HOST}:${MQTT_PORT}`

const app = express()
const server = http.createServer(app)
const io = new SocketIOServer(server, { cors: { origin: process.env.CORS_ORIGIN || 'http://localhost:5173' } })
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }))
app.use(express.json({ limit: '100kb' }))

const TOPICS = {
  sensor: 'iot/node01/sensors',
  light1Status: 'iot/node01/light1/status',
  light2Status: 'iot/node01/light2/status',
  light3Status: 'iot/node01/light3/status',
  fanStatus: 'iot/node01/fan/status',
}
const statusTopicByDeviceCode = {
  DEV01: TOPICS.light1Status,
  DEV02: TOPICS.fanStatus,
  DEV03: TOPICS.light2Status,
  DEV04: TOPICS.light3Status,
}
const pendingCommands = new Map()
let mqttConnected = false
const mqttOptions = {
  clientId: `iot-backend-${Math.random().toString(16).slice(2, 10)}`,
  clean: true,
  reconnectPeriod: 3000,
  connectTimeout: 10000,
}
if (process.env.MQTT_USERNAME) mqttOptions.username = process.env.MQTT_USERNAME
if (process.env.MQTT_PASSWORD) mqttOptions.password = process.env.MQTT_PASSWORD
const mqttClient = mqtt.connect(mqttUrl, mqttOptions)

/* ---------- Truy vấn dữ liệu ---------- */

function getDevices() {
  return db.prepare(`SELECT device_id AS id, device_code AS deviceCode, device_name AS deviceName,
    device_type AS deviceType, status, mqtt_topic AS mqttTopic FROM devices ORDER BY device_id`).all()
}

function getLatestSensorData() {
  const rows = db.prepare(`SELECT metric_type, value, recorded_at FROM sensor_data
    WHERE data_id IN (SELECT MAX(data_id) FROM sensor_data GROUP BY metric_type)`).all()
  const result = { temperature: null, humidity: null, light: null, random: null, recorded_at: null }
  for (const row of rows) {
    result[row.metric_type] = row.value
    if (!result.recorded_at || row.recorded_at > result.recorded_at) result.recorded_at = row.recorded_at
  }
  return result
}

function getChartData(limit = 30) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 500)
  const rows = db.prepare(`SELECT recorded_at AS recordedAt,
      MAX(CASE WHEN metric_type = 'temperature' THEN value END) AS temperature,
      MAX(CASE WHEN metric_type = 'humidity' THEN value END) AS humidity,
      MAX(CASE WHEN metric_type = 'light' THEN value END) AS light
    FROM sensor_data WHERE metric_type IN ('temperature','humidity','light')
    GROUP BY recorded_at ORDER BY recorded_at DESC LIMIT ?`).all(safeLimit).reverse()
  return {
    labels: rows.map((row) => row.recordedAt.slice(11, 19)),
    recordedAt: rows.map((row) => row.recordedAt),
    temperature: rows.map((row) => row.temperature),
    humidity: rows.map((row) => row.humidity),
    light: rows.map((row) => row.light),
  }
}

function getRandomChartData(limit = 30) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 500)
  const rows = db.prepare(`SELECT recorded_at AS recordedAt, value FROM sensor_data
    WHERE metric_type = 'random' ORDER BY data_id DESC LIMIT ?`).all(safeLimit).reverse()
  return {
    labels: rows.map((row) => row.recordedAt.slice(11, 19)),
    recordedAt: rows.map((row) => row.recordedAt),
    values: rows.map((row) => row.value),
  }
}

function emitSensorUpdates() {
  io.emit('sensor:update', getLatestSensorData())
  io.emit('chart:update', getChartData(30))
  io.emit('random-sensor:update', getRandomChartData(30))
}

function emitDevices() {
  io.emit('device:update', getDevices())
}

function emitHistory() {
  io.emit('action-history:update', { changed: true })
}

/* ---------- Ghi dữ liệu sensor ---------- */

function insertRandomSensorValue(value = Math.floor(Math.random() * 101)) {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 100) {
    throw new Error('Random sensor value must be between 0 and 100.')
  }
  const sensor = db.prepare("SELECT sensor_id FROM sensors WHERE sensor_code = 'RANDOM_01'").get()
  const recordedAt = localDateTime()
  db.prepare(`INSERT INTO sensor_data (sensor_id, metric_type, value, unit, recorded_at) VALUES (?, 'random', ?, '%', ?)`)
    .run(sensor.sensor_id, numericValue, recordedAt)
  emitSensorUpdates()
  return { value: numericValue, unit: '%', recordedAt }
}

function insertSensorPayload(payload) {
  const temperature = Number(payload.temperature)
  const humidity = Number(payload.humidity)
  const light = Number(payload.light)
  if (![temperature, humidity, light].every(Number.isFinite)) {
    throw new Error('Sensor payload must contain numeric temperature, humidity and light fields.')
  }
  const dht = db.prepare("SELECT sensor_id FROM sensors WHERE sensor_code = 'DHT11_01'").get()
  const ldr = db.prepare("SELECT sensor_id FROM sensors WHERE sensor_code = 'LDR_01'").get()
  const recordedAt = localDateTime()
  const insert = db.prepare('INSERT INTO sensor_data (sensor_id, metric_type, value, unit, recorded_at) VALUES (?, ?, ?, ?, ?)')
  db.transaction(() => {
    insert.run(dht.sensor_id, 'temperature', temperature, '°C', recordedAt)
    insert.run(dht.sensor_id, 'humidity', humidity, '%', recordedAt)
    insert.run(ldr.sensor_id, 'light', light, 'ADC', recordedAt)
    db.prepare("UPDATE nodes SET status = 'ONLINE', last_seen = ? WHERE node_name = 'node01'").run(recordedAt)
  })()
  emitSensorUpdates()
  return { temperature, humidity, light, recorded_at: recordedAt }
}

/* ---------- Phân trang bảng dữ liệu ---------- */

function getSensorPage(filters = {}) {
  const where = []
  const params = []
  const pageSize = [10, 20, 50].includes(Number(filters.pageSize)) ? Number(filters.pageSize) : 10
  if (filters.type && filters.type !== 'all') {
    where.push('sd.metric_type = ?')
    params.push(filters.type)
  }
  if (filters.value !== undefined && filters.value !== '') {
    const value = Number(filters.value)
    if (!Number.isFinite(value)) {
      const error = new Error('Giá trị tìm kiếm phải là số hợp lệ.')
      error.status = 400
      throw error
    }
    where.push('sd.value = ?')
    params.push(value)
  }
  if (filters.time) {
    where.push('substr(sd.recorded_at, 1, length(?)) = ?')
    params.push(filters.time, filters.time)
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total = db.prepare(`SELECT COUNT(*) AS total FROM sensor_data sd ${clause}`).get(...params).total
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(Number(filters.page) || 1, 1), totalPages)
  const items = db.prepare(`SELECT sd.data_id AS id,
      CASE sd.metric_type WHEN 'temperature' THEN 'tem01' WHEN 'humidity' THEN 'hum01' WHEN 'light' THEN 'lgt01' ELSE 'rnd01' END AS sensorCode,
      CASE sd.metric_type WHEN 'temperature' THEN 'DHT11 Temperature' WHEN 'humidity' THEN 'DHT11 Humidity' WHEN 'light' THEN 'LDR Light' ELSE 'Random Sensor' END AS sensorName,
      sd.metric_type AS type, sd.value, sd.unit, sd.recorded_at AS recordedTime
    FROM sensor_data sd ${clause} ORDER BY sd.recorded_at DESC, sd.data_id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize)
  return { items, total, page, pageSize, totalPages }
}

function getHistoryPage(filters = {}) {
  const where = []
  const params = []
  const pageSize = [10, 20, 50].includes(Number(filters.pageSize)) ? Number(filters.pageSize) : 10
  if (filters.device && filters.device !== 'all') {
    where.push('d.device_name = ?')
    params.push(filters.device)
  }
  if (filters.action && filters.action !== 'all') {
    where.push('dh.action_type = ?')
    params.push(filters.action)
  }
  if (filters.status && filters.status !== 'all') {
    where.push('dh.status = ?')
    params.push(filters.status)
  }
  if (filters.time) {
    where.push('substr(dh.action_time, 1, length(?)) = ?')
    params.push(filters.time, filters.time)
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total = db.prepare(`SELECT COUNT(*) AS total FROM device_history dh JOIN devices d ON d.device_id = dh.device_id ${clause}`).get(...params).total
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(Number(filters.page) || 1, 1), totalPages)
  const items = db.prepare(`SELECT dh.history_id AS id, d.device_code AS deviceCode, d.device_name AS deviceName, dh.action_type AS actionType, dh.status,
    COALESCE(u.username, 'system') AS user, dh.action_time AS time FROM device_history dh JOIN devices d ON d.device_id = dh.device_id
    LEFT JOIN users u ON u.user_id = dh.user_id ${clause} ORDER BY dh.action_time DESC, dh.history_id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize)
    .map((row) => ({ ...row, action: row.actionType === 'ON' ? 'Bật' : 'Tắt' }))
  return { items, total, page, pageSize, totalPages }
}

/* ---------- Lệnh điều khiển thiết bị (PENDING -> SUCCESS/FAILED) ---------- */

function rememberDeviceStates(deviceIds = null) {
  if (!RESTORE_DEVICE_STATE || !mqttConnected) return
  for (const device of getDevices().filter((item) => !deviceIds || deviceIds.includes(item.id))) {
    mqttClient.publish(device.mqttTopic, device.status, { qos: 1, retain: true })
  }
}

function completeCommand(key, command, succeeded) {
  if (pendingCommands.get(key) !== command) return
  clearTimeout(command.timeout)
  if (command.finalizeTimer) clearTimeout(command.finalizeTimer)
  pendingCommands.delete(key)
  db.transaction(() => {
    if (succeeded) db.prepare('UPDATE devices SET status = ? WHERE device_id = ?').run(command.action, command.deviceId)
    db.prepare('UPDATE device_history SET status = ? WHERE history_id = ?').run(succeeded ? 'SUCCESS' : 'FAILED', command.historyId)
  })()
  if (succeeded) rememberDeviceStates([command.deviceId])
  io.emit('command:result', {
    key,
    action: command.action,
    status: succeeded ? 'SUCCESS' : 'FAILED',
    deviceIds: [command.deviceId],
    completedAt: localDateTime(),
  })
  emitDevices()
  emitHistory()
}

function finalizeCommand(key, succeeded) {
  const command = pendingCommands.get(key)
  if (!command) return
  clearTimeout(command.timeout)
  if (command.finalizeTimer) return
  const remaining = Math.max(0, MIN_PENDING_MS - (Date.now() - command.startedAt))
  command.finalizeTimer = setTimeout(() => completeCommand(key, command, succeeded), remaining)
}

function startPendingCommand(key, action, deviceId, historyId) {
  const command = { action, deviceId, historyId, startedAt: Date.now(), timeout: null, finalizeTimer: null }
  command.timeout = setTimeout(() => finalizeCommand(key, false), COMMAND_TIMEOUT_MS)
  pendingCommands.set(key, command)
}

/* ---------- MQTT ---------- */

mqttClient.on('connect', () => {
  mqttConnected = true
  mqttClient.subscribe(Object.values(TOPICS), { qos: 0 }, (error) => {
    if (error) console.error('MQTT subscribe error:', error.message)
    else rememberDeviceStates()
  })
  io.emit('mqtt:status', { connected: true })
})

mqttClient.on('reconnect', () => {
  mqttConnected = false
  io.emit('mqtt:status', { connected: false })
})

mqttClient.on('close', () => {
  mqttConnected = false
  io.emit('mqtt:status', { connected: false })
})

mqttClient.on('error', (error) => {
  mqttConnected = false
  console.error('MQTT error:', error.message)
})

mqttClient.on('message', (topic, buffer) => {
  const message = buffer.toString().trim()
  if (topic === TOPICS.sensor) {
    try {
      insertSensorPayload(JSON.parse(message))
    } catch (error) {
      console.error('Invalid sensor message:', error.message)
    }
    return
  }
  const deviceCode = Object.entries(statusTopicByDeviceCode).find(([, statusTopic]) => statusTopic === topic)?.[0]
  if (deviceCode) finalizeCommand(deviceCode, ['SUCCESS', 'ON', 'OFF'].includes(message))
})

/* ---------- REST API ---------- */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'iot-monitoring-backend', mqttConnected, timestamp: localDateTime() })
})

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim()
    const password = String(req.body?.password || '')
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' })
    const user = db.prepare('SELECT user_id, username, full_name, password_hash FROM users WHERE username = ?').get(username)
    if (!user?.password_hash || !await verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Username or password is incorrect.' })
    }
    res.json({
      accessToken: createAccessToken(user),
      expiresIn: process.env.JWT_EXPIRES_IN || '2h',
      user: { id: user.user_id, username: user.username, fullName: user.full_name },
    })
  } catch (error) {
    next(error)
  }
})

app.use('/api', authenticateToken)

app.get('/api/auth/me', (req, res) => {
  const user = db.prepare('SELECT user_id AS id, username, full_name AS fullName FROM users WHERE user_id = ?').get(req.user.userId)
  if (!user) return res.status(401).json({ error: 'User no longer exists.' })
  res.json(user)
})

app.get('/api/sensors/latest', (_req, res) => {
  res.json(getLatestSensorData())
})

app.get('/api/sensors/chart', (req, res) => {
  res.json(getChartData(req.query.limit))
})

app.get('/api/sensors/random/chart', (req, res) => {
  res.json(getRandomChartData(req.query.limit))
})

app.get('/api/sensors', (req, res, next) => {
  try {
    res.json(getSensorPage(req.query))
  } catch (error) {
    next(error)
  }
})

app.post('/api/sensors/random/simulate', (_req, res, next) => {
  try {
    res.status(201).json(insertRandomSensorValue())
  } catch (error) {
    next(error)
  }
})

app.get('/api/devices', (_req, res) => {
  res.json(getDevices())
})

app.post('/api/devices/:id/control', (req, res) => {
  const action = String(req.body?.action || '').toUpperCase()
  if (!['ON', 'OFF'].includes(action)) return res.status(400).json({ error: 'action must be ON or OFF.' })
  if (!mqttConnected) return res.status(503).json({ error: 'MQTT Broker is not connected.' })
  const device = db.prepare('SELECT * FROM devices WHERE device_id = ?').get(Number(req.params.id))
  if (!device) return res.status(404).json({ error: 'Device not found.' })
  if (device.status === action) {
    return res.json({ alreadyInState: true, device: getDevices().find((item) => item.id === device.device_id) })
  }
  const historyId = Number(db.prepare("INSERT INTO device_history (device_id, user_id, action_type, status, action_time) VALUES (?, ?, ?, 'PENDING', ?)")
    .run(device.device_id, req.user.userId, action, localDateTime()).lastInsertRowid)
  startPendingCommand(device.device_code, action, device.device_id, historyId)
  mqttClient.publish(device.mqtt_topic, action, { qos: 1 }, (error) => {
    if (error) finalizeCommand(device.device_code, false)
  })
  emitHistory()
  res.status(202).json({ message: 'Control command sent; waiting for ESP8266 status.', historyId, status: 'PENDING', action, deviceId: device.device_id })
})

app.get('/api/device-history', (req, res) => {
  res.json(getHistoryPage(req.query))
})

app.get('/api/profile', (req, res) => {
  res.json(db.prepare(`SELECT full_name AS fullName, student_code AS studentCode, class_name AS className, mail,
    github_url AS githubUrl, figma_url AS figmaUrl, postman_url AS postmanUrl, pdf_url AS pdfUrl
    FROM users WHERE user_id = ?`).get(req.user.userId) || {})
})

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Internal server error.' })
})

/* ---------- Socket.IO ---------- */

io.use((socket, next) => {
  try {
    verifyAccessToken(socket.handshake.auth?.token)
    next()
  } catch {
    next(new Error('Authentication token is invalid or expired.'))
  }
})

io.on('connection', (socket) => {
  socket.emit('mqtt:status', { connected: mqttConnected })
  socket.emit('device:update', getDevices())
  socket.emit('sensor:update', getLatestSensorData())
  socket.emit('chart:update', getChartData(30))
  socket.emit('random-sensor:update', getRandomChartData(30))
})

/* ---------- Khởi động / tắt server ---------- */

if (RANDOM_SENSOR_INTERVAL_MS > 0) {
  setInterval(() => {
    try {
      insertRandomSensorValue()
    } catch (error) {
      console.error('Random sensor simulator error:', error.message)
    }
  }, RANDOM_SENSOR_INTERVAL_MS).unref()
}

server.listen(PORT, () => {
  console.log(`Backend listening at http://localhost:${PORT}`)
  console.log(`MQTT target: ${mqttUrl}`)
  console.log(`Random sensor interval: ${RANDOM_SENSOR_INTERVAL_MS}ms`)
})

function shutdown() {
  mqttClient.end(true)
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

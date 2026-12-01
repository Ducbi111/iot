/*
 * SQLite setup: tạo schema, nâng cấp database cũ và seed cấu hình thiết bị/cảm biến.
 */
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { hashPassword } from './auth.js'

const configuredPath = process.env.DB_PATH || './data/iot-monitoring.sqlite'
const dbPath = path.resolve(process.cwd(), configuredPath)
fs.mkdirSync(path.dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

export function localDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function migrateSensorDataForRandomMetric() {
  const tableSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sensor_data'").get()?.sql || ''
  if (!tableSql || tableSql.includes("'random'")) return

  // SQLite không đổi được CHECK constraint trực tiếp. Tạo bảng mới để bổ sung metric random,
  // sao chép dữ liệu cũ, sau đó thay bảng cũ bằng bảng mới.
  db.pragma('foreign_keys = OFF')
  db.transaction(() => {
    db.exec(`
      CREATE TABLE sensor_data_new (
        data_id INTEGER PRIMARY KEY AUTOINCREMENT,
        sensor_id INTEGER NOT NULL,
        metric_type TEXT NOT NULL CHECK (metric_type IN ('temperature','humidity','light','random')),
        value REAL NOT NULL,
        unit TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (sensor_id) REFERENCES sensors(sensor_id)
      );
      INSERT INTO sensor_data_new (data_id, sensor_id, metric_type, value, unit, recorded_at)
      SELECT data_id, sensor_id, metric_type, value, unit, recorded_at FROM sensor_data;
      DROP TABLE sensor_data;
      ALTER TABLE sensor_data_new RENAME TO sensor_data;
      CREATE INDEX IF NOT EXISTS idx_sensor_data_recorded_at ON sensor_data(recorded_at);
      CREATE INDEX IF NOT EXISTS idx_sensor_data_metric ON sensor_data(metric_type, recorded_at);
    `)
  })()
  db.pragma('foreign_keys = ON')
}

export async function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      student_code TEXT, class_name TEXT, mail TEXT, github_url TEXT, figma_url TEXT,
      postman_url TEXT, pdf_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS nodes (
      node_id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_name TEXT NOT NULL UNIQUE, location TEXT,
      status TEXT NOT NULL DEFAULT 'OFFLINE' CHECK (status IN ('ONLINE','OFFLINE')),
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), last_seen TEXT
    );
    CREATE TABLE IF NOT EXISTS sensors (
      sensor_id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_id INTEGER NOT NULL, sensor_code TEXT NOT NULL UNIQUE, sensor_name TEXT NOT NULL,
      sensor_type TEXT NOT NULL, mqtt_topic TEXT NOT NULL,
      FOREIGN KEY (node_id) REFERENCES nodes(node_id)
    );
    CREATE TABLE IF NOT EXISTS sensor_data (
      data_id INTEGER PRIMARY KEY AUTOINCREMENT,
      sensor_id INTEGER NOT NULL,
      metric_type TEXT NOT NULL CHECK (metric_type IN ('temperature','humidity','light','random')),
      value REAL NOT NULL, unit TEXT NOT NULL, recorded_at TEXT NOT NULL,
      FOREIGN KEY (sensor_id) REFERENCES sensors(sensor_id)
    );
    CREATE INDEX IF NOT EXISTS idx_sensor_data_recorded_at ON sensor_data(recorded_at);
    CREATE INDEX IF NOT EXISTS idx_sensor_data_metric ON sensor_data(metric_type, recorded_at);
    CREATE TABLE IF NOT EXISTS devices (
      device_id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_id INTEGER NOT NULL, device_code TEXT NOT NULL UNIQUE, device_name TEXT NOT NULL,
      device_type TEXT NOT NULL CHECK (device_type IN ('LIGHT','FAN')),
      mqtt_topic TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OFF' CHECK (status IN ('ON','OFF')),
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (node_id) REFERENCES nodes(node_id)
    );
    CREATE TABLE IF NOT EXISTS device_history (
      history_id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL, user_id INTEGER,
      action_type TEXT NOT NULL CHECK (action_type IN ('ON','OFF')),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SUCCESS','FAILED')),
      action_time TEXT NOT NULL,
      FOREIGN KEY (device_id) REFERENCES devices(device_id),
      FOREIGN KEY (user_id) REFERENCES users(user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_device_history_time ON device_history(action_time);
  `)
  migrateSensorDataForRandomMetric()

  const userColumns = db.prepare('PRAGMA table_info(users)').all()
  if (!userColumns.some((column) => column.name === 'password_hash')) db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT')
  if (!userColumns.some((column) => column.name === 'postman_url')) db.exec('ALTER TABLE users ADD COLUMN postman_url TEXT')
  if (!userColumns.some((column) => column.name === 'pdf_url')) db.exec('ALTER TABLE users ADD COLUMN pdf_url TEXT')

  const seed = db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO users (username, full_name, student_code, class_name, mail, github_url, figma_url, postman_url, pdf_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run('student', 'Vũ Thanh Toàn', 'B23DCAT298', 'D23CQAT03-B', '', '', '', '', '')
    db.prepare(`INSERT OR IGNORE INTO nodes (node_name, location, status) VALUES (?, ?, ?)`)
      .run('node01', 'IoT Monitoring', 'OFFLINE')
    const node = db.prepare('SELECT node_id FROM nodes WHERE node_name = ?').get('node01')
    const insertSensor = db.prepare(`INSERT OR IGNORE INTO sensors (node_id, sensor_code, sensor_name, sensor_type, mqtt_topic)
      VALUES (?, ?, ?, ?, ?)`)
    insertSensor.run(node.node_id, 'DHT11_01', 'DHT11', 'DHT11', 'iot/node01/sensors')
    insertSensor.run(node.node_id, 'LDR_01', 'LDR', 'LDR', 'iot/node01/sensors')
    insertSensor.run(node.node_id, 'RANDOM_01', 'Random Sensor', 'VIRTUAL', 'backend/random-sensor')

    const insertDevice = db.prepare(`INSERT OR IGNORE INTO devices (node_id, device_code, device_name, device_type, mqtt_topic, status)
      VALUES (?, ?, ?, ?, ?, 'OFF')`)
    insertDevice.run(node.node_id, 'DEV01', 'Đèn 1', 'LIGHT', 'iot/node01/light1/action')
    insertDevice.run(node.node_id, 'DEV02', 'Quạt', 'FAN', 'iot/node01/fan/action')
    insertDevice.run(node.node_id, 'DEV03', 'Đèn 2', 'LIGHT', 'iot/node01/light2/action')
    insertDevice.run(node.node_id, 'DEV04', 'Đèn 3', 'LIGHT', 'iot/node01/light3/action')
    // Cập nhật bản ghi database từ phiên bản cũ: Đèn/Quạt -> Đèn 1/Đèn 2, rồi thêm Đèn 3.
    db.prepare("UPDATE devices SET device_name = 'Đèn 1', device_type = 'LIGHT', mqtt_topic = 'iot/node01/light1/action' WHERE device_code = 'DEV01'").run()
    db.prepare("UPDATE devices SET device_name = 'Quạt', device_type = 'FAN', mqtt_topic = 'iot/node01/fan/action' WHERE device_code = 'DEV02'").run()
    db.prepare("UPDATE devices SET device_name = 'Đèn 2', device_type = 'LIGHT', mqtt_topic = 'iot/node01/light2/action' WHERE device_code = 'DEV03'").run()
    db.prepare("UPDATE devices SET device_name = 'Đèn 3', device_type = 'LIGHT', mqtt_topic = 'iot/node01/light3/action' WHERE device_code = 'DEV04'").run()
  })
  seed()

  const randomSensor = db.prepare("SELECT sensor_id FROM sensors WHERE sensor_code = 'RANDOM_01'").get()
  const hasRandomSample = db.prepare("SELECT 1 FROM sensor_data WHERE metric_type = 'random' LIMIT 1").get()
  if (!hasRandomSample) {
    db.prepare("INSERT INTO sensor_data (sensor_id, metric_type, value, unit, recorded_at) VALUES (?, 'random', ?, '%', ?)")
      .run(randomSensor.sensor_id, Math.floor(Math.random() * 101), localDateTime())
  }

  const defaultPassword = process.env.DEFAULT_USER_PASSWORD || '123456'
  const userWithoutPassword = db.prepare("SELECT user_id FROM users WHERE username = 'student' AND password_hash IS NULL").get()
  if (userWithoutPassword) {
    db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(await hashPassword(defaultPassword), userWithoutPassword.user_id)
  }
}

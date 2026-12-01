/*
 * GIẢI THÍCH auth.js
 * Gom toàn bộ logic xác thực: bcrypt xử lý mật khẩu và JWT xử lý phiên đăng nhập.
 * File này không tạo route; server.js gọi các hàm export ở đây.
 */

import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

const JWT_SECRET = process.env.JWT_SECRET || 'iot-monitoring-development-secret-change-me'
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '2h'

if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET is not set. Using a development-only fallback secret.')
}

// Băm mật khẩu trước khi lưu; database không lưu password dạng rõ.
export async function hashPassword(password) {
  return bcrypt.hash(password, 12)
}

// So sánh password người dùng nhập với bcrypt hash trong bảng users.
export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash)
}

// Tạo JWT sau login; subject chứa user_id để API xác định người đang đăng nhập.
export function createAccessToken(user) {
  return jwt.sign(
    { username: user.username },
    JWT_SECRET,
    { subject: String(user.user_id), expiresIn: JWT_EXPIRES_IN },
  )
}

// Kiểm tra chữ ký và thời hạn JWT, sau đó trả thông tin user tối thiểu.
export function verifyAccessToken(token) {
  const payload = jwt.verify(token, JWT_SECRET)
  return {
    userId: Number(payload.sub),
    username: payload.username,
  }
}

// Middleware bảo vệ REST API bằng header Authorization: Bearer <token>.
export function authenticateToken(req, res, next) {
  const authorization = req.get('authorization') || ''
  const [scheme, token] = authorization.split(' ')

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication token is required.' })
  }

  try {
    req.user = verifyAccessToken(token)
    next()
  } catch {
    res.status(401).json({ error: 'Authentication token is invalid or expired.' })
  }
}


/* Tạo Socket.IO client và gửi JWT trong handshake để Backend xác thực kết nối realtime. */

import { io } from 'socket.io-client'
import { getAccessToken } from './api.js'

// Tạo kết nối realtime; JWT được gửi trong handshake.auth để Backend kiểm tra.
export function createSocket() {
  return io({ auth: { token: getAccessToken() } })
}


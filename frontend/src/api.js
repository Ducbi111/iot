/* Wrapper gọi REST API: tự đọc JWT, thêm Authorization và xử lý lỗi 401. */

const AUTH_KEY = 'iot-monitoring-auth'

export function getStoredAuth() {
  try {
    return JSON.parse(sessionStorage.getItem(AUTH_KEY))
  } catch {
    return null
  }
}

export function storeAuth(auth) {
  sessionStorage.setItem(AUTH_KEY, JSON.stringify(auth))
}

export function clearStoredAuth() {
  sessionStorage.removeItem(AUTH_KEY)
}

export function getAccessToken() {
  return getStoredAuth()?.accessToken || ''
}

// Hàm HTTP dùng chung cho toàn bộ page; caller chỉ cần truyền path/body.
export async function apiRequest(path, options = {}) {
  const token = getAccessToken()
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  })

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      clearStoredAuth()
      window.dispatchEvent(new Event('auth:unauthorized'))
    }
    const message = body && typeof body === 'object' ? body.error : null
    throw new Error(message || `Request failed (${response.status})`)
  }

  return body
}

export const getJson = (path) => apiRequest(path)
export const postJson = (path, data) => apiRequest(path, {
  method: 'POST',
  body: JSON.stringify(data),
})

// Điểm vào của React: gắn App vào #root và nạp CSS toàn cục.

// Điểm khởi chạy React: gắn component App vào div#root (chạy 1 lần khi mở web)
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './style.css' // Nạp CSS toàn cục

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

/* Component dùng lại cho các nút phân trang của bảng dữ liệu. */

import { getPageItems } from '../pagination.js'

export default function Pagination({ page, totalPages, onPageChange, label }) {
  const pageItems = getPageItems(page, totalPages)

  return (
    <nav className="pagination" aria-label={label}>
      <button className="btn btn-page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        &laquo; Trước
      </button>
      {pageItems.map((item) => typeof item === 'number' ? (
        <button
          key={item}
          className={'btn btn-page' + (item === page ? ' active' : '')}
          aria-current={item === page ? 'page' : undefined}
          onClick={() => onPageChange(item)}
        >
          {item}
        </button>
      ) : (
        <span key={item} className="pagination-ellipsis" aria-hidden="true">…</span>
      ))}
      <button className="btn btn-page" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
        Sau &raquo;
      </button>
    </nav>
  )
}


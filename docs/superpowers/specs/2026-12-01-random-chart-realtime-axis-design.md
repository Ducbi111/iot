# Thiết kế: Biểu đồ "Ánh sáng & Random" dùng trục thời gian thật

Ngày: 2026-12-01
Phạm vi: Frontend — `frontend/src/pages/Dashboard.jsx` (chỉ biểu đồ 2 "Ánh sáng & Random")

## Mục đích / vì sao

Đường Random (và Ánh sáng) trên dashboard phải hiển thị liền mạch, đều đặn; điểm
đã sinh không được tự nhảy khi nguồn dữ liệu kia cập nhật. Đây là dashboard demo,
người xem cần thấy cảm biến Random (ảo, nhịp cố định ~5s) chạy đều.

## Nguyên nhân gốc (đã xác định)

Biểu đồ 2 trộn hai series **Ánh sáng** và **Random** lên **một trục `CategoryScale`
dùng chung**, với nhãn = hợp (union) các mốc thời gian của cả hai nguồn
(`Dashboard.jsx:101-134`). Hệ quả:

1. **Đoạn thẳng chết:** tại mốc chỉ-có-Ánh-sáng, Random bị gán `null`; `spanGaps: true`
   nối các `null` liên tiếp thành một đoạn thẳng.
2. **Mốc Random tự nhảy:** vị trí mỗi điểm Random = index của nó trong mảng `keys`
   gộp. Backend phát đồng thời `chart:update` + `random-sensor:update` mỗi lần có
   dữ liệu (`server.js:98-102`), nên khi Ánh sáng thêm/bớt mốc, index của các điểm
   Random cũ đổi theo → điểm cũ dịch ngang dù giá trị không đổi. `animation: false`
   khiến nó nhảy giật.

Chuỗi Random tại nguồn KHÔNG có điểm trống (`value REAL NOT NULL`, chỉ chèn 0–100):
mọi khuyết tật đều do bước gộp ở frontend tạo ra.

## Goals

- Mỗi đường vẽ theo đúng timestamp của chính nó, liên tục, không chèn `null`.
- Điểm đã sinh giữ nguyên vị trí khi series kia cập nhật.
- Giữ nguyên bố cục hiện tại: 1 biểu đồ gộp, 2 trục y (ADC trái, % phải).

## Non-goals / Anti-goals

- Không đổi backend, không đổi schema DB.
- Không đụng biểu đồ "Nhiệt độ & Độ ẩm".
- Không thêm cảm biến/tính năng/thư viện mới.
- Không tách Random ra biểu đồ riêng (đó là Hướng A đã loại).

## Ràng buộc

- Chỉ sửa `frontend/src/pages/Dashboard.jsx`.
- Không thêm dependency (không dùng `TimeScale` vì cần date-adapter).

## Các hướng đã cân nhắc (Approaches)

- **Hướng A — Tách Random ra biểu đồ riêng.** Đơn giản, chắc chắn đều, nhưng đổi bố
  cục thành 3 biểu đồ. → Loại vì muốn giữ bố cục gộp.
- **Hướng B — Giữ chart gộp, đổi trục X sang thời gian thật (ĐƯỢC CHỌN).** Mỗi điểm
  là `{x: epoch_ms, y: value}` trên `LinearScale`; mỗi đường vẽ theo mốc thật của nó
  → liền mạch, không null, không nhảy. Sửa đúng gốc rễ cho cả hai triệu chứng.
- **Chỉ chỉnh `spanGaps`.** → Loại: tắt `spanGaps` thì thành đứt hẳn, vẫn không đều.

## Quyết định thiết kế (các call của Claude)

1. Trục X: `CategoryScale` → **`LinearScale`**; mỗi điểm `{ x: epoch_ms, y: value }`.
   `LinearScale` đã được `ChartJS.register` sẵn → không thêm thư viện.
2. Nhãn trục X: định dạng `HH:MM:SS` qua `ticks.callback` (chuyển ms → giờ địa phương).
3. Hai dataset dùng điểm riêng theo thời gian thật; bỏ việc gộp `keys` và bỏ
   `spanGaps` (không còn `null`). Tooltip vẫn gộp theo trục (`interaction.mode: 'index'`).
4. **Dữ liệu Ánh sáng cũ khi tắt ESP8266 — chọn (i):** khóa khung nhìn trục X theo
   khoảng thời gian của **series Random** (series luôn chạy). Đặt `x.min`/`x.max` theo
   min/max timestamp của Random; điểm Ánh sáng nằm ngoài khoảng này không hiển thị.
   Khi Random rỗng thì để trục tự trải.

## Còn lại cho khâu code

- Viết lại `lightRandomData` (useMemo) để trả về datasets dạng `{x, y}` từ
  `chart.recordedAt/light` và `randomChart.recordedAt/values`, chuyển `recorded_at`
  ("YYYY-MM-DD HH:MM:SS", giờ địa phương) → epoch ms.
- Viết lại `lightRandomOptions`: `x` là `linear` + `min`/`max` theo Random + `ticks.callback`
  format giờ; giữ `yLight`/`yRandom` như cũ.
- Không file nào khác thay đổi.

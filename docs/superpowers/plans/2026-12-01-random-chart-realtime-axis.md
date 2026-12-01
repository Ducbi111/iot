# Random Chart Real-Time Axis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biểu đồ "Ánh sáng & Random" vẽ mỗi đường theo timestamp thật nên đường Random hiển thị đều đặn, liền mạch và điểm cũ không tự nhảy.

**Architecture:** Tách logic dựng dữ liệu biểu đồ thành helper thuần (không phụ thuộc React/Chart.js) để unit-test bằng `node:test`. `Dashboard.jsx` chuyển trục X của biểu đồ 2 từ `CategoryScale` (index) sang `LinearScale` (epoch ms), mỗi điểm là `{x, y}`; không còn gộp union-keys, không còn `null`, không còn `spanGaps`. Khung nhìn trục X khóa theo khoảng thời gian của series Random (quyết định (i)).

**Tech Stack:** React, react-chartjs-2, Chart.js (`LinearScale` đã register sẵn), Node ESM, `node:test` (built-in, không thêm dependency).

**Spec:** `docs/superpowers/specs/2026-12-01-random-chart-realtime-axis-design.md`

## Global Constraints

- Chỉ sửa frontend; không đụng backend hay schema DB.
- Không thêm dependency runtime hay devDependency (dùng `node:test` built-in của Node).
- Không đụng biểu đồ "Nhiệt độ & Độ ẩm".
- Định dạng `recorded_at` từ backend: `"YYYY-MM-DD HH:MM:SS"`, **giờ địa phương** (xem `localDateTime` trong `backend/src/db.js:17-20`) → parse theo local time, không coi là UTC.
- Trục y giữ nguyên: `yLight` `min:0, suggestedMax:1023` (ADC trái); `yRandom` `min:0, max:100` (% phải, `grid.drawOnChartArea:false`).
- Quyết định (i): `x.min`/`x.max` lấy theo min/max timestamp của series Random; điểm Ánh sáng ngoài khoảng này bị ẩn. Nếu Random rỗng → trục tự trải, không ẩn Ánh sáng.

## Review Focus

- **Random rỗng** (DB mới, chưa có mẫu random): không crash; `xMin/xMax` = `null` → trục tự trải — pinned in Task 1 Step 1 (`test_empty_random_lets_axis_autoscale`).
- **Ánh sáng rỗng** (không chạy ESP8266): chỉ vẽ Random, không điểm lạ — pinned in Task 1 Step 1 (`test_empty_light_only_random`).
- **Ánh sáng toàn mốc cũ ngoài cửa sổ Random** (dữ liệu stale): mọi điểm Ánh sáng bị ẩn, Random vẫn đều — pinned in Task 1 Step 1 (`test_light_outside_random_range_hidden`).
- **Hai mốc trùng giây** (random/light cùng `recorded_at`): cả hai điểm được giữ, không bị dedup mất như logic cũ — pinned in Task 1 Step 1 (`test_same_second_points_both_kept`).
- **`recorded_at` lỗi hoặc value không hữu hạn**: điểm đó bị bỏ, không tạo `{x:NaN}` — pinned in Task 1 Step 1 (`test_invalid_input_skipped`).

---

### Task 1: Helper thuần dựng dữ liệu biểu đồ Ánh sáng & Random

**Files:**
- Create: `frontend/src/lightRandomChart.js`
- Test: `frontend/src/lightRandomChart.test.js`

**Interfaces:**
- Produces:
  - `parseLocalTimestamp(value: string) => number | null` — parse `"YYYY-MM-DD HH:MM:SS"` theo giờ địa phương thành epoch ms; chuỗi rỗng/sai định dạng → `null`.
  - `formatClockTick(ms: number) => string` — epoch ms → `"HH:MM:SS"` (zero-pad, giờ địa phương).
  - `buildLightRandomChart(chart, randomChart) => { lightData: {x:number,y:number}[], randomData: {x:number,y:number}[], xMin: number | null, xMax: number | null }` — `chart` có `recordedAt[]`+`light[]`; `randomChart` có `recordedAt[]`+`values[]`. Mỗi mảng điểm chỉ gồm điểm có timestamp hợp lệ và value hữu hạn, sắp xếp tăng theo `x`. `xMin/xMax` = min/max `x` của `randomData` (hoặc `null` khi `randomData` rỗng). Khi `xMin/xMax` khác `null`, `lightData` chỉ giữ điểm có `xMin <= x <= xMax`.

- [ ] **Step 1: Viết test thất bại** trong `frontend/src/lightRandomChart.test.js` (dùng `node:test` + `node:assert/strict`), gồm các test:

```js
// test_parse_local_timestamp
assert.equal(parseLocalTimestamp('2026-12-01 09:05:07'),
  new Date(2026, 11, 1, 9, 5, 7).getTime())
assert.equal(parseLocalTimestamp(''), null)
assert.equal(parseLocalTimestamp('not-a-date'), null)

// test_format_clock_tick
assert.equal(formatClockTick(new Date(2026, 11, 1, 9, 5, 7).getTime()), '09:05:07')

// test_random_points_sorted_no_nulls
const r = buildLightRandomChart(
  { recordedAt: [], light: [] },
  { recordedAt: ['2026-12-01 09:00:10', '2026-12-01 09:00:05'], values: [40, 30] })
assert.deepEqual(r.randomData.map(p => p.y), [30, 40]) // sắp theo thời gian
assert.ok(r.randomData.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))

// test_empty_light_only_random
assert.equal(r.lightData.length, 0)
assert.equal(r.xMin, new Date(2026, 11, 1, 9, 0, 5).getTime())
assert.equal(r.xMax, new Date(2026, 11, 1, 9, 0, 10).getTime())

// test_empty_random_lets_axis_autoscale
const e = buildLightRandomChart({ recordedAt: ['2026-12-01 09:00:05'], light: [500] },
  { recordedAt: [], values: [] })
assert.equal(e.xMin, null)
assert.equal(e.xMax, null)
assert.equal(e.lightData.length, 1) // random rỗng -> không ẩn light

// test_light_outside_random_range_hidden
const s = buildLightRandomChart(
  { recordedAt: ['2026-11-01 08:00:00', '2026-12-01 09:00:07'], light: [100, 500] },
  { recordedAt: ['2026-12-01 09:00:05', '2026-12-01 09:00:10'], values: [30, 40] })
assert.equal(s.lightData.length, 1) // chỉ điểm 09:00:07 nằm trong [09:00:05, 09:00:10]
assert.equal(s.lightData[0].y, 500)

// test_same_second_points_both_kept
const d = buildLightRandomChart({ recordedAt: [], light: [] },
  { recordedAt: ['2026-12-01 09:00:05', '2026-12-01 09:00:05'], values: [30, 70] })
assert.equal(d.randomData.length, 2)

// test_invalid_input_skipped
const bad = buildLightRandomChart({ recordedAt: [], light: [] },
  { recordedAt: ['bad', '2026-12-01 09:00:05'], values: [50, null] })
assert.equal(bad.randomData.length, 0) // 'bad' sai timestamp, điểm kia value null
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `cd frontend && node --test src/lightRandomChart.test.js`
Expected: FAIL ("... is not a function" / import lỗi vì chưa tạo module).

- [ ] **Step 3: Hiện thực `frontend/src/lightRandomChart.js`** với 3 hàm theo Interfaces.
  - `parseLocalTimestamp`: match regex `^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$`; không khớp → `null`; khớp → `new Date(y, mo-1, d, h, mi, s).getTime()`.
  - `formatClockTick`: dựng từ `new Date(ms)` với `getHours/getMinutes/getSeconds`, zero-pad 2 chữ số.
  - `buildLightRandomChart`: map từng nguồn qua `parseLocalTimestamp` + `Number.isFinite(Number(value))` thành `{x,y}`, bỏ điểm không hợp lệ, `sort((a,b)=>a.x-b.x)`; tính `xMin/xMax` từ `randomData`; lọc `lightData` theo `[xMin,xMax]` khi có range.

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `cd frontend && node --test src/lightRandomChart.test.js`
Expected: PASS (tất cả test trên).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lightRandomChart.js frontend/src/lightRandomChart.test.js
git commit -m "feat: add pure helper for light/random chart points on real time axis"
```

---

### Task 2: Nối Dashboard dùng trục thời gian thật

**Files:**
- Modify: `frontend/src/pages/Dashboard.jsx` (vùng `lightRandomData` dòng ~101-134 và `lightRandomOptions` dòng ~136-147; import mới ở đầu file)

**Interfaces:**
- Consumes (từ Task 1): `buildLightRandomChart`, `formatClockTick`.

- [ ] **Step 1: Thay `lightRandomData` useMemo**: import `{ buildLightRandomChart, formatClockTick }` từ `../lightRandomChart.js`. Gọi `buildLightRandomChart(chart, randomChart)`; trả về `{ datasets: [...] }` trong đó:
  - dataset Ánh sáng: `data: result.lightData`, giữ nguyên style cũ (`borderColor:'#f39c12'`, `yAxisID:'yLight'`, `tension:0.2`, `pointRadius:4`), **bỏ** `spanGaps`.
  - dataset Random: `data: result.randomData`, giữ style cũ (`borderColor:'#8b5cf6'`, `yAxisID:'yRandom'`, `tension:0.25`, `pointRadius:4`), **bỏ** `spanGaps`.
  - Lưu `result.xMin`/`result.xMax` để options dùng (ví dụ cùng một `useMemo` trả thêm `xMin/xMax`, hoặc tính `buildLightRandomChart` một lần ở thân component).

- [ ] **Step 2: Thay `lightRandomOptions`**: trục `x` thành `{ type: 'linear', min: xMin ?? undefined, max: xMax ?? undefined, title: { display: true, text: 'Thời gian' }, ticks: { callback: (v) => formatClockTick(v) } }`. Thêm `plugins.tooltip.callbacks.title = (items) => formatClockTick(items[0].parsed.x)`. Giữ nguyên `yLight`, `yRandom`, `interaction.mode:'index'`, `animation:false`. `options` phụ thuộc `xMin/xMax` trong mảng deps `useMemo`.

- [ ] **Step 3: Verify build** (bắt lỗi cú pháp/import/axis):

Run: `cd frontend && npm run build`
Expected: Build thành công, không lỗi.

- [ ] **Step 4: Kiểm tra bằng mắt trên app** (không tự động hoá được phần hình ảnh):

Chạy backend (`RANDOM_SENSOR_INTERVAL_MS=5000`) + frontend, mở Dashboard. Xác nhận:
  - Đường Random vẽ liền mạch, cách đều ~5s, **không còn đoạn thẳng chết**.
  - Khi dữ liệu Ánh sáng cập nhật, các điểm Random cũ **không nhảy ngang**.
  - Không chạy ESP8266 mà DB còn light cũ: Random vẫn đều, không bị nén về phải.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/Dashboard.jsx
git commit -m "feat: plot light/random chart on real time axis so random is even and stable"
```

---

## Self-Review

1. **Spec coverage:** Goals (mỗi đường theo timestamp thật; điểm cũ không nhảy; giữ bố cục 2 trục y) → Task 2. Quyết định (1)(2)(3) trục linear/{x,y}/bỏ spanGaps → Task 2 Step 1-2. Quyết định (4)/(i) khóa khung theo Random → Task 1 `buildLightRandomChart` + Task 2 Step 2 (`x.min/max`). Không thêm dependency → dùng `node:test`. ✔
2. **Step scan:** Mỗi code step có chữ ký/giá trị cụ thể; test step có assertion rõ; verify step có lệnh + kết quả mong đợi. ✔
3. **Type consistency:** `buildLightRandomChart` trả `{lightData, randomData, xMin, xMax}` — dùng nhất quán ở Task 2. `formatClockTick(ms)` dùng ở ticks và tooltip. ✔
4. **Review Focus:** 5 lớp input đều có test trong Task 1. ✔
5. **Proportion:** Plan gọn, phần lớn là assertion test (quyết định giá trị), không chép thân hàm. ✔

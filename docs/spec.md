# Spec – API phí gửi xe (bãi xe KDN Tower)

> Mỗi mốc một mục. Chỉ ghi điều đã chốt. Quy tắc chi tiết (R…) ở `docs/business-rules.md`.
> Ticket ghi "theo đề" nghĩa là theo `docs/spec.md` + `docs/business-rules.md`.

## Bối cảnh

Tòa nhà KDN Tower có bãi gửi xe cho nhân viên và khách, nhận **xe máy** và **ô tô**.
Ban quản lý cần API tính phí để gắn vào app mobile và cổng thanh toán KPay.
Chỉ làm API (Node.js + TypeScript + Express). Dữ liệu để trong bộ nhớ, không có database.

## M1 – Tính phí gửi xe

- API: `POST /parking/fee`
- Request: `{ "vehicle": "motorbike" | "car", "checkIn": "2026-12-01T08:00:00+07:00", "checkOut": "2026-12-01T13:30:00+07:00" }`
- Response 200: `{ "fee": 65000 }` (số nguyên, đồng)
- Mã lỗi (400 `{ "error": "<MÃ>" }`):
  - `INVALID_VEHICLE` khi `vehicle` không phải `motorbike`/`car` (kể cả thiếu). Ưu tiên hơn `INVALID_TIME`.
  - `INVALID_TIME` khi thời gian thiếu, sai định dạng, không có múi giờ, hoặc `checkOut ≤ checkIn`.
- Quy tắc áp dụng: R1, R2, R3, R4, R5, R6
- Kiểu dữ liệu: `ParkingFeeRequest`, `ParkingFeeResponse`, `ParkingFeeErrorCode` trong `contracts/api.ts` (khi file đã có).

## M2 – Webhook thanh toán KPay

- API: `POST /parking/payments/webhook` (cổng KPay gọi vào sau khi khách trả tiền)
- Header: `X-Signature` = hex chữ thường của HMAC-SHA256(raw body, `PAYMENT_WEBHOOK_SECRET`)
- Request: kiểu `PaymentWebhookRequest` trong `contracts/api.ts`, **snake_case**:
  `{ "payment_id": "pay_001", "ticket_id": "T-0001", "amount": 215000, "status": "SUCCESS", "paid_at": "2026-12-02T14:00:00+07:00" }`
- Response 200: kiểu `PaymentWebhookResponse`: `{ "received": true, "duplicate": false }`
- Mã lỗi:
  - `401 { "error": "INVALID_SIGNATURE" }`: thiếu/sai chữ ký, hoặc server chưa có secret. Kiểm **trước** body.
  - `400 { "error": "INVALID_PAYLOAD" }`: body sai kiểu (R8).
- Secret: đọc `process.env.PAYMENT_WEBHOOK_SECRET` lúc xử lý request. Ở máy dev secret nằm trong `.env` (không commit, Claude không đọc). Test tự đặt secret giả.
- Quy tắc áp dụng: R7, R8, R9, R10
- Dùng nguyên các kiểu trong `contracts/api.ts`. **Không sửa `contracts/`.**

## M3 – Tính tiền khi xe ra, có mã giảm giá

- API: `POST /parking/checkout` (giữ nguyên `POST /parking/fee` của M1)
- Request: `{ "vehicle", "checkIn", "checkOut", "voucher"? }`, `voucher` tùy chọn
- Response 200: `{ "originalFee": 65000, "discount": 9000, "fee": 56000 }`
- Mã lỗi (400), theo thứ tự kiểm: `INVALID_VEHICLE` → `INVALID_TIME` → `INVALID_VOUCHER` → `VOUCHER_EXPIRED` → `VOUCHER_NOT_APPLICABLE`
- Mã giảm giá: `GIAM15` (R13), `OTO25K` (R14). Hết hạn sau 23:59:59 31/12/2026 giờ Việt Nam, xét theo `checkOut` (R15).
- Quy tắc áp dụng: R11, R12, R13, R14, R15, R16 (và R1–R6 cho phí gốc)

## M4 – Giờ cao điểm

- API: `GET /parking/stats/peak?hour=<0-23>`, file `src/stats/peak.ts`
- Response 200: `{ "hour": 7, "peak": true }`
- Mã lỗi: `400 { "error": "INVALID_HOUR" }` khi `hour` thiếu, không phải số nguyên, hoặc ngoài 0–23
- Quy tắc áp dụng: R17

## M5 – Mất vé

- API: `POST /parking/checkout` (của M3), thêm trường tùy chọn `lostTicket: boolean`
- Request: `{ "vehicle", "checkIn", "checkOut", "voucher"?, "lostTicket"? }`
- Response 200: giữ dạng M3 `{ "originalFee": 265000, "discount": 9000, "fee": 256000 }`
- Mã lỗi mới: `400 { "error": "INVALID_LOST_TICKET" }` khi `lostTicket` không phải boolean
- Quy tắc áp dụng: R18, R19, R20 (và R11–R15 cho phần còn lại)

#### Bảng ví dụ nghiệm thu M5

| # | Quy tắc | vehicle | checkIn | checkOut | voucher | lostTicket | Kết quả đúng |
|---|---|---|---|---|---|---|---|
| 1 | R19 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `true` | 200 `{ originalFee: 265000, discount: 0, fee: 265000 }` |
| 2 | R19, R13 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | `GIAM15` | `true` | 200 `{ originalFee: 265000, discount: 9000, fee: 256000 }` |
| 3 | R19, R13, R4 | car | 2026-12-01T08:00:00+07:00 | 2026-12-02T14:00:00+07:00 | `GIAM15` | `true` | 200 `{ originalFee: 415000, discount: 30000, fee: 385000 }` |
| 4 | R19, R14 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T08:16:00+07:00 | `OTO25K` | `true` | 200 `{ originalFee: 225000, discount: 25000, fee: 200000 }` |
| 5 | R19, R14, R1 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T08:15:00+07:00 | `OTO25K` | `true` | 200 `{ originalFee: 200000, discount: 0, fee: 200000 }` |
| 6 | R19, R2 | motorbike | 2026-12-01T08:00:00+07:00 | 2026-12-01T20:00:00+07:00 | (không gửi) | `true` | 200 `{ originalFee: 205000, discount: 0, fee: 205000 }` |
| 7 | R18 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `false` | 200 `{ originalFee: 65000, discount: 0, fee: 65000 }` |
| 8 | R18 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `"true"` | 400 `{ error: "INVALID_LOST_TICKET" }` |
| 9 | R18 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `1` | 400 `{ error: "INVALID_LOST_TICKET" }` |
| 10 | R20 | truck | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `"x"` | 400 `{ error: "INVALID_VEHICLE" }` |
| 11 | R20 | car | 2026-12-01T08:00:00+07:00 | abc | (không gửi) | `"x"` | 400 `{ error: "INVALID_TIME" }` |
| 12 | R20 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | `GIAM50` | `"x"` | 400 `{ error: "INVALID_LOST_TICKET" }` |
| 13 | R19, R14 | motorbike | 2026-12-01T08:00:00+07:00 | 2026-12-01T20:00:00+07:00 | `OTO25K` | `true` | 400 `{ error: "VOUCHER_NOT_APPLICABLE" }` |
| 14 | R19, R15 | car | 2026-12-31T20:00:00+07:00 | 2027-01-01T08:00:00+07:00 | `GIAM15` | `true` | 400 `{ error: "VOUCHER_EXPIRED" }` |
| 15 | R18 | car | 2026-12-01T08:00:00+07:00 | 2026-12-01T13:30:00+07:00 | (không gửi) | `null` | 400 `{ error: "INVALID_LOST_TICKET" }` |

## M6 – Báo cáo doanh thu theo ngày

- API: `GET /parking/reports/daily?date=2026-12-02`
- Response 200: `{ "date": "2026-12-02", "total": 270000, "count": 4 }`
- Mã lỗi: `400 { "error": "INVALID_DATE" }` khi `date` thiếu, sai dạng `YYYY-MM-DD`, hoặc không phải ngày có thật
- Nguồn dữ liệu: các webhook M2 đã ghi nhận trong cùng `createApp()`
- Quy tắc áp dụng: R21, R22, R23 (và R5, R9)

#### Bảng ví dụ nghiệm thu M6

**Bộ webhook S** – gửi lần lượt vào **cùng một app**, ký đúng bằng secret test của M2 (trừ khi ghi khác):

| Mã | payment_id | status | amount | paid_at | Giờ Việt Nam |
|---|---|---|---|---|---|
| A | pay_A | SUCCESS | 215000 | 2026-12-02T14:00:00+07:00 | 02/12 14:00 |
| B | pay_B | FAILED | 50000 | 2026-12-02T15:00:00+07:00 | 02/12 15:00 |
| C | pay_C | SUCCESS | 30000 | 2026-12-01T17:30:00Z | 02/12 00:30 |
| D | pay_D | SUCCESS | 20000 | 2026-12-02T16:59:59Z | 02/12 23:59:59 |
| E | pay_E | SUCCESS | 40000 | 2026-12-02T17:00:00Z | 03/12 00:00 |
| F | pay_A (gửi lại y hệt A) | SUCCESS | 215000 | 2026-12-02T14:00:00+07:00 | trùng, không tính |
| G | pay_G | SUCCESS | 10000 | 2026-12-01T23:00:00+07:00 | 01/12 23:00 |
| H | pay_H | SUCCESS | 5000 | 2026-12-03T01:30:00+09:00 | 02/12 23:30 |
| X | pay_X, **ký sai secret** | SUCCESS | 99999 | 2026-12-02T10:00:00+07:00 | bị 401, không tính |

`ticket_id` của mọi webhook là `T-0001`.

| # | Quy tắc | Tình huống | Kết quả đúng |
|---|---|---|---|
| 1 | R21 | App mới, không gửi webhook, `date=2026-12-02` | 200 `{ date: "2026-12-02", total: 0, count: 0 }` |
| 2 | R21, R22, R5 | Sau bộ S, `date=2026-12-02` (A + C + D + H) | 200 `{ date: "2026-12-02", total: 270000, count: 4 }` |
| 3 | R21, R5 | Sau bộ S, `date=2026-12-03` (E) | 200 `{ date: "2026-12-03", total: 40000, count: 1 }` |
| 4 | R21, R5 | Sau bộ S, `date=2026-12-01` (G; C không tính vào 01/12) | 200 `{ date: "2026-12-01", total: 10000, count: 1 }` |
| 5 | R21 | Sau bộ S, `date=2026-12-04` | 200 `{ date: "2026-12-04", total: 0, count: 0 }` |
| 6 | R22 | Bộ S gửi vào app khác, báo cáo gọi trên **app mới**, `date=2026-12-02` | 200 `{ date: "2026-12-02", total: 0, count: 0 }` |
| 7 | R23 | Không có `date` | 400 `{ error: "INVALID_DATE" }` |
| 8 | R23 | `date=2026-12-2` | 400 `{ error: "INVALID_DATE" }` |
| 9 | R23 | `date=2026-02-30` | 400 `{ error: "INVALID_DATE" }` |
| 10 | R23 | `date=2026-13-01` | 400 `{ error: "INVALID_DATE" }` |
| 11 | R23 | `date=2026-12-02T00:00:00%2B07:00` | 400 `{ error: "INVALID_DATE" }` |
| 12 | R23 | `date=2026-12-02&date=2026-12-03` | 400 `{ error: "INVALID_DATE" }` |

## Ngoài phạm vi

- Database, đăng nhập/phân quyền, giao diện.
- Vé tháng (cần thêm biển số vào request, mà `contracts/api.ts` không có trường này; chỉ làm khi có ticket riêng và hợp đồng được đổi).
- Mã giảm giá khác `GIAM15`, `OTO25K`. Loại xe khác `motorbike`, `car`.
- Gọi API KPay ra ngoài (`KPAY_API_KEY` chưa dùng).
- Đổi tên trường hay kiểu trong `contracts/api.ts`.

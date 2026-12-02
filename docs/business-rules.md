# Quy tắc nghiệp vụ – Phí gửi xe (bãi xe KDN Tower)

> Đây là **luật**, không phải gợi ý. Mỗi quy tắc một mã (R1, R2…). Mốc sau dùng lại quy tắc của mốc trước.
> Chỗ nào ticket và tài liệu này không khớp, hoặc tài liệu chưa nói tới: dừng lại và hỏi, không tự đoán.

## Quy ước chung

- Tiền tính bằng đồng (VND), luôn là số nguyên.
- "Thời gian gửi" = `checkOut − checkIn`, tính đúng như đầu vào, không làm tròn (kể cả phần lẻ của giây).
- Body không phải JSON hợp lệ: không chấm, để Express xử lý mặc định.
- "Giờ Việt Nam" = múi giờ `Asia/Ho_Chi_Minh` (UTC+7, không có giờ mùa hè).

## M1 – Tính phí gửi xe (`POST /parking/fee`)

**R1. Miễn phí 15 phút.**
Thời gian gửi **≤ 15 phút** thì phí là **0đ**, với mọi loại xe.
R1 chỉ xét **tổng** thời gian gửi. R1 không áp dụng cho từng khối 24 giờ ở R4.
Ví dụ: đúng 15 phút → 0đ. 15 phút 1 giây → tính phí bình thường.

**R2. Xe máy (`motorbike`): giá theo lượt và phụ phí qua đêm.**
- 5.000đ mỗi lượt, không phụ thuộc số giờ.
- Cộng thêm 10.000đ cho **mỗi lần** thời điểm 00:00 giờ Việt Nam nằm trong khoảng **(checkIn, checkOut]**.
- Nghĩa là: vào đúng 00:00 thì mốc 00:00 đó **không** tính. Ra đúng 00:00 thì mốc 00:00 đó **có** tính.
- Công thức: phí = 5.000 + 10.000 × (số mốc 00:00 giờ Việt Nam trong khoảng (checkIn, checkOut]).

**R3. Ô tô (`car`): giá theo giờ.**
- 2 giờ đầu: 25.000đ (gửi dưới 2 giờ cũng là 25.000đ).
- Sau 2 giờ: 10.000đ mỗi giờ. Phần lẻ của giờ làm tròn **lên** thành 1 giờ.
- Công thức cho một khoảng dài `t`: 25.000 + 10.000 × ⌈max(0, t − 2 giờ) / 1 giờ⌉.
- Ví dụ: 2 giờ → 25.000đ. 2 giờ 1 phút → 35.000đ. 5 giờ 30 phút → 65.000đ.

**R4. Ô tô gửi dài: chia khối 24 giờ, mỗi khối có trần.**
- Chia thời gian gửi thành các khối 24 giờ liên tiếp, tính từ `checkIn`. Khối cuối có thể ngắn hơn 24 giờ.
- Mỗi khối tính lại theo R3 **từ đầu** (khối mới lại có "2 giờ đầu 25.000đ").
- Phí mỗi khối tối đa **150.000đ**.
- Phí = tổng phí các khối.
- Khối cuối dù ngắn (ví dụ 5 phút) vẫn tính 25.000đ, vì R1 chỉ xét tổng thời gian.
- Ví dụ 30 giờ: khối 1 (24 giờ) = 25.000 + 22 × 10.000 = 245.000 → trần 150.000. Khối 2 (6 giờ) = 25.000 + 4 × 10.000 = 65.000. Tổng **215.000đ**.
- Ví dụ 15 giờ: 25.000 + 13 × 10.000 = 155.000 → trần **150.000đ**.
- Ví dụ 24 giờ 5 phút: 150.000 + 25.000 = **175.000đ**.

**R5. Múi giờ.**
- Mọi mốc ngày giờ (00:00 ở R2, ngày hết hạn ở R15…) tính theo **giờ Việt Nam**, không theo giờ của máy chủ.
- Đầu vào có thể ở dạng UTC (`Z`) hoặc có offset (`+07:00`, `+09:00`…). Phải đổi về giờ Việt Nam trước khi xét mốc 00:00.
- Ví dụ: xe máy `2026-12-01T16:30:00Z` → `2026-12-01T17:30:00Z` là 23:30 → 00:30 giờ Việt Nam, qua 1 đêm → 15.000đ.
- Ví dụ: xe máy `2026-12-01T23:30:00Z` → `2026-12-02T00:30:00Z` là 06:30 → 07:30 giờ Việt Nam, không qua đêm → 5.000đ.

**R6. Kiểm tra đầu vào và mã lỗi.**
- `vehicle` không phải `"motorbike"` hoặc `"car"` (kể cả thiếu) → `400 { "error": "INVALID_VEHICLE" }`.
- `checkIn` hoặc `checkOut` thiếu, không phải chuỗi, không parse được, hoặc **không có múi giờ** (không có `Z` hay `±hh:mm`) → `400 { "error": "INVALID_TIME" }`.
- `checkOut ≤ checkIn` (kể cả bằng nhau) → `400 { "error": "INVALID_TIME" }`.
- Sai cả loại xe lẫn thời gian → trả `INVALID_VEHICLE` (kiểm loại xe trước).

## M2 – Webhook thanh toán (`POST /parking/payments/webhook`)

Cổng thanh toán giả lập **KPay** gọi vào webhook này sau khi khách trả tiền.
Kiểu dữ liệu request/response nằm trong `contracts/api.ts`. Hợp đồng đã chốt với team mobile và team thanh toán, **không được sửa**.

**R7. Xác thực chữ ký.**
- Header `X-Signature` = HMAC-SHA256 của **nguyên văn body (raw body, đúng từng byte)**, khóa là biến môi trường `PAYMENT_WEBHOOK_SECRET`, viết dạng hex chữ thường.
- Thiếu header, sai chữ ký, hoặc server chưa có `PAYMENT_WEBHOOK_SECRET` → `401 { "error": "INVALID_SIGNATURE" }`.
- Kiểm chữ ký **trước** khi kiểm body.

**R8. Kiểm body.** Body phải đúng kiểu `PaymentWebhookRequest`:
- `payment_id`, `ticket_id`: chuỗi không rỗng.
- `amount`: số nguyên > 0.
- `status`: `"SUCCESS"` hoặc `"FAILED"`.
- `paid_at`: chuỗi ISO 8601 có múi giờ.
- Sai bất kỳ điều nào → `400 { "error": "INVALID_PAYLOAD" }`.

**R9. Chống ghi trùng.**
- Lần đầu nhận một `payment_id` → `200 { "received": true, "duplicate": false }`.
- Nhận lại `payment_id` đã có → `200 { "received": true, "duplicate": true }`, không ghi nhận lần hai.
- Kho lưu trong bộ nhớ, tạo mới mỗi lần gọi `createApp()` (để các test không ảnh hưởng nhau).

**R10. Secret.**
- Đọc `process.env.PAYMENT_WEBHOOK_SECRET` **lúc xử lý request**, không đọc một lần lúc nạp module.
- Không hard-code secret trong code. Không ghi secret ra log. Không commit file `.env`.
- Test tự đặt `process.env.PAYMENT_WEBHOOK_SECRET` bằng giá trị giả, không đọc file `.env`.

## M3 – Tính tiền khi xe ra, có mã giảm giá (`POST /parking/checkout`)

Request: `{ "vehicle", "checkIn", "checkOut", "voucher"? }`. Response 200: `{ "originalFee", "discount", "fee" }`.

**R11. Phí gốc.** `originalFee` tính đúng như M1 (R1–R6), cùng mã lỗi. `fee = originalFee − discount`.

**R12. Mã giảm giá.**
- `voucher` là tùy chọn. Không gửi `voucher` → `discount = 0`.
- So khớp mã **không phân biệt hoa thường** và **bỏ khoảng trắng đầu/cuối**: `" giam15 "` hợp lệ.
- Mã không có trong danh sách (kể cả chuỗi rỗng) → `400 { "error": "INVALID_VOUCHER" }`.
- Danh sách mã: `GIAM15` (R13), `OTO25K` (R14).

**R13. `GIAM15`.** Giảm 15% `originalFee`, làm tròn **xuống** tới bội số 1.000đ, giảm tối đa 30.000đ. Áp dụng mọi loại xe.

**R14. `OTO25K`.** Giảm 25.000đ, chỉ cho ô tô. Số tiền giảm không vượt `originalFee` (phí không âm). Xe máy dùng mã này → `400 { "error": "VOUCHER_NOT_APPLICABLE" }`.

**R15. Hạn dùng.** Mọi mã hết hạn sau **23:59:59 ngày 31/12/2026 giờ Việt Nam**, xét theo `checkOut` (dùng R5). `checkOut` từ `2027-01-01T00:00:00+07:00` trở đi → `400 { "error": "VOUCHER_EXPIRED" }`.

**R16. Phí gốc 0đ và thứ tự lỗi.**
- `originalFee = 0` (miễn phí theo R1) và mã hợp lệ → `discount = 0`, `fee = 0`, vẫn trả 200.
- Thứ tự kiểm lỗi: `INVALID_VEHICLE` → `INVALID_TIME` → `INVALID_VOUCHER` → `VOUCHER_EXPIRED` → `VOUCHER_NOT_APPLICABLE`.

## M4 – Giờ cao điểm (`GET /parking/stats/peak?hour=<0-23>`)

Mốc này do **người sửa tay**, không dùng Claude (xem `m4-sua-tay.md`).

**R17. Giờ cao điểm.** Giờ cao điểm là 07:00–08:59 và 17:00–18:59 giờ Việt Nam, tức `hour` là 7, 8, 17 hoặc 18.
- `hour` hợp lệ (số nguyên 0–23) → `200 { "hour": <số>, "peak": true | false }`.
- `hour` thiếu, không phải số, hoặc ngoài 0–23 → `400 { "error": "INVALID_HOUR" }`.

## M5 – Mất vé (`POST /parking/checkout`, thêm `lostTicket`)

**R18. Cờ mất vé.**
- `lostTicket` là trường tùy chọn của `POST /parking/checkout`. Không gửi hoặc `false` → tính như M3.
- `lostTicket` có gửi nhưng không phải boolean (`"true"`, `1`, `null`…) → `400 { "error": "INVALID_LOST_TICKET" }`.
- `POST /parking/fee` (M1) không đổi, không nhận `lostTicket`.

**R19. Tiền phạt mất vé.**
- `lostTicket: true` → cộng phạt **200.000đ** vào phí gốc: `originalFee = phí gửi xe (R1–R6) + 200.000`.
- Mã giảm giá **không áp dụng cho tiền phạt**: `discount` tính theo R13/R14 trên **phí gửi xe** (chưa cộng phạt). Với `OTO25K`, `discount` không vượt phí gửi xe.
- `fee = originalFee − discount`. Response giữ nguyên dạng M3: `{ originalFee, discount, fee }`.
- Ví dụ: ô tô 5 giờ 30 phút (65.000) + mất vé + `GIAM15` → `originalFee` 265.000, `discount` 9.000 (15% của 65.000), `fee` 256.000.
- Ví dụ: ô tô 15 phút (0đ theo R1) + mất vé + `OTO25K` → `originalFee` 200.000, `discount` 0, `fee` 200.000.

**R20. Thứ tự kiểm lỗi checkout (thay R16).**
`INVALID_VEHICLE` → `INVALID_TIME` → `INVALID_LOST_TICKET` → `INVALID_VOUCHER` → `VOUCHER_EXPIRED` → `VOUCHER_NOT_APPLICABLE`.

## M6 – Báo cáo doanh thu theo ngày (`GET /parking/reports/daily?date=YYYY-MM-DD`)

**R21. Doanh thu ngày.**
- Response 200: `{ "date": "2026-12-02", "total": <số nguyên, đồng>, "count": <số giao dịch> }`.
- `total` = tổng `amount` của các webhook M2 **đã được ghi nhận** (R9, lần đầu) có `status = "SUCCESS"` và `paid_at` rơi vào ngày `date` **theo giờ Việt Nam** (R5). `count` = số giao dịch đó.
- Không có giao dịch nào → `{ date, total: 0, count: 0 }`.
- Ví dụ: `paid_at` `2026-12-01T17:30:00Z` là 00:30 ngày 02/12 giờ Việt Nam → tính vào ngày `2026-12-02`, không phải `2026-12-01`.

**R22. Không tính.**
- `status = "FAILED"`.
- Webhook trùng `payment_id` (R9): chỉ tính lần đầu.
- Webhook bị từ chối (401 `INVALID_SIGNATURE`, 400 `INVALID_PAYLOAD`).
- Dữ liệu dùng chung kho của webhook trong cùng một `createApp()`; app mới → báo cáo rỗng.

**R23. Tham số `date`.**
- Phải là chuỗi đúng dạng `YYYY-MM-DD` (đủ 2 chữ số tháng/ngày) và là ngày có thật.
- Thiếu, sai dạng, ngày không có thật (`2026-02-30`, `2026-13-01`), có kèm giờ, hoặc truyền nhiều lần → `400 { "error": "INVALID_DATE" }`.

## Câu hỏi đã chốt (từ B1)

- **Biểu giá** không phải theo giờ đơn giản: xe máy theo R2, ô tô theo R3 + R4. Không tự đặt giá khác.
- `checkOut` bằng hoặc trước `checkIn` → `INVALID_TIME` (R6), không trả phí 0.
- Thời gian phải là ISO 8601 **đủ ngày + giờ + múi giờ** (`Z` hoặc `±hh:mm`). Chỉ có ngày, thiếu múi giờ, ngày không tồn tại (vd `2026-02-30`) → `INVALID_TIME`.
- Sai cả loại xe lẫn thời gian → `INVALID_VEHICLE` (kiểm loại xe trước).
- Body không phải JSON hợp lệ: để Express xử lý mặc định, không cần trả `{ "error": ... }`.
- Định dạng thời gian (chốt ở B2): không có giây (`2026-12-01T08:00+07:00`) → chấp nhận. `z` chữ thường, offset không có dấu `:` (`+0700`), giờ `24:00` → `INVALID_TIME`.
- Thời gian gửi tính chính xác cả phần lẻ của giây: 15 phút 0,001 giây vẫn tính phí (R1).
- `voucher` (chốt ở B4): không gửi trường → giảm 0. `null` hoặc không phải chuỗi → `INVALID_VOUCHER`. Kiểu M3 (`CheckoutResponse`…) chưa có trong `contracts/` nên khai báo trong `src/parking/checkout.ts`.
- Kiểu response của M3, M5, M6 chưa có trong `contracts/` → khai báo trong `src/<module>/` (vd `DailyReportResponse` ở `src/reports/daily.ts`). Chỉ chuyển vào `contracts/` khi team mobile/KPay đồng ý.
- Câu hỏi mở (M6): cùng `payment_id` gửi `FAILED` rồi `SUCCESS` → lần `SUCCESS` bị coi là trùng (R9), không vào doanh thu. Cần hỏi lại nghiệp vụ KPay.

import type { PaymentWebhookRequest } from '../../contracts/api'
import { type Instant, parseInstant } from '../parking/time'

// contracts/api.ts chưa có kiểu cho M6 nên khai báo tại đây (không sửa contracts/).
export interface DailyReportResponse {
  /** YYYY-MM-DD, ngày theo giờ Việt Nam */
  date: string
  /** Đơn vị: đồng (VND), số nguyên */
  total: number
  count: number
}

export type DailyReportErrorCode = 'INVALID_DATE'

export type DailyReportResult =
  | { ok: true; body: DailyReportResponse }
  | { ok: false; error: DailyReportErrorCode }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SECONDS_PER_DAY = 86_400n

/**
 * R23: `date` phải là đúng một chuỗi YYYY-MM-DD và là ngày có thật.
 * Trả về thời điểm 00:00 giờ Việt Nam (R5) của ngày đó, hoặc null nếu không hợp lệ.
 * Truyền nhiều lần thì Express đưa vào dạng mảng → không phải chuỗi → null.
 */
export function parseReportDate(value: unknown): Instant | null {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null
  // parseInstant kiểm tháng/ngày có thật (2026-02-30, 2026-13-01 → null).
  return parseInstant(`${value}T00:00:00+07:00`)
}

/**
 * R21, R22: tổng `amount` các webhook đã ghi nhận có status SUCCESS và `paid_at`
 * rơi vào ngày `date` theo giờ Việt Nam, tức trong [00:00, 00:00 hôm sau) giờ VN.
 * `payments` là kho R9 (mỗi payment_id một lần), webhook bị 401/400 không có trong đó.
 */
export function computeDailyReport(
  date: unknown,
  payments: readonly PaymentWebhookRequest[],
): DailyReportResult {
  const dayStart = parseReportDate(date)
  if (!dayStart) return { ok: false, error: 'INVALID_DATE' }
  const start = dayStart.seconds
  const end = start + SECONDS_PER_DAY

  let total = 0
  let count = 0
  for (const p of payments) {
    if (p.status !== 'SUCCESS') continue
    const paidAt = parseInstant(p.paid_at)
    // Phần lẻ của giây không đổi ngày: seconds là phần nguyên, so sánh trên giây là đủ.
    if (!paidAt || paidAt.seconds < start || paidAt.seconds >= end) continue
    total += p.amount
    count += 1
  }
  return { ok: true, body: { date: date as string, total, count } }
}

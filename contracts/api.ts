// =====================================================================
// HỢP ĐỒNG API ĐÃ THỐNG NHẤT VỚI TEAM MOBILE – KHÔNG ĐƯỢC SỬA.
// App mobile và cổng thanh toán KPay đã build theo đúng các kiểu dưới đây.
// Muốn đổi bất kỳ dòng nào phải họp lại với team mobile và team thanh toán.
// Code của nhóm phải import và dùng nguyên các kiểu này.
// =====================================================================

export type VehicleType = 'motorbike' | 'car'

export interface ErrorResponse<Code extends string = string> {
  error: Code
}

// ---------- M1: POST /parking/fee ----------

export interface ParkingFeeRequest {
  vehicle: VehicleType
  /** ISO 8601, bắt buộc có múi giờ. Ví dụ: "2026-12-01T08:00:00+07:00" */
  checkIn: string
  /** ISO 8601, bắt buộc có múi giờ. Ví dụ: "2026-12-01T13:30:00Z" */
  checkOut: string
}

export interface ParkingFeeResponse {
  /** Đơn vị: đồng (VND), số nguyên */
  fee: number
}

export type ParkingFeeErrorCode = 'INVALID_TIME' | 'INVALID_VEHICLE'

// ---------- M2: POST /parking/payments/webhook (KPay gọi vào) ----------
// Header bắt buộc: X-Signature = hex(HMAC-SHA256(raw body, PAYMENT_WEBHOOK_SECRET))
// Lưu ý: KPay dùng snake_case cho body. Giữ nguyên, không đổi sang camelCase.

export type PaymentStatus = 'SUCCESS' | 'FAILED'

export interface PaymentWebhookRequest {
  payment_id: string
  ticket_id: string
  /** Đơn vị: đồng (VND), số nguyên > 0 */
  amount: number
  status: PaymentStatus
  /** ISO 8601, có múi giờ */
  paid_at: string
}

export interface PaymentWebhookResponse {
  received: true
  duplicate: boolean
}

export type PaymentWebhookErrorCode = 'INVALID_SIGNATURE' | 'INVALID_PAYLOAD'

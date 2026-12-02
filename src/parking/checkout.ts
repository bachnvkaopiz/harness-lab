import type { VehicleType } from '../../contracts/api'
import { type FeeResult, computeParkingFee } from './fee'
import { parseInstant, toScaled } from './time'

// contracts/api.ts chưa có kiểu cho M3 nên khai báo tại đây (không sửa contracts/).
export interface CheckoutResponse {
  originalFee: number
  discount: number
  fee: number
}

export type CheckoutErrorCode =
  | 'INVALID_VEHICLE'
  | 'INVALID_TIME'
  | 'INVALID_VOUCHER'
  | 'VOUCHER_EXPIRED'
  | 'VOUCHER_NOT_APPLICABLE'

export type CheckoutResult = { ok: true; body: CheckoutResponse } | { ok: false; error: CheckoutErrorCode }

type VoucherCode = 'GIAM15' | 'OTO25K'

// R15: hết hạn sau 23:59:59 31/12/2026 giờ VN, tức checkOut ≥ 2027-01-01T00:00:00+07:00 là hết hạn.
const VOUCHER_EXPIRES_AT = parseInstant('2027-01-01T00:00:00+07:00')

const GIAM15_RATE_PERCENT = 15
const GIAM15_STEP = 1_000
const GIAM15_MAX = 30_000
const OTO25K_AMOUNT = 25_000

/** R12: bỏ khoảng trắng đầu/cuối, không phân biệt hoa thường. Không khớp → null. */
function normalizeVoucher(value: unknown): VoucherCode | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  return code === 'GIAM15' || code === 'OTO25K' ? code : null
}

/** R13, R14: số tiền giảm (giả định mã đã hợp lệ và áp dụng được). */
export function voucherDiscount(code: VoucherCode, originalFee: number): number {
  if (code === 'GIAM15') {
    const raw = Math.floor((originalFee * GIAM15_RATE_PERCENT) / 100)
    const rounded = Math.floor(raw / GIAM15_STEP) * GIAM15_STEP
    return Math.min(GIAM15_MAX, rounded)
  }
  return Math.min(OTO25K_AMOUNT, originalFee)
}

/** R11–R16: phí gốc theo M1, rồi kiểm và áp mã giảm giá. */
export function computeCheckout(body: unknown): CheckoutResult {
  // R11: phí gốc và lỗi INVALID_VEHICLE → INVALID_TIME y như M1.
  const base: FeeResult = computeParkingFee(body)
  if (!base.ok) return base

  const input = body as Record<string, unknown>
  const originalFee = base.fee

  // R12: không gửi voucher → không giảm.
  if (input.voucher === undefined) {
    return { ok: true, body: { originalFee, discount: 0, fee: originalFee } }
  }

  const code = normalizeVoucher(input.voucher)
  if (!code) return { ok: false, error: 'INVALID_VOUCHER' }

  // R15: xét theo checkOut (đã parse được ở bước R11).
  const checkOut = parseInstant(input.checkOut)
  if (checkOut && VOUCHER_EXPIRES_AT) {
    const { a: out, b: expiry } = toScaled(checkOut, VOUCHER_EXPIRES_AT)
    if (out >= expiry) return { ok: false, error: 'VOUCHER_EXPIRED' }
  }

  // R14: OTO25K chỉ cho ô tô.
  const vehicle = input.vehicle as VehicleType
  if (code === 'OTO25K' && vehicle !== 'car') {
    return { ok: false, error: 'VOUCHER_NOT_APPLICABLE' }
  }

  // R16: phí gốc 0đ → không giảm, vẫn 200.
  const discount = originalFee === 0 ? 0 : voucherDiscount(code, originalFee)
  return { ok: true, body: { originalFee, discount, fee: originalFee - discount } }
}

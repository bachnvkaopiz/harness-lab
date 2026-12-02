import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

// M3 – POST /parking/checkout. Mỗi dòng trong bảng ví dụ nghiệm thu M3 là 1 test.

interface CheckoutBody {
  vehicle: string
  checkIn: string
  checkOut: string
  voucher?: string
}

function post(body: CheckoutBody) {
  return request(createApp()).post('/parking/checkout').send(body)
}

async function expectCheckout(
  body: CheckoutBody,
  expected: { originalFee: number; discount: number; fee: number },
) {
  const res = await post(body)
  expect(res.status).toBe(200)
  expect(res.body).toEqual(expected)
}

async function expectError(body: CheckoutBody, error: string) {
  const res = await post(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error })
}

describe('POST /parking/checkout (M3)', () => {
  it('R11: #1 ô tô 5 giờ 30 phút, không gửi voucher → 65.000đ, không giảm', () =>
    expectCheckout(
      { vehicle: 'car', checkIn: '2026-12-01T08:00:00+07:00', checkOut: '2026-12-01T13:30:00+07:00' },
      { originalFee: 65000, discount: 0, fee: 65000 },
    ))

  it('R13: #2 ô tô 65.000đ + GIAM15 → 15% = 9.750 làm tròn xuống 9.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T13:30:00+07:00',
        voucher: 'GIAM15',
      },
      { originalFee: 65000, discount: 9000, fee: 56000 },
    ))

  it('R13: #3 xe máy 5.000đ + GIAM15 → 15% = 750 làm tròn xuống 0đ, mã vẫn hợp lệ', () =>
    expectCheckout(
      {
        vehicle: 'motorbike',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T20:00:00+07:00',
        voucher: 'GIAM15',
      },
      { originalFee: 5000, discount: 0, fee: 5000 },
    ))

  it('R13, R2: #4 xe máy qua 3 đêm 35.000đ + GIAM15 → giảm 5.000đ', () =>
    expectCheckout(
      {
        vehicle: 'motorbike',
        checkIn: '2026-12-01T18:00:00+07:00',
        checkOut: '2026-12-04T07:00:00+07:00',
        voucher: 'GIAM15',
      },
      { originalFee: 35000, discount: 5000, fee: 30000 },
    ))

  it('R13, R12, R4: #5 ô tô 30 giờ 215.000đ + "giam15" chữ thường → 32.250 chạm trần 30.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-02T14:00:00+07:00',
        voucher: 'giam15',
      },
      { originalFee: 215000, discount: 30000, fee: 185000 },
    ))

  it('R13, R12: #6 ô tô 2 giờ 1 phút + "  GIAM15 " có khoảng trắng → giảm 5.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T10:01:00+07:00',
        voucher: '  GIAM15 ',
      },
      { originalFee: 35000, discount: 5000, fee: 30000 },
    ))

  it('R14: #7 ô tô 16 phút 25.000đ + OTO25K → giảm 25.000đ, phí 0đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T08:16:00+07:00',
        voucher: 'OTO25K',
      },
      { originalFee: 25000, discount: 25000, fee: 0 },
    ))

  it('R16, R1: #8 ô tô đúng 15 phút (miễn phí) + OTO25K → 200, discount 0', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T08:15:00+07:00',
        voucher: 'OTO25K',
      },
      { originalFee: 0, discount: 0, fee: 0 },
    ))

  it('R14, R4: #9 ô tô 24 giờ 5 phút 175.000đ + OTO25K → 150.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-02T08:05:00+07:00',
        voucher: 'OTO25K',
      },
      { originalFee: 175000, discount: 25000, fee: 150000 },
    ))

  it('R14: #10 xe máy dùng OTO25K → VOUCHER_NOT_APPLICABLE', () =>
    expectError(
      {
        vehicle: 'motorbike',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T20:00:00+07:00',
        voucher: 'OTO25K',
      },
      'VOUCHER_NOT_APPLICABLE',
    ))

  it('R12: #11 mã không có trong danh sách (GIAM50) → INVALID_VOUCHER', () =>
    expectError(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T13:30:00+07:00',
        voucher: 'GIAM50',
      },
      'INVALID_VOUCHER',
    ))

  it('R12: #12 voucher là chuỗi rỗng → INVALID_VOUCHER', () =>
    expectError(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T13:30:00+07:00',
        voucher: '',
      },
      'INVALID_VOUCHER',
    ))

  it('R15, R5: #13 checkOut 16:59:59Z (23:59:59 31/12 VN) → còn hạn, 45.000đ giảm 6.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2026-12-31T16:59:59Z',
        voucher: 'GIAM15',
      },
      { originalFee: 45000, discount: 6000, fee: 39000 },
    ))

  it('R15, R5: #14 checkOut 17:00:00Z (00:00 01/01/2027 VN) → VOUCHER_EXPIRED', () =>
    expectError(
      {
        vehicle: 'car',
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2026-12-31T17:00:00Z',
        voucher: 'GIAM15',
      },
      'VOUCHER_EXPIRED',
    ))

  it('R16: #15 xe máy + OTO25K đã hết hạn → VOUCHER_EXPIRED ưu tiên hơn VOUCHER_NOT_APPLICABLE', () =>
    expectError(
      {
        vehicle: 'motorbike',
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2027-01-01T08:00:00+07:00',
        voucher: 'OTO25K',
      },
      'VOUCHER_EXPIRED',
    ))

  it('R16: #16 loại xe truck + mã sai → INVALID_VEHICLE ưu tiên hơn INVALID_VOUCHER', () =>
    expectError(
      {
        vehicle: 'truck',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: '2026-12-01T13:30:00+07:00',
        voucher: 'GIAM50',
      },
      'INVALID_VEHICLE',
    ))

  it('R16: #17 checkOut "abc" + mã sai → INVALID_TIME ưu tiên hơn INVALID_VOUCHER', () =>
    expectError(
      {
        vehicle: 'car',
        checkIn: '2026-12-01T08:00:00+07:00',
        checkOut: 'abc',
        voucher: 'GIAM50',
      },
      'INVALID_TIME',
    ))
})

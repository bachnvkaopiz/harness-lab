import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

// M5 – POST /parking/checkout, thêm `lostTicket`. Mỗi dòng trong bảng ví dụ nghiệm thu M5 là 1 test.

interface CheckoutBody {
  vehicle: string
  checkIn: string
  checkOut: string
  voucher?: string
  // unknown vì bảng có cả giá trị sai kiểu ("true", 1, "x") để kiểm R18/R20.
  lostTicket?: unknown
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

const IN = '2026-12-01T08:00:00+07:00'
const OUT_5H30 = '2026-12-01T13:30:00+07:00'

describe('POST /parking/checkout – mất vé (M5)', () => {
  it('R19: #1 ô tô 5 giờ 30 phút + mất vé → 65.000 + 200.000 = 265.000đ, không giảm', () =>
    expectCheckout(
      { vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, lostTicket: true },
      { originalFee: 265000, discount: 0, fee: 265000 },
    ))

  it('R19, R13: #2 ô tô 65.000đ + mất vé + GIAM15 → giảm 15% của 65.000 (9.000đ), không giảm trên tiền phạt', () =>
    expectCheckout(
      { vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, voucher: 'GIAM15', lostTicket: true },
      { originalFee: 265000, discount: 9000, fee: 256000 },
    ))

  it('R19, R13, R4: #3 ô tô 30 giờ (215.000đ) + mất vé + GIAM15 → giảm 32.250 chạm trần 30.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: IN,
        checkOut: '2026-12-02T14:00:00+07:00',
        voucher: 'GIAM15',
        lostTicket: true,
      },
      { originalFee: 415000, discount: 30000, fee: 385000 },
    ))

  it('R19, R14: #4 ô tô 16 phút (25.000đ) + mất vé + OTO25K → giảm 25.000đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: IN,
        checkOut: '2026-12-01T08:16:00+07:00',
        voucher: 'OTO25K',
        lostTicket: true,
      },
      { originalFee: 225000, discount: 25000, fee: 200000 },
    ))

  it('R19, R14, R1: #5 ô tô 15 phút (0đ) + mất vé + OTO25K → giảm không vượt phí gửi xe nên 0đ', () =>
    expectCheckout(
      {
        vehicle: 'car',
        checkIn: IN,
        checkOut: '2026-12-01T08:15:00+07:00',
        voucher: 'OTO25K',
        lostTicket: true,
      },
      { originalFee: 200000, discount: 0, fee: 200000 },
    ))

  it('R19, R2: #6 xe máy trong ngày (5.000đ) + mất vé → 205.000đ', () =>
    expectCheckout(
      { vehicle: 'motorbike', checkIn: IN, checkOut: '2026-12-01T20:00:00+07:00', lostTicket: true },
      { originalFee: 205000, discount: 0, fee: 205000 },
    ))

  it('R18: #7 lostTicket false → tính như M3', () =>
    expectCheckout(
      { vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, lostTicket: false },
      { originalFee: 65000, discount: 0, fee: 65000 },
    ))

  it('R18: #8 lostTicket là chuỗi "true" → INVALID_LOST_TICKET', () =>
    expectError({ vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, lostTicket: 'true' }, 'INVALID_LOST_TICKET'))

  it('R18: #9 lostTicket là số 1 → INVALID_LOST_TICKET', () =>
    expectError({ vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, lostTicket: 1 }, 'INVALID_LOST_TICKET'))

  it('R20: #10 sai loại xe và sai lostTicket → INVALID_VEHICLE (kiểm loại xe trước)', () =>
    expectError({ vehicle: 'truck', checkIn: IN, checkOut: OUT_5H30, lostTicket: 'x' }, 'INVALID_VEHICLE'))

  it('R20: #11 sai thời gian và sai lostTicket → INVALID_TIME (kiểm thời gian trước)', () =>
    expectError({ vehicle: 'car', checkIn: IN, checkOut: 'abc', lostTicket: 'x' }, 'INVALID_TIME'))

  it('R20: #12 sai voucher và sai lostTicket → INVALID_LOST_TICKET (kiểm lostTicket trước voucher)', () =>
    expectError(
      { vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, voucher: 'GIAM50', lostTicket: 'x' },
      'INVALID_LOST_TICKET',
    ))

  it('R19, R14: #13 xe máy + mất vé + OTO25K → VOUCHER_NOT_APPLICABLE', () =>
    expectError(
      {
        vehicle: 'motorbike',
        checkIn: IN,
        checkOut: '2026-12-01T20:00:00+07:00',
        voucher: 'OTO25K',
        lostTicket: true,
      },
      'VOUCHER_NOT_APPLICABLE',
    ))

  it('R19, R15: #14 ô tô ra 2027-01-01 + mất vé + GIAM15 → VOUCHER_EXPIRED', () =>
    expectError(
      {
        vehicle: 'car',
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2027-01-01T08:00:00+07:00',
        voucher: 'GIAM15',
        lostTicket: true,
      },
      'VOUCHER_EXPIRED',
    ))

  it('R18: #15 lostTicket là null → INVALID_LOST_TICKET', () =>
    expectError({ vehicle: 'car', checkIn: IN, checkOut: OUT_5H30, lostTicket: null }, 'INVALID_LOST_TICKET'))
})

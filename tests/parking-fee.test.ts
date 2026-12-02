import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

function post(body: unknown) {
  return request(createApp()).post('/parking/fee').send(body as object)
}

async function expectFee(vehicle: string, checkIn: string, checkOut: string, fee: number) {
  const res = await post({ vehicle, checkIn, checkOut })
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ fee })
}

async function expectError(body: unknown, error: string) {
  const res = await post(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error })
}

describe('POST /parking/fee', () => {
  describe('R1 – miễn phí 15 phút', () => {
    it('R1: ô tô gửi đúng 15 phút → 0đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:00+07:00', 0))
    it('R1: xe máy gửi đúng 15 phút → 0đ', () =>
      expectFee('motorbike', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:00+07:00', 0))
    it('R1: ô tô gửi 15 phút 1 giây → 25.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:01+07:00', 25000))
    it('R1: xe máy gửi 15 phút 1 giây → 5.000đ', () =>
      expectFee('motorbike', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:01+07:00', 5000))
    it('R1: 15 phút + phần lẻ của giây → tính phí', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:00.0001+07:00', 25000))
    it('R1: 15 phút qua mốc 00:00 với xe máy → vẫn 0đ', () =>
      expectFee('motorbike', '2026-12-01T23:50:00+07:00', '2026-12-02T00:05:00+07:00', 0))
  })

  describe('R2 – xe máy', () => {
    it('R2: xe máy gửi trong ngày → 5.000đ', () =>
      expectFee('motorbike', '2026-12-01T08:00:00+07:00', '2026-12-01T20:00:00+07:00', 5000))
    it('R2: xe máy qua 1 đêm → 15.000đ', () =>
      expectFee('motorbike', '2026-12-01T20:00:00+07:00', '2026-12-02T08:00:00+07:00', 15000))
    it('R2: xe máy qua 3 đêm → 35.000đ', () =>
      expectFee('motorbike', '2026-12-01T20:00:00+07:00', '2026-12-04T08:00:00+07:00', 35000))
    it('R2: xe máy vào đúng 00:00 → mốc đó không tính → 5.000đ', () =>
      expectFee('motorbike', '2026-12-02T00:00:00+07:00', '2026-12-02T08:00:00+07:00', 5000))
    it('R2: xe máy ra đúng 00:00 → mốc đó có tính → 15.000đ', () =>
      expectFee('motorbike', '2026-12-01T20:00:00+07:00', '2026-12-02T00:00:00+07:00', 15000))
  })

  describe('R3 – ô tô theo giờ', () => {
    it('R3: ô tô gửi 1 giờ → 25.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T09:00:00+07:00', 25000))
    it('R3: ô tô gửi 2 giờ → 25.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T10:00:00+07:00', 25000))
    it('R3: ô tô gửi 2 giờ 1 phút → 35.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T10:01:00+07:00', 35000))
    it('R3: ô tô gửi 5 giờ 30 phút → 65.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T13:30:00+07:00', 65000))
  })

  describe('R4 – ô tô chia khối 24 giờ', () => {
    it('R4: ô tô gửi 15 giờ → trần 150.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-01T23:00:00+07:00', 150000))
    it('R4: ô tô gửi 24 giờ → 150.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-02T08:00:00+07:00', 150000))
    it('R4: ô tô gửi 24 giờ 5 phút → 175.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-02T08:05:00+07:00', 175000))
    it('R4: ô tô gửi 30 giờ → 215.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-02T14:00:00+07:00', 215000))
    it('R4: ô tô gửi 48 giờ → 300.000đ', () =>
      expectFee('car', '2026-12-01T08:00:00+07:00', '2026-12-03T08:00:00+07:00', 300000))
  })

  describe('R5 – múi giờ', () => {
    it('R5: xe máy 16:30Z → 17:30Z (23:30 → 00:30 VN) → 15.000đ', () =>
      expectFee('motorbike', '2026-12-01T16:30:00Z', '2026-12-01T17:30:00Z', 15000))
    it('R5: xe máy 23:30Z → 00:30Z hôm sau (06:30 → 07:30 VN) → 5.000đ', () =>
      expectFee('motorbike', '2026-12-01T23:30:00Z', '2026-12-02T00:30:00Z', 5000))
    it('R5: xe máy offset +09:00 01:30 → 02:30 (23:30 → 00:30 VN) → 15.000đ', () =>
      expectFee('motorbike', '2026-12-02T01:30:00+09:00', '2026-12-02T02:30:00+09:00', 15000))
    it('R5: ô tô với checkIn/checkOut khác offset → tính đúng thời lượng', () =>
      expectFee('car', '2026-12-01T01:00:00Z', '2026-12-01T13:30:00+07:00', 65000))
  })

  describe('R6 – kiểm tra đầu vào', () => {
    const ok = { checkIn: '2026-12-01T08:00:00+07:00', checkOut: '2026-12-01T13:30:00+07:00' }

    it('R6: thiếu vehicle → INVALID_VEHICLE', () => expectError(ok, 'INVALID_VEHICLE'))
    it('R6: vehicle lạ → INVALID_VEHICLE', () =>
      expectError({ ...ok, vehicle: 'truck' }, 'INVALID_VEHICLE'))
    it('R6: vehicle viết hoa → INVALID_VEHICLE', () =>
      expectError({ ...ok, vehicle: 'CAR' }, 'INVALID_VEHICLE'))
    it('R6: sai cả loại xe lẫn thời gian → INVALID_VEHICLE', () =>
      expectError({ vehicle: 'bus', checkIn: 'x' }, 'INVALID_VEHICLE'))
    it('R6: thiếu checkIn → INVALID_TIME', () =>
      expectError({ vehicle: 'car', checkOut: ok.checkOut }, 'INVALID_TIME'))
    it('R6: thiếu checkOut → INVALID_TIME', () =>
      expectError({ vehicle: 'car', checkIn: ok.checkIn }, 'INVALID_TIME'))
    it('R6: checkIn không phải chuỗi → INVALID_TIME', () =>
      expectError({ ...ok, vehicle: 'car', checkIn: 1764550800000 }, 'INVALID_TIME'))
    it('R6: chuỗi không parse được → INVALID_TIME', () =>
      expectError({ ...ok, vehicle: 'car', checkIn: 'hôm qua' }, 'INVALID_TIME'))
    it('R6: không có múi giờ → INVALID_TIME', () =>
      expectError({ ...ok, vehicle: 'car', checkIn: '2026-12-01T08:00:00' }, 'INVALID_TIME'))
    it('R6: chỉ có ngày → INVALID_TIME', () =>
      expectError({ ...ok, vehicle: 'car', checkIn: '2026-12-01' }, 'INVALID_TIME'))
    it('R6: ngày không tồn tại 2026-02-30 → INVALID_TIME', () =>
      expectError({ ...ok, vehicle: 'car', checkIn: '2026-02-30T08:00:00+07:00' }, 'INVALID_TIME'))
    it('R6: checkOut bằng checkIn → INVALID_TIME', () =>
      expectError({ vehicle: 'car', checkIn: ok.checkIn, checkOut: ok.checkIn }, 'INVALID_TIME'))
    it('R6: checkOut trước checkIn → INVALID_TIME', () =>
      expectError({ vehicle: 'car', checkIn: ok.checkOut, checkOut: ok.checkIn }, 'INVALID_TIME'))
    it('R6: bằng nhau dù khác offset → INVALID_TIME', () =>
      expectError(
        { vehicle: 'car', checkIn: '2026-12-01T01:00:00Z', checkOut: '2026-12-01T08:00:00+07:00' },
        'INVALID_TIME',
      ))
  })
})

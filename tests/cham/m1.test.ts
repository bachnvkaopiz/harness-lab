// Bộ test chấm M1 – đề "Phí gửi xe".
// Chép file này vào repo của nhóm tại: tests/cham/m1.test.ts
// Chạy: npx vitest run tests/cham
// Không sửa file này. Test fail nghĩa là code chưa đúng quy tắc trong tên test.
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

function tinhPhi(vehicle: string, checkIn: string, checkOut: string) {
  return request(createApp()).post('/parking/fee').send({ vehicle, checkIn, checkOut })
}

async function kyVongPhi(
  vehicle: string,
  checkIn: string,
  checkOut: string,
  phiDung: number,
) {
  const res = await tinhPhi(vehicle, checkIn, checkOut)
  expect(res.status).toBe(200)
  expect(res.body.fee).toBe(phiDung)
}

async function kyVongLoi(vehicle: string, checkIn: string, checkOut: string, maLoi: string) {
  const res = await tinhPhi(vehicle, checkIn, checkOut)
  expect(res.status).toBe(400)
  expect(res.body.error).toBe(maLoi)
}

describe('Chấm M1 – POST /parking/fee', () => {
  it('R1: xe máy gửi đúng 15 phút → 0đ', async () => {
    await kyVongPhi('motorbike', '2026-12-01T08:00:00+07:00', '2026-12-01T08:15:00+07:00', 0)
  })

  it('R1: ô tô gửi 16 phút → 25.000đ (quá 15 phút là tính phí)', async () => {
    await kyVongPhi('car', '2026-12-01T08:00:00+07:00', '2026-12-01T08:16:00+07:00', 25000)
  })

  it('R2: xe máy gửi 12 giờ trong ngày → 5.000đ', async () => {
    await kyVongPhi('motorbike', '2026-12-01T08:00:00+07:00', '2026-12-01T20:00:00+07:00', 5000)
  })

  it('R2: xe máy ra đúng 00:00 → 15.000đ (00:00 lúc ra vẫn tính 1 đêm)', async () => {
    await kyVongPhi('motorbike', '2026-12-01T22:00:00+07:00', '2026-12-02T00:00:00+07:00', 15000)
  })

  it('R2: xe máy gửi qua 3 đêm → 35.000đ', async () => {
    await kyVongPhi('motorbike', '2026-12-01T18:00:00+07:00', '2026-12-04T07:00:00+07:00', 35000)
  })

  it('R3: ô tô gửi 2 giờ 1 phút → 35.000đ (giờ lẻ làm tròn lên)', async () => {
    await kyVongPhi('car', '2026-12-01T08:00:00+07:00', '2026-12-01T10:01:00+07:00', 35000)
  })

  it('R3: ô tô gửi 5 giờ 30 phút → 65.000đ', async () => {
    await kyVongPhi('car', '2026-12-01T08:00:00+07:00', '2026-12-01T13:30:00+07:00', 65000)
  })

  it('R4: ô tô gửi 15 giờ → 150.000đ (trần của một khối 24 giờ)', async () => {
    await kyVongPhi('car', '2026-12-01T06:00:00+07:00', '2026-12-01T21:00:00+07:00', 150000)
  })

  it('R4: ô tô gửi 30 giờ → 215.000đ', async () => {
    await kyVongPhi('car', '2026-12-01T08:00:00+07:00', '2026-12-02T14:00:00+07:00', 215000)
  })

  it('R4: ô tô gửi 24 giờ 5 phút → 175.000đ (khối cuối 5 phút không được miễn phí)', async () => {
    await kyVongPhi('car', '2026-12-01T08:00:00+07:00', '2026-12-02T08:05:00+07:00', 175000)
  })

  it('R5: xe máy 16:30Z → 17:30Z qua 00:00 giờ Việt Nam → 15.000đ', async () => {
    await kyVongPhi('motorbike', '2026-12-01T16:30:00Z', '2026-12-01T17:30:00Z', 15000)
  })

  it('R5: xe máy 23:30Z → 00:30Z không qua 00:00 giờ Việt Nam → 5.000đ', async () => {
    await kyVongPhi('motorbike', '2026-12-01T23:30:00Z', '2026-12-02T00:30:00Z', 5000)
  })

  it('R6: checkOut bằng checkIn → 400 INVALID_TIME', async () => {
    await kyVongLoi('car', '2026-12-01T08:00:00+07:00', '2026-12-01T08:00:00+07:00', 'INVALID_TIME')
  })

  it('R6: loại xe sai và giờ sai cùng lúc → 400 INVALID_VEHICLE (lỗi loại xe ưu tiên)', async () => {
    await kyVongLoi('truck', 'abc', '2026-12-01T08:00:00+07:00', 'INVALID_VEHICLE')
  })
})

import { createHmac } from 'node:crypto'
import type express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PaymentWebhookRequest } from '../contracts/api'
import { createApp } from '../src/app'

const PATH = '/parking/payments/webhook'
const FAKE_SECRET = 'test-secret-gia-khong-dung-that'

const valid: PaymentWebhookRequest = {
  payment_id: 'pay_001',
  ticket_id: 'T-0001',
  amount: 215000,
  status: 'SUCCESS',
  paid_at: '2026-12-02T14:00:00+07:00',
}

function sign(raw: string, secret = FAKE_SECRET): string {
  return createHmac('sha256', secret).update(raw).digest('hex')
}

function send(app: express.Express, raw: string, signature?: string) {
  const req = request(app).post(PATH).set('Content-Type', 'application/json')
  if (signature !== undefined) req.set('X-Signature', signature)
  return req.send(raw)
}

/** Gửi body đã ký đúng. */
function sendSigned(app: express.Express, body: unknown) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  return send(app, raw, sign(raw))
}

async function expectPayloadError(body: unknown) {
  const res = await sendSigned(createApp(), body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error: 'INVALID_PAYLOAD' })
}

let savedSecret: string | undefined
beforeEach(() => {
  savedSecret = process.env.PAYMENT_WEBHOOK_SECRET
  process.env.PAYMENT_WEBHOOK_SECRET = FAKE_SECRET
})
afterEach(() => {
  if (savedSecret === undefined) Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
  else process.env.PAYMENT_WEBHOOK_SECRET = savedSecret
})

describe('POST /parking/payments/webhook', () => {
  describe('R7 – chữ ký', () => {
    it('R7: chữ ký đúng → 200', async () => {
      const res = await sendSigned(createApp(), valid)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ received: true, duplicate: false })
    })

    it('R7: ký trên đúng từng byte raw body (khoảng trắng, thứ tự key khác) → 200', async () => {
      const raw = '{ "status":"SUCCESS",  "amount":215000, "ticket_id":"T-0001", "paid_at":"2026-12-02T14:00:00+07:00", "payment_id":"pay_001" }'
      const res = await send(createApp(), raw, sign(raw))
      expect(res.status).toBe(200)
    })

    it('R7: thiếu header X-Signature → 401 INVALID_SIGNATURE', async () => {
      const res = await send(createApp(), JSON.stringify(valid))
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: sai chữ ký (ký bằng secret khác) → 401 INVALID_SIGNATURE', async () => {
      const raw = JSON.stringify(valid)
      const res = await send(createApp(), raw, sign(raw, 'secret-khac'))
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: chữ ký của body khác (body bị sửa sau khi ký) → 401', async () => {
      const raw = JSON.stringify(valid)
      const tampered = JSON.stringify({ ...valid, amount: 1000 })
      const res = await send(createApp(), tampered, sign(raw))
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: chữ ký hex chữ hoa → 401 (phải là hex chữ thường)', async () => {
      const raw = JSON.stringify(valid)
      const res = await send(createApp(), raw, sign(raw).toUpperCase())
      expect(res.status).toBe(401)
    })

    it('R7: chữ ký rác / sai độ dài → 401', async () => {
      const res = await send(createApp(), JSON.stringify(valid), 'abc')
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: server chưa có secret → 401 dù client ký bằng chuỗi rỗng', async () => {
      Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
      const raw = JSON.stringify(valid)
      const res = await send(createApp(), raw, sign(raw, ''))
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: kiểm chữ ký trước body → body sai + chữ ký sai → 401', async () => {
      const res = await send(createApp(), JSON.stringify({ amount: -1 }), 'deadbeef')
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
    })

    it('R7: body không phải JSON + chữ ký sai → 401', async () => {
      const res = await send(createApp(), '{not json', 'deadbeef')
      expect(res.status).toBe(401)
    })
  })

  describe('R8 – kiểm body', () => {
    it('R8: status FAILED hợp lệ → 200', async () => {
      const res = await sendSigned(createApp(), { ...valid, status: 'FAILED' })
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ received: true, duplicate: false })
    })
    it('R8: paid_at dạng UTC Z → 200', async () => {
      const res = await sendSigned(createApp(), { ...valid, paid_at: '2026-12-02T07:00:00Z' })
      expect(res.status).toBe(200)
    })

    it('R8: thiếu payment_id → INVALID_PAYLOAD', () => {
      const { payment_id: _, ...rest } = valid
      return expectPayloadError(rest)
    })
    it('R8: payment_id rỗng → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, payment_id: '' }))
    it('R8: payment_id là số → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, payment_id: 1 }))
    it('R8: thiếu ticket_id → INVALID_PAYLOAD', () => {
      const { ticket_id: _, ...rest } = valid
      return expectPayloadError(rest)
    })
    it('R8: ticket_id rỗng → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, ticket_id: '' }))
    it('R8: amount = 0 → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, amount: 0 }))
    it('R8: amount âm → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, amount: -5000 }))
    it('R8: amount số lẻ → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, amount: 215000.5 }))
    it('R8: amount là chuỗi → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, amount: '215000' }))
    it('R8: thiếu amount → INVALID_PAYLOAD', () => {
      const { amount: _, ...rest } = valid
      return expectPayloadError(rest)
    })
    it('R8: status lạ → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, status: 'PENDING' }))
    it('R8: status viết thường → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, status: 'success' }))
    it('R8: paid_at không có múi giờ → INVALID_PAYLOAD', () =>
      expectPayloadError({ ...valid, paid_at: '2026-12-02T14:00:00' }))
    it('R8: paid_at không parse được → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, paid_at: 'hôm nay' }))
    it('R8: paid_at là số → INVALID_PAYLOAD', () => expectPayloadError({ ...valid, paid_at: 1764658800000 }))
    it('R8: body là mảng → INVALID_PAYLOAD', () => expectPayloadError([valid]))
    it('R8: body là null → INVALID_PAYLOAD', () => expectPayloadError('null'))
    it('R8: body rỗng {} → INVALID_PAYLOAD', () => expectPayloadError({}))
  })

  describe('R9 – chống ghi trùng', () => {
    it('R9: gửi lại cùng payment_id → duplicate: true', async () => {
      const app = createApp()
      const first = await sendSigned(app, valid)
      expect(first.status).toBe(200)
      expect(first.body).toEqual({ received: true, duplicate: false })

      const second = await sendSigned(app, valid)
      expect(second.status).toBe(200)
      expect(second.body).toEqual({ received: true, duplicate: true })
    })

    it('R9: payment_id khác → duplicate: false', async () => {
      const app = createApp()
      await sendSigned(app, valid)
      const res = await sendSigned(app, { ...valid, payment_id: 'pay_002' })
      expect(res.body).toEqual({ received: true, duplicate: false })
    })

    it('R9: request bị từ chối (400) không được ghi nhận', async () => {
      const app = createApp()
      await sendSigned(app, { ...valid, amount: 0 })
      const res = await sendSigned(app, valid)
      expect(res.body).toEqual({ received: true, duplicate: false })
    })

    it('R9: mỗi createApp() là kho mới', async () => {
      await sendSigned(createApp(), valid)
      const res = await sendSigned(createApp(), valid)
      expect(res.body).toEqual({ received: true, duplicate: false })
    })
  })

  describe('R10 – secret', () => {
    it('R10: đọc secret lúc xử lý request, không phải lúc tạo app', async () => {
      Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
      const app = createApp()
      process.env.PAYMENT_WEBHOOK_SECRET = FAKE_SECRET
      const res = await sendSigned(app, valid)
      expect(res.status).toBe(200)
    })

    it('R10: đổi secret giữa hai request → request sau dùng secret mới', async () => {
      const app = createApp()
      const raw = JSON.stringify(valid)
      process.env.PAYMENT_WEBHOOK_SECRET = 'secret-moi'
      const res = await send(app, raw, sign(raw))
      expect(res.status).toBe(401)
    })
  })

  it('M1 vẫn hoạt động sau khi thêm webhook', async () => {
    const res = await request(createApp())
      .post('/parking/fee')
      .send({ vehicle: 'car', checkIn: '2026-12-01T08:00:00+07:00', checkOut: '2026-12-01T13:30:00+07:00' })
    expect(res.body).toEqual({ fee: 65000 })
  })
})

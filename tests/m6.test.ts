import { createHmac } from 'node:crypto'
import type express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PaymentWebhookRequest } from '../contracts/api'
import { createApp } from '../src/app'

// M6 – GET /parking/reports/daily?date=YYYY-MM-DD. Mỗi dòng trong bảng ví dụ nghiệm thu M6 là 1 test.

const WEBHOOK = '/parking/payments/webhook'
const FAKE_SECRET = 'test-secret-gia-khong-dung-that'
const WRONG_SECRET = 'secret-sai'

function sign(raw: string, secret: string): string {
  return createHmac('sha256', secret).update(raw).digest('hex')
}

function webhook(
  payment_id: string,
  status: PaymentWebhookRequest['status'],
  amount: number,
  paid_at: string,
): PaymentWebhookRequest {
  return { payment_id, ticket_id: 'T-0001', amount, status, paid_at }
}

// Bộ webhook S, đúng thứ tự trong bảng. `expect` là phản hồi M2 mong đợi (R7, R9).
const SUITE_S: {
  code: string
  body: PaymentWebhookRequest
  secret: string
  expect: { status: number; body: unknown }
}[] = [
  { code: 'A', body: webhook('pay_A', 'SUCCESS', 215000, '2026-12-02T14:00:00+07:00'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'B', body: webhook('pay_B', 'FAILED', 50000, '2026-12-02T15:00:00+07:00'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'C', body: webhook('pay_C', 'SUCCESS', 30000, '2026-12-01T17:30:00Z'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'D', body: webhook('pay_D', 'SUCCESS', 20000, '2026-12-02T16:59:59Z'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'E', body: webhook('pay_E', 'SUCCESS', 40000, '2026-12-02T17:00:00Z'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'F', body: webhook('pay_A', 'SUCCESS', 215000, '2026-12-02T14:00:00+07:00'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: true } } },
  { code: 'G', body: webhook('pay_G', 'SUCCESS', 10000, '2026-12-01T23:00:00+07:00'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'H', body: webhook('pay_H', 'SUCCESS', 5000, '2026-12-03T01:30:00+09:00'), secret: FAKE_SECRET, expect: { status: 200, body: { received: true, duplicate: false } } },
  { code: 'X', body: webhook('pay_X', 'SUCCESS', 99999, '2026-12-02T10:00:00+07:00'), secret: WRONG_SECRET, expect: { status: 401, body: { error: 'INVALID_SIGNATURE' } } },
]

/** Gửi lần lượt bộ S vào `app`, kiểm từng phản hồi webhook để chắc dữ liệu nền đúng. */
async function sendSuiteS(app: express.Express) {
  for (const w of SUITE_S) {
    const raw = JSON.stringify(w.body)
    const res = await request(app)
      .post(WEBHOOK)
      .set('Content-Type', 'application/json')
      .set('X-Signature', sign(raw, w.secret))
      .send(raw)
    expect(res.status, `webhook ${w.code}`).toBe(w.expect.status)
    expect(res.body, `webhook ${w.code}`).toEqual(w.expect.body)
  }
}

/** `query` là chuỗi query thô (không có `?`), giữ nguyên như trong bảng. */
function report(app: express.Express, query: string) {
  const url = query === '' ? '/parking/reports/daily' : `/parking/reports/daily?${query}`
  return request(app).get(url)
}

async function expectReport(
  app: express.Express,
  query: string,
  expected: { date: string; total: number; count: number },
) {
  const res = await report(app, query)
  expect(res.status).toBe(200)
  expect(res.body).toEqual(expected)
}

async function expectInvalidDate(query: string) {
  const res = await report(createApp(), query)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error: 'INVALID_DATE' })
}

async function appAfterSuiteS() {
  const app = createApp()
  await sendSuiteS(app)
  return app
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

describe('GET /parking/reports/daily – báo cáo doanh thu theo ngày (M6)', () => {
  it('R21: #1 app mới, không có webhook, date=2026-12-02 → total 0, count 0', () =>
    expectReport(createApp(), 'date=2026-12-02', { date: '2026-12-02', total: 0, count: 0 }))

  it('R21, R22, R5: #2 sau bộ S, date=2026-12-02 → A + C + D + H = 270.000đ, 4 giao dịch (bỏ B FAILED, F trùng, X ký sai)', async () =>
    expectReport(await appAfterSuiteS(), 'date=2026-12-02', {
      date: '2026-12-02',
      total: 270000,
      count: 4,
    }))

  it('R21, R5: #3 sau bộ S, date=2026-12-03 → E (17:00Z = 00:00 03/12 giờ VN) = 40.000đ', async () =>
    expectReport(await appAfterSuiteS(), 'date=2026-12-03', {
      date: '2026-12-03',
      total: 40000,
      count: 1,
    }))

  it('R21, R5: #4 sau bộ S, date=2026-12-01 → chỉ G = 10.000đ (C là 00:30 02/12 giờ VN, không tính vào 01/12)', async () =>
    expectReport(await appAfterSuiteS(), 'date=2026-12-01', {
      date: '2026-12-01',
      total: 10000,
      count: 1,
    }))

  it('R21: #5 sau bộ S, date=2026-12-04 → không có giao dịch, total 0, count 0', async () =>
    expectReport(await appAfterSuiteS(), 'date=2026-12-04', {
      date: '2026-12-04',
      total: 0,
      count: 0,
    }))

  it('R22: #6 bộ S gửi vào app khác, báo cáo trên app mới → rỗng', async () => {
    await appAfterSuiteS()
    await expectReport(createApp(), 'date=2026-12-02', { date: '2026-12-02', total: 0, count: 0 })
  })

  it('R23: #7 không có date → INVALID_DATE', () => expectInvalidDate(''))

  it('R23: #8 date=2026-12-2 (thiếu 2 chữ số ngày) → INVALID_DATE', () =>
    expectInvalidDate('date=2026-12-2'))

  it('R23: #9 date=2026-02-30 (ngày không có thật) → INVALID_DATE', () =>
    expectInvalidDate('date=2026-02-30'))

  it('R23: #10 date=2026-13-01 (tháng 13) → INVALID_DATE', () =>
    expectInvalidDate('date=2026-13-01'))

  it('R23: #11 date kèm giờ (2026-12-02T00:00:00+07:00) → INVALID_DATE', () =>
    expectInvalidDate('date=2026-12-02T00:00:00%2B07:00'))

  it('R23: #12 date truyền 2 lần → INVALID_DATE', () =>
    expectInvalidDate('date=2026-12-02&date=2026-12-03'))
})

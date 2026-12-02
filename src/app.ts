import express from 'express'
import { statsRouter } from './stats/peak'
import { computeCheckout } from './parking/checkout'
import { type ParkingFeeResponse, computeParkingFee } from './parking/fee'
import { createPaymentStore, handlePaymentWebhook } from './payments/webhook'
import { computeDailyReport } from './reports/daily'

export function createApp(): express.Express {
  const app = express()
  const payments = createPaymentStore() // R9: kho mới cho mỗi createApp()

  // M2: đăng ký TRƯỚC express.json() để giữ nguyên raw body (đúng từng byte) cho R7.
  app.post(
    '/parking/payments/webhook',
    express.raw({ type: () => true }),
    (req, res, next) => {
      const result = handlePaymentWebhook(
        {
          rawBody: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
          signature: req.get('X-Signature'),
          secret: process.env.PAYMENT_WEBHOOK_SECRET, // R10: đọc lúc xử lý request
        },
        payments,
      )
      if (result.kind === 'invalid-json') {
        next(Object.assign(new SyntaxError('Invalid JSON body'), { status: 400, cause: result.cause }))
        return
      }
      if (result.kind === 'error') {
        res.status(result.status).json({ error: result.error })
        return
      }
      res.json(result.body)
    },
  )

  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.post('/parking/fee', (req, res) => {
    const result = computeParkingFee(req.body)
    if (!result.ok) {
      res.status(400).json({ error: result.error })
      return
    }
    const body: ParkingFeeResponse = { fee: result.fee }
    res.json(body)
  })

  // M3 + M5: tính tiền khi xe ra, mã giảm giá, mất vé (R11–R16, R18–R20; thứ tự lỗi theo R20).
  app.post('/parking/checkout', (req, res) => {
    const result = computeCheckout(req.body)
    if (!result.ok) {
      res.status(400).json({ error: result.error })
      return
    }
    res.json(result.body)
  })

  // M6: báo cáo doanh thu theo ngày, dùng chung kho webhook của app này (R21–R23).
  app.get('/parking/reports/daily', (req, res) => {
    const result = computeDailyReport(req.query.date, payments.list())
    if (!result.ok) {
      res.status(400).json({ error: result.error })
      return
    }
    res.json(result.body)
  })

  app.use(statsRouter)
  return app
}

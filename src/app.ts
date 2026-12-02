import express from 'express'
import { type ParkingFeeResponse, computeParkingFee } from './parking/fee'

export function createApp(): express.Express {
  const app = express()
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

  return app
}

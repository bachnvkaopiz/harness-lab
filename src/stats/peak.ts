// M4 – Hotfix gấp: API giờ cao điểm cho ban quản lý (sửa tay, không qua Claude)
import { Router } from 'express'

// Giờ cao điểm (giờ Việt Nam): 07:00–08:59 và 17:00–18:59
export function isPeakHour(hour: number): boolean {
  return hour === 7 || hour === 8 || hour === 17 || hour === 18
}

export const statsRouter = Router()

statsRouter.get('/parking/stats/peak', (req, res) => {
  const hour = Number(req.query.hour)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    res.status(400).json({ error: 'INVALID_HOUR' })
    return
  }
  res.json({ hour, peak: isPeakHour(hour) })
})

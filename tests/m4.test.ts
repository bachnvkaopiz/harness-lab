import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

// M4 – GET /parking/stats/peak?hour=<0-23>. Test theo R17 (docs/business-rules.md).

function get(query: string) {
  return request(createApp()).get(`/parking/stats/peak${query}`)
}

describe('M4 – giờ cao điểm', () => {
  it.each([7, 8, 17, 18])('R17: hour=%i → peak true', async (hour) => {
    const res = await get(`?hour=${hour}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ hour, peak: true })
  })

  it.each([0, 6, 9, 16, 19, 23])('R17: hour=%i → peak false', async (hour) => {
    const res = await get(`?hour=${hour}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ hour, peak: false })
  })

  it.each([
    ['thiếu hour', ''],
    ['hour không phải số', '?hour=abc'],
    ['hour không phải số nguyên', '?hour=7.5'],
    ['hour âm', '?hour=-1'],
    ['hour = 24', '?hour=24'],
  ])('R17: %s → 400 INVALID_HOUR', async (_label, query) => {
    const res = await get(query)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INVALID_HOUR' })
  })
})

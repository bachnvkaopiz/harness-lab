import { type Instant, ceilDiv, floorDiv, parseInstant, toScaled } from './time'

// TODO: chuyển sang import từ contracts/api.ts khi file hợp đồng được thêm vào repo.
export type Vehicle = 'motorbike' | 'car'
export interface ParkingFeeRequest {
  vehicle: Vehicle
  checkIn: string
  checkOut: string
}
export interface ParkingFeeResponse {
  fee: number
}
export type ParkingFeeErrorCode = 'INVALID_VEHICLE' | 'INVALID_TIME'

export type FeeResult = { ok: true; fee: number } | { ok: false; error: ParkingFeeErrorCode }

const VN_OFFSET_SECONDS = 7n * 3600n // R5: Asia/Ho_Chi_Minh, UTC+7, không có giờ mùa hè
const FREE_SECONDS = 15n * 60n
const HOUR = 3600n
const DAY = 24n * HOUR

const MOTORBIKE_BASE = 5_000
const MOTORBIKE_OVERNIGHT = 10_000
const CAR_FIRST_2H = 25_000
const CAR_PER_HOUR = 10_000
const CAR_BLOCK_CAP = 150_000

/** R2: số mốc 00:00 giờ Việt Nam trong khoảng (checkIn, checkOut]. */
function countVnMidnights(inAt: bigint, outAt: bigint, unit: bigint): bigint {
  const offset = VN_OFFSET_SECONDS * unit
  const day = DAY * unit
  return floorDiv(outAt + offset, day) - floorDiv(inAt + offset, day)
}

/** R3: phí ô tô cho một khoảng t (đơn vị unit). */
function carSpanFee(t: bigint, unit: bigint): number {
  const over = t - 2n * HOUR * unit
  const extraHours = over > 0n ? ceilDiv(over, HOUR * unit) : 0n
  return CAR_FIRST_2H + CAR_PER_HOUR * Number(extraHours)
}

/** R4: chia khối 24 giờ từ checkIn, mỗi khối tính lại R3 và có trần. */
function carFee(t: bigint, unit: bigint): number {
  const block = DAY * unit
  const fullBlocks = t / block
  const rest = t % block
  const fullFee = Math.min(CAR_BLOCK_CAP, carSpanFee(block, unit))
  const restFee = rest > 0n ? Math.min(CAR_BLOCK_CAP, carSpanFee(rest, unit)) : 0
  return Number(fullBlocks) * fullFee + restFee
}

export function calculateFee(vehicle: Vehicle, checkIn: Instant, checkOut: Instant): number {
  const { a, b, unit } = toScaled(checkIn, checkOut)
  const duration = b - a

  // R1: tổng thời gian ≤ 15 phút → 0đ
  if (duration <= FREE_SECONDS * unit) return 0

  if (vehicle === 'motorbike') {
    return MOTORBIKE_BASE + MOTORBIKE_OVERNIGHT * Number(countVnMidnights(a, b, unit))
  }
  return carFee(duration, unit)
}

/** R6: kiểm đầu vào (loại xe trước, rồi thời gian), sau đó tính phí. */
export function computeParkingFee(body: unknown): FeeResult {
  const input = (body ?? {}) as Record<string, unknown>
  const vehicle = input.vehicle
  if (vehicle !== 'motorbike' && vehicle !== 'car') {
    return { ok: false, error: 'INVALID_VEHICLE' }
  }

  const checkIn = parseInstant(input.checkIn)
  const checkOut = parseInstant(input.checkOut)
  if (!checkIn || !checkOut) return { ok: false, error: 'INVALID_TIME' }

  const { a, b } = toScaled(checkIn, checkOut)
  if (b <= a) return { ok: false, error: 'INVALID_TIME' }

  return { ok: true, fee: calculateFee(vehicle, checkIn, checkOut) }
}

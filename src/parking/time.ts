// Thời điểm chính xác tuyệt đối: số đơn vị (10^-scale giây) kể từ epoch UTC.
// Dùng bigint để không làm tròn phần lẻ của giây (quy ước chung).

export interface Instant {
  /** Số giây nguyên kể từ epoch (UTC). */
  seconds: bigint
  /** Phần lẻ của giây, dạng chuỗi chữ số (có thể rỗng). */
  fraction: string
}

const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|([+-])(\d{2}):(\d{2}))$/

function daysInMonth(year: number, month: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}

/** Parse ISO 8601 đủ ngày + giờ + múi giờ (R6). Trả null nếu không hợp lệ. */
export function parseInstant(value: unknown): Instant | null {
  if (typeof value !== 'string') return null
  const m = ISO_RE.exec(value)
  if (!m) return null

  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const hour = Number(m[4])
  const minute = Number(m[5])
  const second = m[6] === undefined ? 0 : Number(m[6])
  const fraction = m[7] ?? ''

  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  if (hour > 23 || minute > 59 || second > 59) return null

  let offsetSeconds = 0
  if (m[8] !== 'Z') {
    const oh = Number(m[10])
    const om = Number(m[11])
    if (oh > 23 || om > 59) return null
    offsetSeconds = (m[9] === '-' ? -1 : 1) * (oh * 3600 + om * 60)
  }

  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  d.setUTCHours(hour, minute, second, 0)
  const localSeconds = BigInt(d.getTime() / 1000)

  return { seconds: localSeconds - BigInt(offsetSeconds), fraction }
}

/** Đưa hai thời điểm về cùng thang đơn vị nguyên. */
export function toScaled(a: Instant, b: Instant): { a: bigint; b: bigint; unit: bigint } {
  const scale = Math.max(a.fraction.length, b.fraction.length)
  const unit = 10n ** BigInt(scale)
  const conv = (x: Instant) =>
    x.seconds * unit + (x.fraction === '' ? 0n : BigInt(x.fraction.padEnd(scale, '0')))
  return { a: conv(a), b: conv(b), unit }
}

/** Chia lấy phần nguyên làm tròn xuống (đúng cả với số âm). */
export function floorDiv(n: bigint, d: bigint): bigint {
  const q = n / d
  return n % d !== 0n && n < 0n !== d < 0n ? q - 1n : q
}

/** Chia làm tròn lên cho n ≥ 0, d > 0. */
export function ceilDiv(n: bigint, d: bigint): bigint {
  return (n + d - 1n) / d
}

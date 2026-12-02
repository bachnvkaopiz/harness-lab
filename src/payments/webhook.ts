import { createHmac, timingSafeEqual } from 'node:crypto'
import type {
  PaymentStatus,
  PaymentWebhookErrorCode,
  PaymentWebhookRequest,
  PaymentWebhookResponse,
} from '../../contracts/api'
import { parseInstant } from '../parking/time'

export type WebhookResult =
  | { kind: 'ok'; body: PaymentWebhookResponse }
  | { kind: 'error'; status: 400 | 401; error: PaymentWebhookErrorCode }
  /** Chữ ký đúng nhưng body không phải JSON: để Express xử lý mặc định (quy ước chung). */
  | { kind: 'invalid-json'; cause: unknown }

/** R9: kho payment_id đã nhận, sống trong bộ nhớ. */
export interface PaymentStore {
  has(paymentId: string): boolean
  add(payment: PaymentWebhookRequest): void
  /** Các webhook đã ghi nhận (mỗi payment_id một lần, lần đầu – R9). Dùng cho báo cáo M6. */
  list(): readonly PaymentWebhookRequest[]
}

export function createPaymentStore(): PaymentStore {
  const payments = new Map<string, PaymentWebhookRequest>()
  return {
    has: (id) => payments.has(id),
    add: (p) => {
      payments.set(p.payment_id, p)
    },
    list: () => [...payments.values()],
  }
}

const SIGNATURE_RE = /^[0-9a-f]{64}$/

/** R7: X-Signature = hex chữ thường của HMAC-SHA256(raw body, secret). */
export function verifySignature(
  rawBody: Buffer,
  signature: unknown,
  secret: string | undefined,
): boolean {
  if (!secret) return false
  if (typeof signature !== 'string' || !SIGNATURE_RE.test(signature)) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

const STATUSES: readonly PaymentStatus[] = ['SUCCESS', 'FAILED']

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0
}

/** R8: body phải đúng kiểu PaymentWebhookRequest. */
export function parsePayload(body: unknown): PaymentWebhookRequest | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const b = body as Record<string, unknown>
  if (!isNonEmptyString(b.payment_id) || !isNonEmptyString(b.ticket_id)) return null
  if (typeof b.amount !== 'number' || !Number.isInteger(b.amount) || b.amount <= 0) return null
  if (!STATUSES.includes(b.status as PaymentStatus)) return null
  if (parseInstant(b.paid_at) === null) return null
  return {
    payment_id: b.payment_id,
    ticket_id: b.ticket_id,
    amount: b.amount,
    status: b.status as PaymentStatus,
    paid_at: b.paid_at as string,
  }
}

/**
 * Xử lý webhook KPay. Thứ tự: chữ ký trên raw body (R7) → parse JSON → body (R8) → chống trùng (R9).
 */
export function handlePaymentWebhook(
  input: { rawBody: Buffer; signature: unknown; secret: string | undefined },
  store: PaymentStore,
): WebhookResult {
  if (!verifySignature(input.rawBody, input.signature, input.secret)) {
    return { kind: 'error', status: 401, error: 'INVALID_SIGNATURE' }
  }

  let body: unknown
  try {
    body = JSON.parse(input.rawBody.toString('utf8'))
  } catch (cause) {
    return { kind: 'invalid-json', cause }
  }

  const payment = parsePayload(body)
  if (!payment) return { kind: 'error', status: 400, error: 'INVALID_PAYLOAD' }

  if (store.has(payment.payment_id)) {
    return { kind: 'ok', body: { received: true, duplicate: true } }
  }
  store.add(payment)
  return { kind: 'ok', body: { received: true, duplicate: false } }
}

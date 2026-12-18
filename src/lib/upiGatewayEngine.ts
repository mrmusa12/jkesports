import crypto from 'node:crypto';

export interface UpiGatewayConfig {
  baseUrl: string;
  merchantApiKey: string;
  merchantApiSecret: string;
  webhookSecret: string;
  liveEnabled: boolean;
  isConfigured: boolean;
  configErrors: string[];
}

export interface UpiGatewayOrder {
  orderId: string;
  clientOrderId: string;
  amount: number;
  currency: string;
  status: string;
  paymentUrl: string;
  expiresAt?: string;
  raw: Record<string, unknown>;
}

export interface UpiGatewayWebhook {
  eventId: string;
  eventSequence: number;
  event: string;
  occurredAt?: string;
  data: {
    order_id: string;
    client_order_id?: string;
    amount: number | string;
    currency: string;
    status: string;
    environment: string;
    utr?: string | null;
    verified_by?: string | null;
    [key: string]: unknown;
  };
}

export function getUpiGatewayConfig(): UpiGatewayConfig {
  const rawBaseUrl = (process.env.UPI_GATEWAY_BASE_URL || '').trim().replace(/\\/+$/, '');
  const merchantApiKey = (process.env.UPI_GATEWAY_MERCHANT_API_KEY || '').trim();
  const merchantApiSecret = (process.env.UPI_GATEWAY_MERCHANT_API_SECRET || '').trim();
  const webhookSecret = (process.env.UPI_GATEWAY_WEBHOOK_SECRET || '').trim();
  const liveEnabled = (process.env.UPI_GATEWAY_LIVE_ENABLED || '').trim().toLowerCase() === 'true';
  const configErrors: string[] = [];
  let baseUrl = '';

  if (rawBaseUrl) {
    try {
      const parsed = new URL(rawBaseUrl);
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) {
        configErrors.push('UPI_GATEWAY_BASE_URL must use HTTPS.');
      } else {
        baseUrl = parsed.origin + parsed.pathname.replace(/\\/+$/, '');
      }
    } catch {
      configErrors.push('UPI_GATEWAY_BASE_URL is not a valid URL.');
    }
  } else {
    configErrors.push('UPI_GATEWAY_BASE_URL is missing.');
  }
  if (!merchantApiKey) configErrors.push('UPI_GATEWAY_MERCHANT_API_KEY is missing.');
  if (!merchantApiSecret) configErrors.push('UPI_GATEWAY_MERCHANT_API_SECRET is missing.');
  if (webhookSecret.length < 12) configErrors.push('UPI_GATEWAY_WEBHOOK_SECRET must contain at least 12 characters.');

  return {
    baseUrl,
    merchantApiKey,
    merchantApiSecret,
    webhookSecret,
    liveEnabled,
    isConfigured: Boolean(baseUrl && merchantApiKey && merchantApiSecret && webhookSecret.length >= 12),
    configErrors,
  };
}

function authHeaders(config: UpiGatewayConfig): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Api-Key': config.merchantApiKey,
    'X-Api-Secret': config.merchantApiSecret,
  };
}

async function readGatewayJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`UPI Gateway returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!response.ok || payload.success !== true || !payload.data || typeof payload.data !== 'object') {
    const message = typeof payload.message === 'string'
      ? payload.message
      : typeof payload.error === 'string'
        ? payload.error
        : `UPI Gateway request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return payload.data as Record<string, unknown>;
}

function normalizeOrder(data: Record<string, unknown>): UpiGatewayOrder {
  const orderId = String(data.order_id || '');
  const paymentUrl = String(data.payment_url || '');
  if (!orderId || !paymentUrl || !/^https:\/\//i.test(paymentUrl)) {
    throw new Error('UPI Gateway response is missing a valid order ID or HTTPS payment URL.');
  }
  return {
    orderId,
    clientOrderId: String(data.client_order_id || ''),
    amount: Number(data.amount),
    currency: String(data.currency || 'INR'),
    status: String(data.status || 'pending'),
    paymentUrl,
    expiresAt: typeof data.expires_at === 'string' ? data.expires_at : undefined,
    raw: data,
  };
}

export async function createUpiGatewayOrder(input: {
  config: UpiGatewayConfig;
  amountInr: number;
  clientOrderId: string;
  customerName?: string;
  customerEmail?: string;
  customerMobile?: string;
  note?: string;
  redirectUrl?: string;
}): Promise<UpiGatewayOrder> {
  if (!input.config.isConfigured) throw new Error('UPI Gateway credentials are not configured.');
  const endpoint = `${input.config.baseUrl}/api/v1/orders`;
  const body = {
    amount: input.amountInr,
    client_order_id: input.clientOrderId,
    customer_name: input.customerName || undefined,
    customer_email: input.customerEmail || undefined,
    customer_mobile: input.customerMobile || undefined,
    note: input.note || 'JK ESPORTS wallet deposit',
    redirect_url: input.redirectUrl || undefined,
  };

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: authHeaders(input.config),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    // A network timeout can happen after the gateway has already created the order.
    // Recover by looking up the merchant's idempotent client_order_id.
    return getUpiGatewayOrder(input.config, input.clientOrderId);
  }
  try {
    const data = await readGatewayJson(response);
    return normalizeOrder(data);
  } catch (error) {
    // A duplicate client_order_id is safe to recover by fetching the same order.
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('client_order_id') || message.includes('already') || message.includes('unique')) {
      return getUpiGatewayOrder(input.config, input.clientOrderId);
    }
    throw error;
  }
}

export async function getUpiGatewayOrder(
  config: UpiGatewayConfig,
  orderIdOrClientOrderId: string
): Promise<UpiGatewayOrder> {
  if (!config.isConfigured) throw new Error('UPI Gateway credentials are not configured.');
  const safeId = encodeURIComponent(orderIdOrClientOrderId);
  const response = await fetch(`${config.baseUrl}/api/v1/orders/${safeId}`, {
    method: 'GET',
    headers: authHeaders(config),
    signal: AbortSignal.timeout(12000),
  });
  return normalizeOrder(await readGatewayJson(response));
}

export function verifyUpiGatewayWebhook(input: {
  rawBody: Buffer;
  signatureHeader?: string;
  timestampHeader?: string;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): { valid: boolean; reason?: string; eventId?: string } {
  if (!input.secret || !Buffer.isBuffer(input.rawBody) || input.rawBody.length === 0) {
    return { valid: false, reason: 'Webhook secret or raw request body is missing.' };
  }
  const header = (input.signatureHeader || '').trim();
  const parts: Record<string, string> = {};
  for (const segment of header.split(',')) {
    const pair = segment.trim().split('=');
    if (pair.length !== 2 || !pair[0] || !pair[1] || !['t', 'v1'].includes(pair[0]) || parts[pair[0]]) {
      return { valid: false, reason: 'Malformed UPI Gateway signature header.' };
    }
    parts[pair[0]] = pair[1];
  }
  if (!/^\\d+$/.test(parts.t || '') || !/^[a-f0-9]{64}$/i.test(parts.v1 || '')) {
    return { valid: false, reason: 'Malformed UPI Gateway signature values.' };
  }
  const timestamp = Number(parts.t);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > (input.toleranceSeconds ?? 300)) {
    return { valid: false, reason: 'UPI Gateway webhook timestamp is outside the allowed window.' };
  }
  if (input.timestampHeader && Number(input.timestampHeader) !== timestamp) {
    return { valid: false, reason: 'UPI Gateway timestamp headers do not match.' };
  }
  const expected = crypto.createHmac('sha256', input.secret).update(`${timestamp}.`).update(input.rawBody).digest();
  const provided = Buffer.from(parts.v1, 'hex');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return { valid: false, reason: 'Invalid UPI Gateway webhook signature.' };
  }
  return { valid: true };
}

export function parseUpiGatewayWebhook(value: unknown): UpiGatewayWebhook | null {
  if (!value || typeof value !== 'object') return null;
  const payload = value as Record<string, unknown>;
  const data = payload.data;
  if (!data || typeof data !== 'object') return null;
  const order = data as Record<string, unknown>;
  if (
    typeof payload.event_id !== 'string' ||
    typeof payload.event !== 'string' ||
    typeof order.order_id !== 'string' ||
    !Number.isFinite(Number(order.amount)) ||
    typeof order.currency !== 'string' ||
    typeof order.status !== 'string' ||
    typeof order.environment !== 'string'
  ) return null;
  return {
    eventId: payload.event_id,
    eventSequence: Number(payload.event_sequence || 0),
    event: payload.event,
    occurredAt: typeof payload.occurred_at === 'string' ? payload.occurred_at : undefined,
    data: order as UpiGatewayWebhook['data'],
  };
}

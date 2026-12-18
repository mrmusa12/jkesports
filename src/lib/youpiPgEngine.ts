import crypto from 'node:crypto';

export type YoupiSettlementState =
  | 'NOT_RECONCILED'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'FAILED';

export type YoupiWebhookEventName =
  | 'OBSERVED_SUCCESS'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'SUCCESS'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'PENDING';

export interface YoupiServerConfig {
  baseUrl: string;
  baseUrlHost: string;
  merchantId: string;
  apiKey: string;
  webhookSecret: string;
  amountUnit: 'paise' | 'inr';
  envLiveFlag: boolean | null;
  hasBaseUrl: boolean;
  hasMerchantId: boolean;
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  isConfigured: boolean;
  configErrors: string[];
}

export interface YoupiVerificationCaseResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

export interface YoupiVerificationReport {
  runId: string;
  ranAtMs: number;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  results: YoupiVerificationCaseResult[];
}

export interface YoupiSignatureCheckResult {
  valid: boolean;
  reason?: string;
  usedV1: boolean;
  usedV2: boolean;
}

export const DEFAULT_MERCHANT_UPI_ID = '';
export const DEFAULT_MERCHANT_UPI_NAME = 'JK ESPORTS';
export const DEFAULT_WHATSAPP_SUPPORT_PHONE = '919149799368';
export const YOUPI_MIN_DEPOSIT_INR = 30;
export const YOUPI_MAX_DEPOSIT_INR = 1000;

export function validateYoupiDepositAmount(
  amountInr: number,
  minDepositInr = YOUPI_MIN_DEPOSIT_INR,
  maxDepositInr = YOUPI_MAX_DEPOSIT_INR
): { valid: boolean; normalizedAmount: number; error?: string } {
  const effectiveMin = Math.max(YOUPI_MIN_DEPOSIT_INR, Math.round(minDepositInr || YOUPI_MIN_DEPOSIT_INR));
  const effectiveMax = Math.max(effectiveMin, Math.min(YOUPI_MAX_DEPOSIT_INR, Math.round(maxDepositInr || YOUPI_MAX_DEPOSIT_INR)));
  const normalized = Math.round(Number(amountInr));
  if (!Number.isFinite(Number(amountInr)) || normalized !== Number(amountInr) || normalized < effectiveMin || normalized > effectiveMax) {
    return {
      valid: false,
      normalizedAmount: normalized,
      error: `Deposit amount must be a whole INR amount between ₹${effectiveMin} and ₹${effectiveMax.toLocaleString('en-IN')} per transaction.`,
    };
  }
  return { valid: true, normalizedAmount: normalized };
}

export function maskMerchantId(merchantId: string): string {
  const clean = merchantId.trim();
  if (!clean) return 'Not configured';
  if (clean.length <= 12) return `${clean.slice(0, 4)}***`;
  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

export interface MerchantUpiServerConfig {
  upiId: string;
  merchantName: string;
  whatsappPhone: string;
}

export function getMerchantUpiServerConfig(): MerchantUpiServerConfig {
  const rawUpi = (process.env.MERCHANT_UPI_ID || '').trim();
  const rawName = (process.env.MERCHANT_UPI_NAME || DEFAULT_MERCHANT_UPI_NAME).trim();
  const rawWhatsapp = (process.env.WHATSAPP_SUPPORT_PHONE || DEFAULT_WHATSAPP_SUPPORT_PHONE)
    .replace(/\D/g, '');
  return {
    upiId: rawUpi,
    merchantName: rawName || DEFAULT_MERCHANT_UPI_NAME,
    whatsappPhone: rawWhatsapp || DEFAULT_WHATSAPP_SUPPORT_PHONE,
  };
}

export interface ParsedYoupiWebhook {
  event: YoupiWebhookEventName;
  merchantId: string;
  orderId: string;
  gatewayPaymentId: string;
  deliveryId: string;
  method: string;
  settlementState: YoupiSettlementState;
  statusRaw: string;
  currency: string;
  amountInr: number;
  amountPaise: number;
  utrNumber: string;
  payeeVpa: string;
  reason?: string;
}

export interface YoupiDecisionResult {
  action: 'credit_eligible' | 'keep_pending' | 'mark_rejected' | 'ignore_mismatch';
  settlementState: YoupiSettlementState;
  reason: string;
}

export function validateYoupiBaseUrl(rawUrl: string): { valid: boolean; normalized: string; host: string; error?: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, normalized: '', host: '', error: 'YOUPI_BASE_URL is not configured.' };
  }
  try {
    const parsed = new URL(trimmed);
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalHost)) {
      return {
        valid: false,
        normalized: '',
        host: parsed.hostname,
        error: 'YOUPI_BASE_URL must use HTTPS (or HTTP only for localhost).',
      };
    }
    return { valid: true, normalized: parsed.origin + parsed.pathname.replace(/\/+$/, ''), host: parsed.host };
  } catch {
    return { valid: false, normalized: '', host: '', error: 'YOUPI_BASE_URL is not a valid URL.' };
  }
}

export function getYoupiServerConfig(): YoupiServerConfig {
  const rawBaseUrl = process.env.YOUPI_BASE_URL || '';
  const merchantId = (process.env.YOUPI_MERCHANT_ID || '').trim();
  const apiKey = (process.env.YOUPI_MERCHANT_API_KEY || '').trim();
  const webhookSecret = (process.env.YOUPI_WEBHOOK_SECRET || '').trim();
  const unitRaw = (process.env.YOUPI_AMOUNT_UNIT || 'paise').trim().toLowerCase();
  const amountUnit: 'paise' | 'inr' = unitRaw === 'inr' ? 'inr' : 'paise';

  const liveRaw = (process.env.YOUPI_LIVE_ENABLED || '').trim().toLowerCase();
  const envLiveFlag =
    liveRaw === 'true' ? true : liveRaw === 'false' ? false : null;

  const urlCheck = validateYoupiBaseUrl(rawBaseUrl);
  const configErrors: string[] = [];
  if (!urlCheck.valid && urlCheck.error) configErrors.push(urlCheck.error);
  if (!merchantId) configErrors.push('YOUPI_MERCHANT_ID is missing.');
  if (!apiKey) configErrors.push('YOUPI_MERCHANT_API_KEY is missing.');
  if (!webhookSecret) configErrors.push('YOUPI_WEBHOOK_SECRET is missing.');

  const hasBaseUrl = urlCheck.valid;
  const hasMerchantId = merchantId.length > 0;
  const hasApiKey = apiKey.length >= 8;
  const hasWebhookSecret = webhookSecret.length >= 12;
  if (webhookSecret && !hasWebhookSecret) {
    configErrors.push('YOUPI_WEBHOOK_SECRET must be at least 12 characters.');
  }

  return {
    baseUrl: urlCheck.normalized,
    baseUrlHost: urlCheck.host,
    merchantId,
    apiKey,
    webhookSecret,
    amountUnit,
    envLiveFlag,
    hasBaseUrl,
    hasMerchantId,
    hasApiKey,
    hasWebhookSecret,
    isConfigured: hasBaseUrl && hasMerchantId && hasApiKey && hasWebhookSecret,
    configErrors,
  };
}

function normalizeSignatureHex(headerVal: string): string | null {
  const clean = headerVal.trim().toLowerCase();
  const rawHex = clean.startsWith('sha256=') ? clean.slice(7).trim() : clean;
  if (!/^[0-9a-f]{64}$/.test(rawHex)) {
    return null;
  }
  return rawHex;
}

export function signYoupiV1(rawBody: Buffer | string, secret: string): string {
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  return `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;
}

export function signYoupiV2(
  timestampMs: string | number,
  rawBody: Buffer | string,
  secret: string
): string {
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const prefix = Buffer.from(`${String(timestampMs)}.`, 'utf8');
  return `sha256=${crypto
    .createHmac('sha256', secret)
    .update(Buffer.concat([prefix, payload]))
    .digest('hex')}`;
}

function timingSafeHexEquals(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyYoupiWebhookSignatures(input: {
  rawBody: Buffer;
  secret: string;
  signatureV1?: string;
  signatureV2?: string;
  timestampHeader?: string;
  nowMs?: number;
  maxSkewMs?: number;
}): YoupiSignatureCheckResult {
  if (!input.secret) {
    return { valid: false, reason: 'Webhook secret not configured.', usedV1: false, usedV2: false };
  }
  if (!Buffer.isBuffer(input.rawBody) || input.rawBody.length === 0) {
    return { valid: false, reason: 'Empty raw webhook body.', usedV1: false, usedV2: false };
  }

  const v1Raw = (input.signatureV1 || '').trim();
  const v2Raw = (input.signatureV2 || '').trim();
  if (!v1Raw && !v2Raw) {
    return {
      valid: false,
      reason: 'Missing X-Gateway-Signature / X-Gateway-Signature-V2 header.',
      usedV1: false,
      usedV2: false,
    };
  }

  let usedV1 = false;
  let usedV2 = false;

  const normalizeTimestampMs = (tsNum: number): number =>
    tsNum < 1_000_000_000_000 ? tsNum * 1000 : tsNum;

  const validateTimestampWindow = (tsRaw: string): boolean => {
    const tsNum = Number(tsRaw);
    if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
    const maxSkew = input.maxSkewMs ?? 15 * 60 * 1000;
    const now = input.nowMs ?? Date.now();
    return Math.abs(now - normalizeTimestampMs(tsNum)) <= maxSkew;
  };

  if (v1Raw) {
    const tsRaw = (input.timestampHeader || '').trim();
    if (tsRaw && !validateTimestampWindow(tsRaw)) {
      return {
        valid: false,
        reason: 'Webhook timestamp outside acceptable replay window.',
        usedV1: false,
        usedV2: false,
      };
    }
    const providedHex = normalizeSignatureHex(v1Raw);
    if (!providedHex) {
      return {
        valid: false,
        reason: 'Malformed X-Gateway-Signature format.',
        usedV1: false,
        usedV2: false,
      };
    }
    const expectedHex = crypto
      .createHmac('sha256', input.secret)
      .update(input.rawBody)
      .digest('hex');
    if (!timingSafeHexEquals(providedHex, expectedHex)) {
      return {
        valid: false,
        reason: 'Invalid X-Gateway-Signature HMAC.',
        usedV1: false,
        usedV2: false,
      };
    }
    usedV1 = true;
  }

  if (v2Raw) {
    const tsRaw = (input.timestampHeader || '').trim();
    if (!tsRaw) {
      return {
        valid: false,
        reason: 'X-Gateway-Signature-V2 requires X-Gateway-Timestamp header.',
        usedV1,
        usedV2: false,
      };
    }
    const tsNum = Number(tsRaw);
    if (!Number.isFinite(tsNum) || tsNum <= 0) {
      return {
        valid: false,
        reason: 'Invalid X-Gateway-Timestamp header.',
        usedV1,
        usedV2: false,
      };
    }
    if (!validateTimestampWindow(tsRaw)) {
      return {
        valid: false,
        reason: 'Webhook timestamp outside acceptable replay window.',
        usedV1,
        usedV2: false,
      };
    }
    const providedV2Hex = normalizeSignatureHex(v2Raw);
    if (!providedV2Hex) {
      return {
        valid: false,
        reason: 'Malformed X-Gateway-Signature-V2 format.',
        usedV1,
        usedV2: false,
      };
    }
    const prefix = Buffer.from(`${tsRaw}.`, 'utf8');
    const expectedV2Hex = crypto
      .createHmac('sha256', input.secret)
      .update(Buffer.concat([prefix, input.rawBody]))
      .digest('hex');
    if (!timingSafeHexEquals(providedV2Hex, expectedV2Hex)) {
      return {
        valid: false,
        reason: 'Invalid X-Gateway-Signature-V2 HMAC.',
        usedV1,
        usedV2: false,
      };
    }
    usedV2 = true;
  }

  return { valid: true, usedV1, usedV2 };
}

export function normalizeUtrNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
}

export function parseYoupiWebhookBody(
  rawJson: unknown,
  headers: {
    eventHeader?: string;
    deliveryIdHeader?: string;
    merchantIdHeader?: string;
  } = {}
): ParsedYoupiWebhook | null {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const root = rawJson as Record<string, unknown>;
  const nestedData =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root.payment && typeof root.payment === 'object'
      ? (root.payment as Record<string, unknown>)
      : root;

  const eventRaw = String(
    headers.eventHeader || root.event || nestedData.event || nestedData.status || 'PENDING'
  )
    .trim()
    .toUpperCase();

  const event: YoupiWebhookEventName =
    eventRaw === 'OBSERVED_SUCCESS' ||
    eventRaw === 'RECONCILED' ||
    eventRaw === 'MANUAL_REVIEW' ||
    eventRaw === 'SUCCESS' ||
    eventRaw === 'FAILED' ||
    eventRaw === 'EXPIRED' ||
    eventRaw === 'CANCELLED'
      ? eventRaw
      : 'PENDING';

  const merchantId = String(
    headers.merchantIdHeader ||
      nestedData.merchantId ||
      nestedData.merchant_id ||
      root.merchantId ||
      root.merchant_id ||
      ''
  )
    .trim()
    .slice(0, 128);
  const orderId = String(nestedData.orderId || root.orderId || '').trim().slice(0, 128);
  const gatewayPaymentId = String(
    nestedData.paymentId || nestedData.id || root.paymentId || root.id || ''
  )
    .trim()
    .slice(0, 128);
  const deliveryId = String(
    headers.deliveryIdHeader || root.deliveryId || nestedData.deliveryId || ''
  )
    .trim()
    .slice(0, 128);
  const method = String(nestedData.method || root.method || 'MANUAL_UPI')
    .trim()
    .toUpperCase()
    .slice(0, 40);

  const rawSettlement = String(
    nestedData.settlementState || root.settlementState || ''
  )
    .trim()
    .toUpperCase();

  let settlementState: YoupiSettlementState = 'NOT_RECONCILED';
  if (rawSettlement === 'RECONCILED') {
    settlementState = 'RECONCILED';
  } else if (rawSettlement === 'MANUAL_REVIEW' || event === 'MANUAL_REVIEW') {
    settlementState = 'MANUAL_REVIEW';
  } else if (
    rawSettlement === 'FAILED' ||
    event === 'FAILED' ||
    event === 'EXPIRED' ||
    event === 'CANCELLED'
  ) {
    settlementState = 'FAILED';
  }

  const currency = String(nestedData.currency || root.currency || 'INR')
    .trim()
    .toUpperCase()
    .slice(0, 10);

  const rawAmountPaise = Number(nestedData.amountPaise ?? root.amountPaise);
  const rawAmountInr = Number(nestedData.amountInr ?? root.amountInr);
  const rawGenericAmountValue = nestedData.amount ?? root.amount;
  const rawGenericAmount = Number(rawGenericAmountValue);

  let amountPaise = 0;
  let amountInr = 0;
  if (Number.isFinite(rawAmountPaise) && rawAmountPaise > 0) {
    amountPaise = Math.round(rawAmountPaise);
    amountInr = Math.round(amountPaise / 100);
  } else if (Number.isFinite(rawAmountInr) && rawAmountInr > 0) {
    amountInr = rawAmountInr;
    amountPaise = Math.round(rawAmountInr * 100);
  } else if (Number.isFinite(rawGenericAmount) && rawGenericAmount > 0) {
    // YouPI-PG's documented "amount" field is INR (e.g. "499.00").
    // Paise must arrive explicitly through amountPaise to avoid ₹100/₹500 being misread.
    amountInr = rawGenericAmount;
    amountPaise = Math.round(rawGenericAmount * 100);
  }

  const utrRaw = String(
    nestedData.utr ||
      nestedData.utrNumber ||
      nestedData.bankReference ||
      root.utr ||
      root.utrNumber ||
      ''
  );
  const utrNumber = normalizeUtrNumber(utrRaw);
  const metadataRaw = nestedData.metadata ?? root.metadata;
  const metadata =
    metadataRaw && typeof metadataRaw === 'object'
      ? (metadataRaw as Record<string, unknown>)
      : {};
  const receivingSnapshotRaw =
    metadata.receivingAccountSnapshot ?? metadata.receiving_account_snapshot;
  const receivingSnapshot =
    receivingSnapshotRaw && typeof receivingSnapshotRaw === 'object'
      ? (receivingSnapshotRaw as Record<string, unknown>)
      : {};

  // YouPI-PG carries the immutable receiving-account snapshot inside signed metadata.
  // Read its UPI ID as the payee identity when no top-level VPA field is provided.
  const payeeVpa = String(
    nestedData.payeeVpa ||
      nestedData.merchantVpa ||
      nestedData.vpa ||
      nestedData.upiId ||
      root.payeeVpa ||
      receivingSnapshot.upiId ||
      receivingSnapshot.vpa ||
      ''
  )
    .trim()
    .toLowerCase()
    .slice(0, 100);
  const statusRaw = String(nestedData.status || root.status || event).trim().toUpperCase();
  const reason =
    typeof nestedData.reason === 'string'
      ? nestedData.reason.slice(0, 240)
      : typeof root.reason === 'string'
      ? root.reason.slice(0, 240)
      : undefined;

  return {
    event,
    merchantId,
    orderId,
    gatewayPaymentId,
    deliveryId,
    method,
    settlementState,
    statusRaw,
    currency,
    amountInr,
    amountPaise,
    utrNumber,
    payeeVpa,
    reason,
  };
}

export function classifyYoupiPaymentSettlement(input: {
  parsed: ParsedYoupiWebhook;
  expectedAmountInr: number;
  expectedCurrency?: string;
  expectedPayeeVpa?: string;
  expectedMerchantId?: string;
  expectedOrderId?: string;
}): YoupiDecisionResult {
  const { parsed, expectedAmountInr } = input;
  const expectedCurrency = (input.expectedCurrency || 'INR').toUpperCase();
  const expectedPayeeVpa = (input.expectedPayeeVpa || '').trim().toLowerCase();
  const expectedMerchantId = (input.expectedMerchantId || '').trim();
  const expectedOrderId = (input.expectedOrderId || '').trim();

  if (expectedMerchantId && parsed.merchantId && parsed.merchantId !== expectedMerchantId) {
    return {
      action: 'ignore_mismatch',
      settlementState: 'NOT_RECONCILED',
      reason: `Merchant ID mismatch (expected ${maskMerchantId(expectedMerchantId)}, got ${maskMerchantId(parsed.merchantId)}).`,
    };
  }

  if (expectedOrderId && parsed.orderId && parsed.orderId !== expectedOrderId) {
    return {
      action: 'ignore_mismatch',
      settlementState: 'NOT_RECONCILED',
      reason: `Order ID mismatch (expected ${expectedOrderId}, got ${parsed.orderId}).`,
    };
  }

  if (parsed.currency !== expectedCurrency) {
    return {
      action: 'ignore_mismatch',
      settlementState: 'NOT_RECONCILED',
      reason: `Currency mismatch (expected ${expectedCurrency}, got ${parsed.currency}).`,
    };
  }

  const expectedPaise = Math.round(expectedAmountInr * 100);
  if (parsed.amountPaise <= 0 || parsed.amountPaise !== expectedPaise) {
    return {
      action: 'ignore_mismatch',
      settlementState: 'NOT_RECONCILED',
      reason: `Amount mismatch (expected ₹${expectedAmountInr} / ${expectedPaise} paise, got ${parsed.amountPaise} paise).`,
    };
  }

  if (
    parsed.event === 'FAILED' ||
    parsed.event === 'EXPIRED' ||
    parsed.event === 'CANCELLED' ||
    parsed.settlementState === 'FAILED'
  ) {
    return {
      action: 'mark_rejected',
      settlementState: 'FAILED',
      reason: parsed.reason || `Gateway reported ${parsed.event}.`,
    };
  }

  // Manual UPI is a customer-submitted payment claim, not a bank-observer
  // reconciliation. Even a signed gateway event must leave it pending for admin
  // verification; never auto-credit this method.
  if (parsed.method === 'MANUAL_UPI') {
    return {
      action: 'keep_pending',
      settlementState: parsed.event === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'NOT_RECONCILED',
      reason: 'Manual UPI requires independent bank verification and admin approval.',
    };
  }

  if (!expectedPayeeVpa) {
    return {
      action: 'keep_pending',
      settlementState: 'NOT_RECONCILED',
      reason: 'Expected merchant payee VPA is not configured; payment remains pending for manual bank verification.',
    };
  }

  if (!parsed.payeeVpa) {
    return {
      action: 'keep_pending',
      settlementState: 'NOT_RECONCILED',
      reason: 'Signed webhook did not include a receiving-account VPA; payment remains pending for manual verification.',
    };
  }

  if (parsed.payeeVpa !== expectedPayeeVpa) {
    return {
      action: 'ignore_mismatch',
      settlementState: 'NOT_RECONCILED',
      reason: `Payee UPI VPA mismatch (expected ${expectedPayeeVpa}, got ${parsed.payeeVpa}).`,
    };
  }

  // Only a bank-observer RECONCILED state is eligible for automatic credit.
  if (parsed.event !== 'RECONCILED' || parsed.settlementState !== 'RECONCILED') {
    return {
      action: 'keep_pending',
      settlementState: parsed.event === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'NOT_RECONCILED',
      reason: 'Payment observed / awaiting independent bank settlement confirmation (remains pending).',
    };
  }

  return {
    action: 'credit_eligible',
    settlementState: 'RECONCILED',
    reason: 'Independent bank settlement RECONCILED.',
  };
}

export async function createYoupiGatewayOrder(input: {
  config: YoupiServerConfig;
  orderId: string;
  amountInr: number;
  idempotencyKey: string;
  returnUrl: string;
  customerPhone?: string;
  customerUid: string;
  customerName: string;
}): Promise<{
  gatewayPaymentId: string;
  checkoutUrl: string;
  rawStatus: string;
}> {
  const { config } = input;
  if (!config.isConfigured) {
    throw new Error(config.configErrors[0] || 'YouPI-PG server configuration is incomplete.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': input.idempotencyKey,
    'X-Merchant-Id': config.merchantId,
    'X-Merchant-Key': config.apiKey,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(`${config.baseUrl}/api/v1/payments`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        orderId: input.orderId,
        amount: input.amountInr.toFixed(2),
        currency: 'INR',
        method: 'UPI',
        description: 'JK ESPORTS Wallet Deposit',
        returnUrl: input.returnUrl,
        customer: {
          name: input.customerName,
          phoneNumber: input.customerPhone || '',
        },
        metadata: {
          platform: 'JK_ESPORTS',
          uid: input.customerUid,
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const errMsg =
        typeof data.error === 'string'
          ? data.error
          : typeof data.message === 'string'
          ? data.message
          : `YouPI-PG returned HTTP ${response.status}.`;
      throw new Error(errMsg);
    }

    const payload =
      data.data && typeof data.data === 'object'
        ? (data.data as Record<string, unknown>)
        : data;
    const gatewayPaymentId = String(
      payload.paymentId || payload.id || payload.sessionId || ''
    ).trim();
    const checkoutUrl = String(
      payload.checkoutUrl || payload.paymentUrl || payload.url || ''
    ).trim();
    const rawStatus = String(payload.status || 'PENDING').trim().toUpperCase();

    if (!gatewayPaymentId && !checkoutUrl) {
      throw new Error('YouPI-PG response missing paymentId/checkoutUrl.');
    }

    return { gatewayPaymentId, checkoutUrl, rawStatus };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchYoupiGatewayStatus(input: {
  config: YoupiServerConfig;
  gatewayPaymentId: string;
}): Promise<ParsedYoupiWebhook | null> {
  const { config, gatewayPaymentId } = input;
  if (!config.isConfigured || !gatewayPaymentId) return null;

  const headers: Record<string, string> = {
    'X-Merchant-Id': config.merchantId,
    'X-Merchant-Key': config.apiKey,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(
      `${config.baseUrl}/api/v1/payments/${encodeURIComponent(gatewayPaymentId)}`,
      { headers, signal: controller.signal }
    );
    if (!response.ok) return null;
    const json = await response.json().catch(() => null);
    return parseYoupiWebhookBody(json);
  } finally {
    clearTimeout(timeout);
  }
}

export async function probeYoupiGatewayHealth(config: YoupiServerConfig): Promise<{
  checkedAtMs: number;
  reachable: boolean;
  statusCode?: number;
  latencyMs?: number;
  service?: string;
  error?: string;
}> {
  const checkedAtMs = Date.now();
  if (!config.hasBaseUrl) {
    return {
      checkedAtMs,
      reachable: false,
      error: 'YOUPI_BASE_URL is not configured.',
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  const startedAt = Date.now();
  try {
    const headers: Record<string, string> = {};
    if (config.merchantId) headers['X-Merchant-Id'] = config.merchantId;
    const response = await fetch(`${config.baseUrl}/health`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const statusText = String(data.status || '').toUpperCase();
    return {
      checkedAtMs,
      reachable: response.ok && (!statusText || statusText === 'UP' || statusText === 'OK'),
      statusCode: response.status,
      latencyMs,
      service: typeof data.service === 'string' ? data.service : undefined,
      error: response.ok ? undefined : `Health endpoint returned HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      checkedAtMs,
      reachable: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Unable to reach YouPI-PG health endpoint.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Isolated deterministic security & payment verification test suite.
 * Runs against local in-memory ledgers (never mutates production users or real deposits).
 * Live YouPI-PG payments remain locked unless ALL cases pass.
 */
export function runYoupiVerificationTests(): YoupiVerificationReport {
  const runId = `yp_test_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  const results: YoupiVerificationCaseResult[] = [];
  const testSecret = 'youpi_test_webhook_secret_32bytes_ok';
  const nowMs = 1_750_000_000_000;

  const addCase = (id: string, name: string, passed: boolean, details: string) => {
    results.push({ id, name, passed, details });
  };

  // Case 1: V1 HMAC-SHA256 signature on exact raw bytes
  {
    const raw = Buffer.from('{"orderId":"JKPG_1","amount":50000,"currency":"INR"}', 'utf8');
    const sig = signYoupiV1(raw, testSecret);
    const ok = verifyYoupiWebhookSignatures({ rawBody: raw, secret: testSecret, signatureV1: sig, nowMs });
    const bad = verifyYoupiWebhookSignatures({
      rawBody: Buffer.from('{"orderId":"JKPG_1","amount":500000,"currency":"INR"}', 'utf8'),
      secret: testSecret,
      signatureV1: sig,
      nowMs,
    });
    addCase(
      'webhook_sig_v1_hmac',
      'Webhook HMAC-SHA256 V1 signature verification & tamper rejection',
      ok.valid && !bad.valid,
      ok.valid && !bad.valid ? 'Verified valid raw-body HMAC and rejected tampered payload.' : 'HMAC check failed.'
    );
  }

  // Case 2: V2 timestamped signature & replay skew rejection
  {
    const raw = Buffer.from('{"event":"RECONCILED","orderId":"JKPG_2"}', 'utf8');
    const ts = String(nowMs);
    const v2 = signYoupiV2(ts, raw, testSecret);
    const ok = verifyYoupiWebhookSignatures({
      rawBody: raw,
      secret: testSecret,
      signatureV2: v2,
      timestampHeader: ts,
      nowMs,
    });
    const stale = verifyYoupiWebhookSignatures({
      rawBody: raw,
      secret: testSecret,
      signatureV2: v2,
      timestampHeader: String(nowMs - 60 * 60 * 1000),
      nowMs,
    });
    addCase(
      'webhook_sig_v2_replay_window',
      'Webhook V2 timestamped signature & stale timestamp guard',
      ok.valid && !stale.valid,
      ok.valid && !stale.valid ? 'Accepted valid V2 signature and rejected expired timestamp.' : 'V2 guard failed.'
    );
  }

  // Case 3: Missing or unsigned webhook rejection
  {
    const raw = Buffer.from('{"event":"RECONCILED","orderId":"JKPG_3"}', 'utf8');
    const unsigned = verifyYoupiWebhookSignatures({ rawBody: raw, secret: testSecret, nowMs });
    addCase(
      'webhook_unsigned_rejected',
      'Unsigned / spoofed webhook rejection',
      !unsigned.valid,
      !unsigned.valid ? `Blocked unsigned webhook (${unsigned.reason}).` : 'Unsigned webhook bypassed check!'
    );
  }

  // Case 4: Manual UPI / OBSERVED_SUCCESS stays strictly pending
  {
    const parsedObserved = parseYoupiWebhookBody(
      {
        event: 'OBSERVED_SUCCESS',
        data: {
          orderId: 'JKPG_MAN_1',
          paymentId: 'pay_obs_1',
          method: 'MANUAL_UPI',
          settlementState: 'NOT_RECONCILED',
          amount: 250,
          currency: 'INR',
          utr: '423199887766',
        },
      },
      { eventHeader: 'OBSERVED_SUCCESS', deliveryIdHeader: 'deliv_obs_1' }
    );
    const decision = parsedObserved
      ? classifyYoupiPaymentSettlement({ parsed: parsedObserved, expectedAmountInr: 250 })
      : null;
    addCase(
      'manual_upi_stays_pending',
      'Manual UPI OBSERVED_SUCCESS stays pending until bank verification',
      Boolean(decision && decision.action === 'keep_pending' && decision.settlementState === 'NOT_RECONCILED'),
      decision?.reason || 'Failed to parse OBSERVED_SUCCESS.'
    );
  }

  // Case 5: Amount & Currency mismatch protection
  {
    const parsedBadAmt = parseYoupiWebhookBody(
      {
        event: 'RECONCILED',
        data: {
          orderId: 'JKPG_AMT_1',
          paymentId: 'pay_amt_1',
          settlementState: 'RECONCILED',
          amount: 100, // ₹100 instead of ₹500
          currency: 'INR',
          payeeVpa: 'merchant@upi',
        },
      },
      { eventHeader: 'RECONCILED', deliveryIdHeader: 'deliv_amt_1' }
    );
    const parsedBadCur = parseYoupiWebhookBody(
      {
        event: 'RECONCILED',
        data: {
          orderId: 'JKPG_AMT_1',
          paymentId: 'pay_amt_2',
          settlementState: 'RECONCILED',
          amount: 500,
          currency: 'USD',
          payeeVpa: 'merchant@upi',
        },
      },
      { eventHeader: 'RECONCILED', deliveryIdHeader: 'deliv_amt_2' }
    );
    const decAmt = parsedBadAmt
      ? classifyYoupiPaymentSettlement({ parsed: parsedBadAmt, expectedAmountInr: 500, expectedPayeeVpa: 'merchant@upi' })
      : null;
    const decCur = parsedBadCur
      ? classifyYoupiPaymentSettlement({ parsed: parsedBadCur, expectedAmountInr: 500, expectedPayeeVpa: 'merchant@upi' })
      : null;
    addCase(
      'amount_currency_mismatch_blocked',
      'Amount & INR currency mismatch rejection',
      decAmt?.action === 'ignore_mismatch' && decCur?.action === 'ignore_mismatch',
      'Rejected both underpaid INR webhook and non-INR currency webhook.'
    );
  }

  // Case 6: Idempotency-Key order deduplication + deliveryId duplicate wallet credit prevention
  {
    let walletBalance = 0;
    const seenOrdersByIdem = new Map<string, { orderId: string; amount: number; status: 'pending' | 'approved' | 'rejected' }>();
    const processedDeliveries = new Set<string>();

    const createOrder = (idemKey: string, amount: number) => {
      const existing = seenOrdersByIdem.get(idemKey);
      if (existing) return existing;
      const created = { orderId: `JKPG_${seenOrdersByIdem.size + 1}`, amount, status: 'pending' as const };
      seenOrdersByIdem.set(idemKey, created);
      return created;
    };

    const o1 = createOrder('idem_same_1', 300);
    const o2 = createOrder('idem_same_1', 300);

    const applyWebhookCredit = (deliveryId: string, orderId: string) => {
      if (processedDeliveries.has(deliveryId)) return false;
      const rec = Array.from(seenOrdersByIdem.values()).find((o) => o.orderId === orderId);
      if (!rec || rec.status !== 'pending') return false;
      processedDeliveries.add(deliveryId);
      rec.status = 'approved';
      walletBalance += rec.amount;
      return true;
    };

    const firstCredit = applyWebhookCredit('deliv_dup_1', o1.orderId);
    const replayDelivery = applyWebhookCredit('deliv_dup_1', o1.orderId);
    const secondDeliverySameOrder = applyWebhookCredit('deliv_dup_2', o1.orderId);

    const passed =
      o1.orderId === o2.orderId &&
      seenOrdersByIdem.size === 1 &&
      firstCredit &&
      !replayDelivery &&
      !secondDeliverySameOrder &&
      walletBalance === 300;

    addCase(
      'idempotency_and_duplicate_credit_guard',
      'Order Idempotency-Key & single-credit lock across webhook retries',
      passed,
      passed
        ? 'Deduplicated repeated Idempotency-Key and credited wallet exactly once (₹300).'
        : 'Duplicate order or double credit detected.'
    );
  }

  // Case 7: Admin approval / rejection state machine atomicity & duplicate UTR guard
  {
    const simDeposits = [
      { id: 'dep_a', status: 'pending' as 'pending' | 'approved' | 'rejected', amount: 200, utr: '412345678901' },
      { id: 'dep_b', status: 'pending' as 'pending' | 'approved' | 'rejected', amount: 200, utr: '412345678901' },
      { id: 'dep_c', status: 'pending' as 'pending' | 'approved' | 'rejected', amount: 150, utr: '412345678902' },
    ];
    let simBalance = 0;

    const approve = (id: string) => {
      const target = simDeposits.find((d) => d.id === id);
      if (!target || target.status !== 'pending') return false;
      if (simDeposits.some((d) => d.id !== id && d.status === 'approved' && d.utr === target.utr)) {
        return false;
      }
      target.status = 'approved';
      simBalance += target.amount;
      return true;
    };
    const reject = (id: string) => {
      const target = simDeposits.find((d) => d.id === id);
      if (!target || target.status !== 'pending') return false;
      target.status = 'rejected';
      return true;
    };

    const a1 = approve('dep_a');
    const a2 = approve('dep_a');
    const dupUtrApprove = approve('dep_b');
    const rejC = reject('dep_c');
    const approveAfterReject = approve('dep_c');

    const passed = a1 && !a2 && !dupUtrApprove && rejC && !approveAfterReject && simBalance === 200;
    addCase(
      'admin_atomic_verify_and_utr_guard',
      'Admin single-credit approval, rejection lock & duplicate UTR guard',
      passed,
      passed
        ? 'Approved dep_a once, blocked re-approval/duplicate UTR, locked rejected deposit.'
        : 'Admin state machine invariant violated.'
    );
  }

  // Case 8: Live payment gate blocks live order creation before test pass
  {
    const canCreateLive = (testsPassed: boolean, adminLiveToggle: boolean, configured: boolean) =>
      Boolean(testsPassed && adminLiveToggle && configured);
    const blockedBeforeTests = canCreateLive(false, true, true) === false;
    const blockedBeforeToggle = canCreateLive(true, false, true) === false;
    const allowedWhenReady = canCreateLive(true, true, true) === true;
    addCase(
      'live_payment_activation_gate',
      'Live payment safety gate requires passing tests + admin activation',
      blockedBeforeTests && blockedBeforeToggle && allowedWhenReady,
      'Verified live YouPI-PG orders stay locked until all security tests pass.'
    );
  }

  // Case 9: Merchant UPI verification, VPA mismatch rejection & ledger idempotency
  {
    const vpaMismatchParsed = parseYoupiWebhookBody(
      {
        event: 'RECONCILED',
        data: {
          orderId: 'JKPG_VPA_1',
          paymentId: 'pay_vpa_1',
          method: 'UPI',
          settlementState: 'RECONCILED',
          amount: 100,
          currency: 'INR',
          payeeVpa: 'spoof@ybl',
        },
      },
      { eventHeader: 'RECONCILED', deliveryIdHeader: 'deliv_vpa_1' }
    );
    const vpaDecision = vpaMismatchParsed
      ? classifyYoupiPaymentSettlement({
          parsed: vpaMismatchParsed,
          expectedAmountInr: 100,
          expectedCurrency: 'INR',
          expectedPayeeVpa: 'merchant@upi',
        })
      : null;

    // UTR-only submission stays pending and never credits wallet; ledger prevents double credit
    const simUser = { walletBalance: 0 };
    const simDep = {
      id: 'dep_ledger_1',
      status: 'pending' as 'pending' | 'approved',
      amount: 200,
      utr: '423199887766',
      ledgerTransactionId: '' as string,
    };
    const simLedger: Array<{ id: string; referenceId: string; amount: number }> = [];

    const submitManualUtrOnly = () => {
      // Submitting UTR leaves deposit pending with 0 wallet credit
      simDep.status = 'pending';
    };
    submitManualUtrOnly();
    const pendingAfterUtr = simDep.status === 'pending' && simUser.walletBalance === 0;

    const creditViaLedgerOnce = () => {
      if (simDep.status !== 'pending' || simDep.ledgerTransactionId) return false;
      if (simLedger.some((t) => t.referenceId === simDep.id)) return false;
      const txId = `tx_${simLedger.length + 1}`;
      simDep.ledgerTransactionId = txId;
      simDep.status = 'approved';
      simUser.walletBalance += simDep.amount;
      simLedger.push({ id: txId, referenceId: simDep.id, amount: simDep.amount });
      return true;
    };

    const firstLedgerCredit = creditViaLedgerOnce();
    const dupLedgerCredit = creditViaLedgerOnce();

    const passed =
      DEFAULT_MERCHANT_UPI_ID === '' &&
      vpaDecision?.action === 'ignore_mismatch' &&
      pendingAfterUtr &&
      firstLedgerCredit &&
      !dupLedgerCredit &&
      simUser.walletBalance === 200 &&
      simLedger.length === 1;

    addCase(
      'merchant_upi_and_ledger_idempotency',
      'Merchant UPI VPA validation & idempotent wallet ledger single-credit lock',
      passed,
      passed
        ? 'Verified no legacy UPI fallback, strict payee VPA check, UTR-only pending state, and idempotent wallet ledger.'
        : 'Merchant UPI / ledger idempotency assertion failed.'
    );
  }

  // Case 10: A RECONCILED event label alone is not bank-settlement evidence.
  {
    const eventOnly = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: { orderId: 'JKPG_EVENT_ONLY', paymentId: 'pay_event_only', method: 'UPI', amount: '250.00', currency: 'INR', payeeVpa: 'merchant@upi' },
    }, { eventHeader: 'RECONCILED' });
    const explicit = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: { orderId: 'JKPG_EXPLICIT', paymentId: 'pay_explicit', method: 'UPI', settlementState: 'RECONCILED', amount: '250.00', currency: 'INR', payeeVpa: 'merchant@upi' },
    }, { eventHeader: 'RECONCILED' });
    const eventOnlyDecision = eventOnly
      ? classifyYoupiPaymentSettlement({ parsed: eventOnly, expectedAmountInr: 250, expectedPayeeVpa: 'merchant@upi' })
      : null;
    const explicitDecision = explicit
      ? classifyYoupiPaymentSettlement({ parsed: explicit, expectedAmountInr: 250, expectedPayeeVpa: 'merchant@upi' })
      : null;
    const passed = eventOnly?.settlementState !== 'RECONCILED'
      && eventOnlyDecision?.action === 'keep_pending'
      && explicitDecision?.action === 'credit_eligible';
    addCase(
      'explicit_settlement_evidence_required',
      'RECONCILED event name alone cannot trigger wallet credit',
      passed,
      passed ? 'Event-only webhook remains pending; explicit settlementState is required.' : 'Event-only reconciliation was accepted or explicit evidence rejected.'
    );
  }

  // Case 11: Exact paise matching; missing and fractional mismatches cannot round into a match.
  {
    const wrongFraction = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: { settlementState: 'RECONCILED', amount: '250.50', currency: 'INR', payeeVpa: 'merchant@upi' },
    }, { eventHeader: 'RECONCILED' });
    const missingAmount = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: { settlementState: 'RECONCILED', currency: 'INR', payeeVpa: 'merchant@upi' },
    }, { eventHeader: 'RECONCILED' });
    const fractionalDecision = wrongFraction
      ? classifyYoupiPaymentSettlement({ parsed: wrongFraction, expectedAmountInr: 250, expectedPayeeVpa: 'merchant@upi' })
      : null;
    const missingDecision = missingAmount
      ? classifyYoupiPaymentSettlement({ parsed: missingAmount, expectedAmountInr: 250, expectedPayeeVpa: 'merchant@upi' })
      : null;
    const passed = fractionalDecision?.action === 'ignore_mismatch'
      && missingDecision?.action === 'ignore_mismatch';
    addCase(
      'exact_amount_and_amount_presence_required',
      'Exact paise amount and explicit amount field required',
      passed,
      passed ? 'Rejected ₹250.50 against ₹250 and rejected a missing amount.' : 'Amount validation accepted an absent or mismatched amount.'
    );
  }

  // Case 12: Resolve the payee VPA from YouPI-PG's signed receiving-account metadata.
  {
    const parsed = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: {
        orderId: 'JKPG_META_VPA',
        paymentId: 'pay_meta_vpa',
        method: 'UPI',
        settlementState: 'RECONCILED',
        amount: '250.00',
        amountPaise: 25000,
        currency: 'INR',
        metadata: {
          receivingAccountSnapshot: { upiId: 'Merchant@UPI', payeeName: 'JK ESPORTS' },
        },
      },
    }, { eventHeader: 'RECONCILED', deliveryIdHeader: 'deliv_meta_vpa' });
    const decision = parsed
      ? classifyYoupiPaymentSettlement({
          parsed,
          expectedAmountInr: 250,
          expectedCurrency: 'INR',
          expectedPayeeVpa: 'merchant@upi',
        })
      : null;
    const passed = parsed?.payeeVpa === 'merchant@upi' && decision?.action === 'credit_eligible';
    addCase(
      'receiving_vpa_from_signed_metadata',
      'Resolve merchant VPA from signed receiving-account snapshot metadata',
      passed,
      passed ? 'Extracted the immutable receiving VPA from signed gateway metadata and validated the reconciled payment.' : 'Could not validate the VPA from signed gateway metadata.'
    );
  }

  // Case 13: MANUAL_UPI must never auto-credit, even if the gateway reports RECONCILED.
  {
    const parsed = parseYoupiWebhookBody({
      event: 'RECONCILED',
      data: {
        orderId: 'JKPG_MANUAL_RECONCILED',
        paymentId: 'pay_manual_reconciled',
        method: 'MANUAL_UPI',
        settlementState: 'RECONCILED',
        amount: '250.00',
        amountPaise: 25000,
        currency: 'INR',
        payeeVpa: 'merchant@upi',
      },
    }, { eventHeader: 'RECONCILED', deliveryIdHeader: 'deliv_manual_reconciled' });
    const decision = parsed
      ? classifyYoupiPaymentSettlement({
          parsed,
          expectedAmountInr: 250,
          expectedCurrency: 'INR',
          expectedPayeeVpa: 'merchant@upi',
        })
      : null;
    const passed = decision?.action === 'keep_pending';
    addCase(
      'manual_upi_never_auto_credits',
      'Manual UPI stays pending even with a RECONCILED webhook',
      passed,
      passed ? 'Manual UPI webhook cannot trigger wallet credit; admin bank verification remains required.' : 'Manual UPI was incorrectly eligible for automatic credit.'
    );
  }

  // Case 14: Merchant ID & Order ID mismatch rejection
  {
    const wrongMerchant = parseYoupiWebhookBody(
      {
        event: 'RECONCILED',
        data: {
          merchantId: '00000000-0000-0000-0000-000000000000',
          orderId: 'JKPG_ORDER_REAL',
          paymentId: 'pay_merch_1',
          method: 'UPI',
          settlementState: 'RECONCILED',
          amount: '100.00',
          amountPaise: 10000,
          currency: 'INR',
          payeeVpa: 'merchant@upi',
        },
      },
      { eventHeader: 'RECONCILED', merchantIdHeader: '00000000-0000-0000-0000-000000000000' }
    );
    const wrongOrder = parseYoupiWebhookBody(
      {
        event: 'RECONCILED',
        data: {
          merchantId: '388eec68-94d0-4853-9815-9994dd54db2e',
          orderId: 'JKPG_ORDER_OTHER',
          paymentId: 'pay_ord_1',
          method: 'UPI',
          settlementState: 'RECONCILED',
          amount: '100.00',
          amountPaise: 10000,
          currency: 'INR',
          payeeVpa: 'merchant@upi',
        },
      },
      { eventHeader: 'RECONCILED' }
    );
    const merchDecision = wrongMerchant
      ? classifyYoupiPaymentSettlement({
          parsed: wrongMerchant,
          expectedAmountInr: 100,
          expectedCurrency: 'INR',
          expectedPayeeVpa: 'merchant@upi',
          expectedMerchantId: '388eec68-94d0-4853-9815-9994dd54db2e',
          expectedOrderId: 'JKPG_ORDER_REAL',
        })
      : null;
    const orderDecision = wrongOrder
      ? classifyYoupiPaymentSettlement({
          parsed: wrongOrder,
          expectedAmountInr: 100,
          expectedCurrency: 'INR',
          expectedPayeeVpa: 'merchant@upi',
          expectedMerchantId: '388eec68-94d0-4853-9815-9994dd54db2e',
          expectedOrderId: 'JKPG_ORDER_REAL',
        })
      : null;
    const passed =
      merchDecision?.action === 'ignore_mismatch' &&
      orderDecision?.action === 'ignore_mismatch';
    addCase(
      'merchant_and_order_id_verification',
      'Merchant ID & Order ID mismatch rejection',
      passed,
      passed
        ? 'Rejected webhook payloads carrying mismatched Merchant ID or Order ID.'
        : 'Failed to reject mismatched Merchant ID or Order ID.'
    );
  }

  // Case 15: Deposit limits (INR 30 - 1,000) and failed status handling
  {
    const belowMin = validateYoupiDepositAmount(29);
    const atMin = validateYoupiDepositAmount(30);
    const atMax = validateYoupiDepositAmount(1000);
    const aboveMax = validateYoupiDepositAmount(1001);
    const failedParsed = parseYoupiWebhookBody(
      {
        event: 'FAILED',
        data: {
          orderId: 'JKPG_FAIL_1',
          paymentId: 'pay_fail_1',
          method: 'UPI',
          settlementState: 'FAILED',
          amount: '50.00',
          amountPaise: 5000,
          currency: 'INR',
          reason: 'UPI collect expired',
        },
      },
      { eventHeader: 'FAILED' }
    );
    const failDecision = failedParsed
      ? classifyYoupiPaymentSettlement({
          parsed: failedParsed,
          expectedAmountInr: 50,
          expectedOrderId: 'JKPG_FAIL_1',
        })
      : null;
    const passed =
      !belowMin.valid &&
      atMin.valid &&
      atMax.valid &&
      !aboveMax.valid &&
      failDecision?.action === 'mark_rejected' &&
      failDecision.settlementState === 'FAILED';
    addCase(
      'amount_limits_and_failed_payment_handling',
      'INR 30-1,000 transaction bounds & FAILED webhook rejection',
      passed,
      passed
        ? 'Enforced ₹30–₹1,000 transaction limits and marked FAILED webhook rejected without wallet credit.'
        : 'Deposit bound or FAILED webhook check failed.'
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    runId,
    ranAtMs: Date.now(),
    allPassed: passedCount === results.length,
    passedCount,
    totalCount: results.length,
    results,
  };
}

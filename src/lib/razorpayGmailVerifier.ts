export const GMAIL_MONITOR_EMAIL = 'mohsinahmadmir94@gmail.com';
export const RAZORPAY_STATIC_QR_ID = 'qr_UBt2GgeepMuVjA';
export const VERIFIED_RAZORPAY_QR_IMAGE_URL = '/assets/aistudio/IMG_20261214_164559_e22a5db0.png';
export const VERIFIED_RAZORPAY_PAYEE_NAME = 'Digital Cash Market';
export const VERIFIED_RAZORPAY_UPI_DESTINATION = 'digitalcashmark744509.rzp@rxairtel';
export const EXPECTED_RAZORPAY_SENDER = 'no-reply@razorpay.com';
export const EXPECTED_RAZORPAY_SUBJECT = 'Razorpay | Payment successful for Digital Cash Market';

export type PaymentVerificationMode = 'monitoring_only' | 'automatic_credit';

export type DepositVerificationStatus =
  | 'pending'
  | 'matched_monitoring'
  | 'success'
  | 'under_review'
  | 'rejected'
  | 'expired'
  | 'failed';

export interface EmailAuthSummary {
  spf: 'pass' | 'fail' | 'neutral' | 'none';
  dkim: 'pass' | 'fail' | 'neutral' | 'none';
  dmarc: 'pass' | 'fail' | 'neutral' | 'none';
  fromAddress: string;
  fromVerified: boolean;
  subjectVerified: boolean;
  passed: boolean;
  reason: string;
}

export interface GmailHeader {
  name?: string;
  value?: string;
}

export interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

export interface GmailMessagePayload {
  id: string;
  threadId?: string;
  internalDate?: string;
  snippet?: string;
  payload?: {
    headers?: GmailHeader[];
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

export interface ParsedRazorpayEmail {
  gmailMessageId: string;
  emailTimestampMs: number;
  fromHeader: string;
  subjectHeader: string;
  authSummary: EmailAuthSummary;
  paymentId: string | null;
  amountPaise: number | null;
  currency: string | null;
  paymentStatus: 'captured' | 'paid' | 'successful' | 'unknown';
  utrOrReference: string | null;
  qrId: string | null;
  rawSnippet: string;
  validForVerification: boolean;
  failureReason?: string;
}

export function inrToPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr)) return 0;
  return Math.round(amountInr * 100);
}

export function paiseToInr(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function formatInrPaise(paise: number): string {
  const safe = Math.max(0, Math.round(paise));
  const rupees = Math.floor(safe / 100);
  const rem = safe % 100;
  if (rem === 0) {
    return `₹${rupees.toLocaleString('en-IN')}`;
  }
  return `₹${rupees.toLocaleString('en-IN')}.${String(rem).padStart(2, '0')}`;
}

export function formatExactDecimalInr(paise: number): string {
  const safe = Math.max(0, Math.round(paise));
  const rupees = Math.floor(safe / 100);
  const rem = safe % 100;
  return `${rupees}.${String(rem).padStart(2, '0')}`;
}

/**
 * Parses decimal INR text like "100.11", "1,200.09", "₹1.00", "INR 200" into exact integer paise
 * without floating-point precision loss.
 */
export function parseInrStringToPaise(raw: string): number | null {
  const cleaned = raw
    .replace(/,/g, '')
    .replace(/₹|rs\.?|inr/gi, '')
    .trim();
  const match = cleaned.match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const rupees = Number.parseInt(match[1], 10);
  const paiseStr = (match[2] || '').padEnd(2, '0');
  const paise = Number.parseInt(paiseStr, 10);
  if (!Number.isFinite(rupees) || !Number.isFinite(paise)) return null;
  return rupees * 100 + paise;
}

export function extractEmailAddressFromHeader(rawFrom: string): string {
  const trimmed = rawFrom.trim();
  // RFC 5322: Display Name <email@domain.com> — reject display-name spoofing by taking bracketed address first
  const angleMatches = [...trimmed.matchAll(/<([^<>@\s]+@[^<>@\s]+)>/g)];
  if (angleMatches.length > 0) {
    return angleMatches[angleMatches.length - 1][1].trim().toLowerCase();
  }
  const bareMatch = trimmed.match(/^([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/);
  if (bareMatch) {
    return bareMatch[1].trim().toLowerCase();
  }
  return '';
}

function decodeBase64UrlUtf8(data: string): string {
  if (!data) return '';
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (b64.length % 4)) % 4;
  const padded = b64 + '='.repeat(padLen);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function collectMessageBodies(
  part: { mimeType?: string; body?: { data?: string }; parts?: GmailMessagePart[] } | undefined,
  plainAcc: string[],
  htmlAcc: string[]
): void {
  if (!part) return;
  const mime = (part.mimeType || '').toLowerCase();
  if (part.body?.data) {
    const decoded = decodeBase64UrlUtf8(part.body.data);
    if (mime.includes('text/html')) {
      htmlAcc.push(decoded);
    } else {
      plainAcc.push(decoded);
    }
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      collectMessageBodies(child, plainAcc, htmlAcc);
    }
  }
}

function htmlToReadableText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(tr|p|div|li|h\d|td|th|br)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8377;|&x20B9;|&#x20b9;/gi, '₹')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function parseAuthResultToken(
  authHeaders: string[],
  mechanism: 'spf' | 'dkim' | 'dmarc'
): 'pass' | 'fail' | 'neutral' | 'none' {
  const joined = authHeaders.join(' ; ').toLowerCase();
  const re = new RegExp(`\\b${mechanism}=([a-z0-9_-]+)`, 'i');
  const m = joined.match(re);
  if (!m) return 'none';
  const val = m[1].toLowerCase();
  if (val === 'pass') return 'pass';
  if (val === 'fail' || val === 'softfail' || val === 'hardfail' || val === 'permerror' || val === 'temperror') {
    return 'fail';
  }
  if (val === 'neutral' || val === 'bestguesspass') return 'neutral';
  return 'none';
}

export function evaluateEmailAuthentication(headers: GmailHeader[]): {
  authSummary: EmailAuthSummary;
  fromHeader: string;
  subjectHeader: string;
  dateHeader: string;
} {
  const byName = new Map<string, string[]>();
  for (const h of headers) {
    const key = (h.name || '').trim().toLowerCase();
    const val = (h.value || '').trim();
    if (!key) continue;
    const list = byName.get(key) || [];
    list.push(val);
    byName.set(key, list);
  }

  const fromHeader = (byName.get('from') || [''])[0];
  const subjectHeader = (byName.get('subject') || [''])[0];
  const dateHeader = (byName.get('date') || [''])[0];

  const fromAddress = extractEmailAddressFromHeader(fromHeader);
  const fromVerified = fromAddress === EXPECTED_RAZORPAY_SENDER;

  const normalizedSubject = subjectHeader.replace(/\s+/g, ' ').trim().toLowerCase();
  const expectedSubjectNorm = EXPECTED_RAZORPAY_SUBJECT.toLowerCase();
  const subjectVerified =
    normalizedSubject === expectedSubjectNorm || normalizedSubject.includes(expectedSubjectNorm);

  const authResults = [
    ...(byName.get('authentication-results') || []),
    ...(byName.get('arc-authentication-results') || []),
  ];
  const receivedSpf = byName.get('received-spf') || [];
  const dkimSigs = byName.get('dkim-signature') || [];

  let spf = parseAuthResultToken(authResults, 'spf');
  if (spf === 'none' && receivedSpf.some((v) => /^pass\b/i.test(v.trim()))) {
    spf = 'pass';
  } else if (spf === 'none' && receivedSpf.some((v) => /^(fail|softfail)\b/i.test(v.trim()))) {
    spf = 'fail';
  }

  const dkim = parseAuthResultToken(authResults, 'dkim');
  const dmarc = parseAuthResultToken(authResults, 'dmarc');

  const reasons: string[] = [];
  if (!fromVerified) {
    reasons.push(`Sender mismatch (${fromAddress || 'unknown'} != ${EXPECTED_RAZORPAY_SENDER})`);
  }
  if (!subjectVerified) {
    reasons.push('Subject mismatch');
  }
  if (spf !== 'pass') {
    reasons.push(`SPF=${spf}`);
  }
  if (dkim !== 'pass' || (dkimSigs.length === 0 && authResults.length === 0)) {
    reasons.push(`DKIM=${dkim}`);
  }
  if (dmarc !== 'pass') {
    reasons.push(`DMARC=${dmarc}`);
  }

  const passed =
    fromVerified &&
    subjectVerified &&
    spf === 'pass' &&
    dkim === 'pass' &&
    dmarc === 'pass';

  return {
    authSummary: {
      spf,
      dkim,
      dmarc,
      fromAddress,
      fromVerified,
      subjectVerified,
      passed,
      reason: passed ? 'SPF, DKIM, DMARC, sender & subject verified' : reasons.join(' · '),
    },
    fromHeader,
    subjectHeader,
    dateHeader,
  };
}

export function parseAndVerifyRazorpayGmailMessage(msg: GmailMessagePayload): ParsedRazorpayEmail {
  const headers = msg.payload?.headers || [];
  const { authSummary, fromHeader, subjectHeader, dateHeader } = evaluateEmailAuthentication(headers);

  const plainBodies: string[] = [];
  const htmlBodies: string[] = [];
  collectMessageBodies(msg.payload, plainBodies, htmlBodies);

  const combinedText = [
    plainBodies.join('\n'),
    ...htmlBodies.map(htmlToReadableText),
    msg.snippet || '',
  ]
    .filter(Boolean)
    .join('\n')
    .replace(/\r/g, '');

  const parsedInternalDate = msg.internalDate ? Number(msg.internalDate) : NaN;
  const parsedDateHeader = dateHeader ? Date.parse(dateHeader) : NaN;
  const emailTimestampMs = Number.isFinite(parsedInternalDate)
    ? parsedInternalDate
    : Number.isFinite(parsedDateHeader)
    ? parsedDateHeader
    : Date.now();

  // Extract Razorpay Payment ID: pay_XXXXXXXXXXXXXX
  const payIdMatch =
    combinedText.match(/(?:payment\s*id|pay\s*id|id)\s*[:#-]?\s*(pay_[A-Za-z0-9]{8,30})/i) ||
    combinedText.match(/\b(pay_[A-Za-z0-9]{8,30})\b/);
  const paymentId = payIdMatch ? payIdMatch[1] : null;

  // Detect Currency (must be INR / ₹)
  let currency: string | null = null;
  if (/(?:₹|\bINR\b)/i.test(combinedText)) {
    currency = 'INR';
  } else {
    const curMatch = combinedText.match(/\bcurrency\s*[:#-]?\s*([A-Z]{3})\b/i);
    if (curMatch) currency = curMatch[1].toUpperCase();
  }

  // Extract Amount cleanly in integer paise
  let amountPaise: number | null = null;
  const amountPatterns = [
    /(?:amount\s*(?:paid|received)?|paid|received|total)\s*[:#-]?\s*(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /\bamount\s*[:#-]?\s*([\d,]+(?:\.\d{1,2})?)/i,
  ];
  for (const pat of amountPatterns) {
    const m = combinedText.match(pat);
    if (m?.[1]) {
      const candidate = parseInrStringToPaise(m[1]);
      if (candidate !== null && candidate > 0) {
        amountPaise = candidate;
        break;
      }
    }
  }

  // Payment Status
  let paymentStatus: ParsedRazorpayEmail['paymentStatus'] = 'unknown';
  if (/\b(?:payment\s+successful|successful|captured|paid)\b/i.test(combinedText)) {
    if (/\bcaptured\b/i.test(combinedText)) paymentStatus = 'captured';
    else if (/\bsuccessful\b/i.test(combinedText)) paymentStatus = 'successful';
    else paymentStatus = 'paid';
  }

  // Optional Razorpay QR ID (e.g. qr_UBt2GgeepMuVjA)
  const qrMatch = combinedText.match(/\b(qr_[A-Za-z0-9]{6,32})\b/i);
  const qrId = qrMatch ? qrMatch[1] : null;

  // Bank UTR / RRN / UPI Ref / Transaction ID (exclude pay_ and qr_ prefixed Razorpay IDs)
  const utrMatch = combinedText.match(
    /(?:utr|rrn|upi\s*ref(?:erence)?(?:\s*no\.?|\s*number)?|bank\s*ref(?:erence)?|transaction\s*(?:id|ref(?:erence)?)|txn\s*(?:id|ref(?:erence)?)|ref(?:erence)?\s*(?:id|no\.?|number))\s*[:#-]?\s*(?!(?:pay_|qr_)[a-z0-9])([A-Z0-9]{6,35})\b/i
  );
  const utrOrReference = utrMatch ? utrMatch[1].toUpperCase() : null;

  const failureReasons: string[] = [];
  if (!authSummary.passed) {
    failureReasons.push(authSummary.reason);
  }
  if (!paymentId) {
    failureReasons.push('Missing Razorpay Payment ID');
  }
  if (amountPaise === null || amountPaise <= 0) {
    failureReasons.push('Missing or invalid INR amount');
  }
  if (currency !== 'INR') {
    failureReasons.push(`Unsupported currency (${currency || 'unknown'})`);
  }
  if (paymentStatus === 'unknown') {
    failureReasons.push('Missing successful/captured payment status');
  }

  return {
    gmailMessageId: msg.id,
    emailTimestampMs,
    fromHeader,
    subjectHeader,
    authSummary,
    paymentId,
    amountPaise,
    currency,
    paymentStatus,
    utrOrReference,
    qrId,
    rawSnippet: (msg.snippet || combinedText).slice(0, 220),
    validForVerification: failureReasons.length === 0,
    failureReason: failureReasons.length > 0 ? failureReasons.join(' · ') : undefined,
  };
}

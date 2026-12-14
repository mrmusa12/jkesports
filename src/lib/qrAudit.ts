import jsQR from 'jsqr';

export const QUARANTINED_QR_IDS = new Set<string>();

export interface ParsedQrDestination {
  rawPayload: string;
  scheme: 'upi' | 'https' | 'unknown';
  upiId: string;
  payeeName: string;
  merchantCode: string;
  isPersonalPaytmHandle: boolean;
  isRazorpayLink: boolean;
  blockedReason: string | null;
}

export interface QrImageAuditResult {
  decoded: boolean;
  destination: ParsedQrDestination | null;
  error?: string;
}

export function isQuarantinedQrId(qrId: string): boolean {
  const clean = qrId.trim().toLowerCase();
  if (!clean) return false;
  return QUARANTINED_QR_IDS.has(clean);
}

export function isBlockedLegacyDestinationText(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.includes('mir-mohsin') || normalized.includes('mirmohsin')) {
    return true;
  }
  if (/@ptyes\b/i.test(normalized) || normalized.includes('%40ptyes')) {
    return true;
  }
  return false;
}

export function validateReplacementRazorpayQrId(qrId: string): {
  valid: boolean;
  clean: string;
  error?: string;
} {
  const clean = qrId.trim();
  if (!clean) {
    return {
      valid: false,
      clean: '',
      error: 'Enter the Razorpay Merchant QR ID (e.g. qr_XXXXXXXXXXXXXX).',
    };
  }
  if (isQuarantinedQrId(clean) || isBlockedLegacyDestinationText(clean)) {
    return {
      valid: false,
      clean,
      error:
        'Blocked: Legacy @ptyes UPI destination cannot be used.',
    };
  }
  if (!/^qr_[A-Za-z0-9]{6,32}$/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Razorpay QR ID must start with "qr_" followed by 6–32 alphanumeric characters.',
    };
  }
  return { valid: true, clean };
}

export function parseQrPayload(rawPayload: string): ParsedQrDestination {
  const raw = rawPayload.trim();
  const lower = raw.toLowerCase();

  let scheme: ParsedQrDestination['scheme'] = 'unknown';
  let upiId = '';
  let payeeName = '';
  let merchantCode = '';
  let isRazorpayLink = false;

  if (lower.startsWith('upi://')) {
    scheme = 'upi';
    try {
      const parsed = new URL(raw);
      upiId = (parsed.searchParams.get('pa') || '').trim();
      payeeName = (parsed.searchParams.get('pn') || '').trim();
      merchantCode = (parsed.searchParams.get('mc') || '').trim();
    } catch {
      const paMatch = raw.match(/[?&]pa=([^&]+)/i);
      const pnMatch = raw.match(/[?&]pn=([^&]+)/i);
      const mcMatch = raw.match(/[?&]mc=([^&]+)/i);
      if (paMatch) upiId = decodeURIComponent(paMatch[1]).trim();
      if (pnMatch) payeeName = decodeURIComponent(pnMatch[1]).trim();
      if (mcMatch) merchantCode = decodeURIComponent(mcMatch[1]).trim();
    }
  } else if (lower.startsWith('https://') || lower.startsWith('http://')) {
    scheme = 'https';
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      isRazorpayLink =
        host === 'rzp.io' ||
        host.endsWith('.rzp.io') ||
        host === 'razorpay.com' ||
        host.endsWith('.razorpay.com');
    } catch {
      // ignore malformed url
    }
  }

  const isPersonalPaytmHandle = /@ptyes\b/i.test(upiId) || /@ptyes\b/i.test(raw);

  let blockedReason: string | null = null;
  if (isBlockedLegacyDestinationText(raw) || isBlockedLegacyDestinationText(upiId)) {
    blockedReason =
      'Blocked: This QR routes to the quarantined legacy UPI destination (@ptyes). Replace it with a verified Razorpay merchant QR.';
  } else if (scheme === 'upi' && !upiId) {
    blockedReason = 'UPI QR payload is missing the recipient UPI address (pa).';
  }

  return {
    rawPayload: raw,
    scheme,
    upiId,
    payeeName,
    merchantCode,
    isPersonalPaytmHandle,
    isRazorpayLink,
    blockedReason,
  };
}

export async function decodeAndAuditQrImage(
  imageUrlOrDataUrl: string
): Promise<QrImageAuditResult> {
  const src = imageUrlOrDataUrl.trim();
  if (!src) {
    return { decoded: false, destination: null, error: 'No QR image provided.' };
  }
  if (isBlockedLegacyDestinationText(src)) {
    return {
      decoded: false,
      destination: null,
      error:
        'Blocked: Image URL references the quarantined legacy UPI handle or QR ID.',
    };
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return {
      decoded: false,
      destination: null,
      error: 'QR pixel scanning is available in the browser.',
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve({
            decoded: false,
            destination: null,
            error: 'Could not read QR image dimensions.',
          });
          return;
        }
        const pad = 24;
        const canvas = document.createElement('canvas');
        canvas.width = w + pad * 2;
        canvas.height = h + pad * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            decoded: false,
            destination: null,
            error: 'Canvas context unavailable to scan QR.',
          });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, pad, pad, w, h);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!code || !code.data) {
          resolve({
            decoded: false,
            destination: null,
            error:
              'Could not decode a valid QR code from this image. Upload a clear, uncropped QR image downloaded from your Razorpay Merchant Dashboard.',
          });
          return;
        }
        const destination = parseQrPayload(code.data);
        resolve({
          decoded: true,
          destination,
          error: destination.blockedReason || undefined,
        });
      } catch (err: unknown) {
        resolve({
          decoded: false,
          destination: null,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to scan QR image (check CORS if using an external URL; uploading the PNG/JPG file works best).',
        });
      }
    };
    img.onerror = () => {
      resolve({
        decoded: false,
        destination: null,
        error: 'Failed to load QR image for verification.',
      });
    };
    img.src = src;
  });
}

export function buildVerifiedUpiIntentFromQrPayload(input: {
  decodedQr: ParsedQrDestination | null;
  expectedUpiDestination?: string;
  fallbackPayeeName?: string;
  payableAmountInr: string;
  depositReference: string;
}): string | null {
  const {
    decodedQr,
    expectedUpiDestination,
    fallbackPayeeName,
    payableAmountInr,
    depositReference,
  } = input;

  if (!decodedQr || decodedQr.scheme !== 'upi' || decodedQr.blockedReason) {
    return null;
  }

  const upiId = decodedQr.upiId.trim();
  if (
    !upiId ||
    !/^[^@\s]+@[^@\s]+$/.test(upiId) ||
    isBlockedLegacyDestinationText(upiId) ||
    /@ptyes\b/i.test(upiId)
  ) {
    return null;
  }

  const expected = (expectedUpiDestination || '').trim().toLowerCase();
  if (expected && upiId.toLowerCase() !== expected) {
    return null;
  }

  const cleanAmount = payableAmountInr.trim();
  const parsedAmount = Number(cleanAmount);
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleanAmount) || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return null;
  }

  const rawQuery = decodedQr.rawPayload.includes('?')
    ? decodedQr.rawPayload.slice(decodedQr.rawPayload.indexOf('?') + 1)
    : '';
  const sourceParams = new URLSearchParams(rawQuery);

  const payeeName = (
    decodedQr.payeeName ||
    sourceParams.get('pn') ||
    fallbackPayeeName ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

  const cleanRefNote = depositReference
    .replace(/[^a-zA-Z0-9 _.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);

  const orderedPairs: Array<[string, string]> = [];
  const pushParam = (key: string, val: string) => {
    if (!val) return;
    if (key === 'pa') {
      // Keep @ unencoded for universal compatibility across PhonePe, GPay, Paytm, BHIM
      orderedPairs.push([key, encodeURIComponent(val).replace(/%40/g, '@')]);
      return;
    }
    orderedPairs.push([key, encodeURIComponent(val)]);
  };

  pushParam('pa', upiId);
  if (payeeName) pushParam('pn', payeeName);
  pushParam('am', parsedAmount.toFixed(2));
  pushParam('cu', 'INR');

  // Preserve verified merchant routing params from the scanned Razorpay Static QR
  const preservedKeys = ['mc', 'mode', 'tr', 'orgid', 'sign', 'url'];
  for (const key of preservedKeys) {
    const val = (sourceParams.get(key) || '').trim();
    if (val && !isBlockedLegacyDestinationText(val)) {
      pushParam(key, val);
    }
  }

  if (!sourceParams.get('tr') && cleanRefNote) {
    pushParam('tr', cleanRefNote.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 35));
  }
  if (cleanRefNote) {
    pushParam('tn', cleanRefNote);
  }

  return `upi://pay?${orderedPairs.map(([k, v]) => `${k}=${v}`).join('&')}`;
}


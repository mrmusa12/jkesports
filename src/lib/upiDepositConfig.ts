export type DepositSettlementState =
  | 'NOT_RECONCILED'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'FAILED';

export const DEFAULT_MERCHANT_UPI_NAME = 'JK ESPORTS';
export const DEFAULT_WHATSAPP_SUPPORT_PHONE = '919149799368';
export const MIN_DEPOSIT_INR = 50;
export const MAX_DEPOSIT_INR = 1999;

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

export function validateDepositAmount(
  amountInr: number,
  minDepositInr = MIN_DEPOSIT_INR,
  maxDepositInr = MAX_DEPOSIT_INR
): { valid: boolean; normalizedAmount: number; error?: string } {
  const effectiveMin = Math.max(MIN_DEPOSIT_INR, Math.round(minDepositInr || MIN_DEPOSIT_INR));
  const effectiveMax = Math.max(
    effectiveMin,
    Math.min(MAX_DEPOSIT_INR, Math.round(maxDepositInr || MAX_DEPOSIT_INR))
  );
  const normalized = Math.round(Number(amountInr));
  if (
    !Number.isFinite(Number(amountInr)) ||
    normalized !== Number(amountInr) ||
    normalized < effectiveMin ||
    normalized > effectiveMax
  ) {
    return {
      valid: false,
      normalizedAmount: normalized,
      error: `Deposit amount must be a whole INR amount between ₹${effectiveMin} and ₹${effectiveMax.toLocaleString('en-IN')} per transaction.`,
    };
  }
  return { valid: true, normalizedAmount: normalized };
}

export function normalizeUtrNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
}

import type { MatchType, PlatformSettings } from '../types';

export const ADMIN_BOOTSTRAP_EMAIL = 'mohsinmeer5030@gmail.com';

export const MERCHANT_UPI_ID = 'mir-mohsin@ptyes';
export const MERCHANT_UPI_NAME = 'JK ESPORTS';

export const REFERRAL_REWARD_INR = 50;
export const REFERRAL_MIN_MATCHES = 4;
export const REFERRAL_MIN_DEPOSIT = 250;

export const WHATSAPP_SUPPORT_DIGITS = '919149799368';
export const WHATSAPP_SUPPORT_NUMBER = '+91 91497 99368';
export const WHATSAPP_SUPPORT_URL =
  'https://wa.me/919149799368?text=Problem%20occurs%20in%20App%2Fwebsite';

export const OFFICIAL_NON_AFFILIATION_NOTICE =
  'JK ESPORTS is an independent Free Fire India tournament platform and is not an official Garena website.';

export const ASSETS = {
  brandLogo: '/src/assets/images/jk_esports_logo_1796723933101.webp',
  heroBanner: '/src/assets/images/hero_bermuda_esports_1796714224386.webp',
  soloCard: '/src/assets/images/ff_solo_card_1796729142116.webp',
  duoCard: '/src/assets/images/ff_duo_card_1796729142518.webp',
  squadCard: '/src/assets/images/ff_squad_card_1796729143147.webp',
} as const;

export const SLOT_DEFAULTS: Record<MatchType, number> = {
  Solo: 48,
  Duo: 48,
  Squad: 48,
  '1v1': 2,
  '2v2': 4,
  '4v4': 8,
};

export const DEPOSIT_AMOUNTS = [50, 100, 200, 500, 1000, 1999] as const;

export const DEFAULT_RULES_TEXT = [
  '1. Free Fire account level 30+ is REQUIRED. Level is verified manually by our room admin inside the custom room before match start.',
  '2. Low-level accounts (below Level 30) or mismatched Free Fire UIDs will be kicked from the room with NO refund.',
  '3. Hacking, scripts, third-party panels, emulator bypass, or teaming in Solo matches results in a permanent JK ESPORTS ban with zero refund.',
  '4. Room ID and Password unlock automatically exactly 15 minutes before the scheduled match time (IST). Join the custom room promptly.',
  '5. Do not share the Room ID or Password with non-registered players. Slot leaks will lead to disqualification.',
  '6. Match results and prize payouts are verified and credited directly to your ₹ wallet within 15–30 minutes after Booyah.',
].join('\n\n');

export const DEFAULT_SETTINGS = {
  minDeposit: 50,
  minWithdrawal: 101,
  rulesText: DEFAULT_RULES_TEXT,
  whatsappUrl: WHATSAPP_SUPPORT_URL,
  telegramUrl: 'https://t.me/jkesportsindia',
  supportEmail: 'support@jkesports.in',
  dailyScheduleNote: '3 daily IST matches: Clash Squad 4v4 (5:00 PM & 6:00 PM IST, ₹60/pl · ₹240/team · ₹400 winning team prize) & Bermuda Classic Solo Per Kill (7:00 PM IST, ₹30 entry · ₹20/verified kill).',
  prizeTemplates: 'Clash Squad 4v4 (5 PM & 6 PM IST): ₹400 winning team prize per match (₹100/pl) | Bermuda Classic Solo (7 PM IST): ₹20 per verified kill',
  heroNotice: '5 PM & 6 PM IST CLASH SQUAD 4v4 (₹400/match) · 7 PM IST BERMUDA SOLO PER KILL (₹20/kill) · 100% ₹ INR Payouts',
  modeArtwork: {} as NonNullable<PlatformSettings['modeArtwork']>,
};

export const VALIDATION_LIMITS = {
  displayNameMax: 60,
  ffUidMin: 5,
  ffUidMax: 24,
  mobileMin: 10,
  mobileMax: 20,
  upiMax: 80,
  minDeposit: 50,
  maxDeposit: 1999,
  minWithdrawal: 101,
  maxWithdrawal: 100000,
} as const;

export function getDefaultModeImage(matchType: MatchType): string {
  switch (matchType) {
    case 'Solo':
    case '1v1':
      return ASSETS.soloCard;
    case 'Duo':
    case '2v2':
      return ASSETS.duoCard;
    case 'Squad':
    case '4v4':
      return ASSETS.squadCard;
  }
}

export function getMatchImage(
  matchType: MatchType,
  modeArtwork?: PlatformSettings['modeArtwork'],
  customImageUrl?: string
): string {
  const customMatch = customImageUrl?.trim();
  if (customMatch) return customMatch;
  const modeOverride = modeArtwork?.[matchType]?.trim();
  if (modeOverride) return modeOverride;
  return getDefaultModeImage(matchType);
}

export function formatInrText(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export function formatIstDateTime(date: Date): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

export function formatIstTimeOnly(date: Date): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' IST'
  );
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function buildUpiPaymentUri(input: {
  upiId?: string;
  payeeName?: string;
  amountInr: number;
  transactionNote?: string;
}): string {
  const pa = (input.upiId || MERCHANT_UPI_ID).trim();
  const pn = (input.payeeName || MERCHANT_UPI_NAME).trim() || 'JK ESPORTS';
  const am = Number.isFinite(input.amountInr)
    ? Math.max(1, Math.round(input.amountInr))
    : 50;
  const tn = (input.transactionNote || `JK ESPORTS Wallet Deposit Rs ${am}`)
    .trim()
    .slice(0, 60);
  const encodedPa = encodeURIComponent(pa).replace(/%40/g, '@');
  return `upi://pay?pa=${encodedPa}&pn=${encodeURIComponent(pn)}&am=${am.toFixed(2)}&cu=INR&tn=${encodeURIComponent(tn)}`;
}

export function extractWhatsAppDigits(whatsappUrl?: string): string {
  if (whatsappUrl) {
    try {
      const parsed = new URL(whatsappUrl);
      if (parsed.hostname === 'wa.me' || parsed.hostname === 'www.wa.me') {
        const digits = parsed.pathname.replace(/\D/g, '');
        if (digits.length >= 10 && digits.length <= 15) return digits;
      }
      if (parsed.hostname === 'api.whatsapp.com') {
        const phone = (parsed.searchParams.get('phone') || '').replace(/\D/g, '');
        if (phone.length >= 10 && phone.length <= 15) return phone;
      }
    } catch {
      // Fallback safely to default support number
    }
  }
  return WHATSAPP_SUPPORT_DIGITS;
}

export function buildPendingDepositWhatsAppUrl(input: {
  whatsappUrl?: string;
  whatsappDigits?: string;
  depositId: string;
  amount: number;
  utrNumber?: string;
  merchantUpiId?: string;
}): string {
  const digits =
    (input.whatsappDigits || '').replace(/\D/g, '') ||
    extractWhatsAppDigits(input.whatsappUrl);
  const cleanAmount = Math.max(1, Math.round(input.amount || 0));
  const cleanUtr = (input.utrNumber || '').trim() || 'Pending';
  const cleanVpa = (input.merchantUpiId || MERCHANT_UPI_ID).trim();
  const message = [
    'Hello JK ESPORTS Support, my UPI wallet deposit is pending verification.',
    `Deposit ID: ${input.depositId}`,
    `Amount: ₹${cleanAmount}`,
    `UTR / Reference: ${cleanUtr}`,
    `Merchant UPI: ${cleanVpa}`,
  ].join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

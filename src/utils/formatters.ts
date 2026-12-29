import type { AccountStatus, OrderStatus } from '../types';

export type AppLanguage = 'en-IN' | 'gu';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatWholeCurrency(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(rounded);
}

export function formatTimestamp(ts?: string | null, lang: AppLanguage = 'en-IN'): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'gu' ? 'gu-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimestampDetailed(ts?: string | null, lang: AppLanguage = 'en-IN'): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'gu' ? 'gu-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; labelGu: string; textClass: string; dotClass: string; description: string; descriptionGu: string }
> = {
  submitted: {
    label: 'Submitted',
    labelGu: 'સબમિટ થયેલ',
    textClass: 'text-[#1D4ED8] dark:text-blue-400',
    dotClass: 'bg-[#1D4ED8] dark:bg-blue-400',
    description: 'Purchase order received; awaiting plant scheduling.',
    descriptionGu: 'પર્ચેઝ ઓર્ડર મળી ગયો છે; ફેક્ટરી શેડ્યુલની રાહ જોવાઈ રહી છે.',
  },
  in_production: {
    label: 'In Production',
    labelGu: 'પ્રોડક્શનમાં',
    textClass: 'text-[#B45309] dark:text-amber-400',
    dotClass: 'bg-[#B45309] dark:bg-amber-400',
    description: 'Fabric cutting, tube assembly, and hardware milling active.',
    descriptionGu: 'ફેબ્રિક કટિંગ, ટ્યુબ એસેમ્બલી અને હાર્ડવેરનું કામ ચાલુ છે.',
  },
  quality_check: {
    label: 'Quality Check',
    labelGu: 'ક્વોલિટી ચેક',
    textClass: 'text-[#0F766E] dark:text-teal-400',
    dotClass: 'bg-[#0F766E] dark:bg-teal-400',
    description: 'Tolerance inspection, drop-test, and crate staging.',
    descriptionGu: 'માપ તપાસ, ડ્રોપ-ટેસ્ટ અને પેકિંગ તૈયાર થઈ રહ્યું છે.',
  },
  dispatched: {
    label: 'Dispatched',
    labelGu: 'ડિસ્પેચ થયેલ',
    textClass: 'text-[#15803D] dark:text-emerald-400',
    dotClass: 'bg-[#15803D] dark:bg-emerald-400',
    description: 'Handed over to transport carrier with active LR tracking.',
    descriptionGu: 'માલ ટ્રાન્સપોર્ટમાં રવાના થઈ ગયો છે અને LR ટ્રેકિંગ સક્રિય છે.',
  },
  delivered: {
    label: 'Delivered',
    labelGu: 'ડિલિવરી પૂર્ણ',
    textClass: 'text-[#334155] dark:text-slate-300',
    dotClass: 'bg-[#334155] dark:bg-slate-400',
    description: 'Signed and received at dealer godown.',
    descriptionGu: 'ડીલરના ગોડાઉન પર માલ સુરક્ષિત પહોંચી ગયો છે.',
  },
  cancelled: {
    label: 'Cancelled',
    labelGu: 'રદ કરેલ',
    textClass: 'text-[#B91C1C] dark:text-red-400',
    dotClass: 'bg-[#B91C1C] dark:bg-red-400',
    description: 'Purchase order cancelled prior to production.',
    descriptionGu: 'પ્રોડક્શન શરૂ થતાં પહેલાં ઓર્ડર રદ કરવામાં આવ્યો છે.',
  },
};

export const ACCOUNT_STATUS_META: Record<
  AccountStatus,
  { label: string; labelGu: string; textClass: string; dotClass: string }
> = {
  approved: {
    label: 'Approved Trade',
    labelGu: 'મંજૂર ટ્રેડ એકાઉન્ટ',
    textClass: 'text-[#15803D] dark:text-emerald-400',
    dotClass: 'bg-[#15803D] dark:bg-emerald-400',
  },
  review: {
    label: 'Under Review',
    labelGu: 'ચકાસણી હેઠળ',
    textClass: 'text-[#B45309] dark:text-amber-400',
    dotClass: 'bg-[#B45309] dark:bg-amber-400',
  },
  suspended: {
    label: 'Suspended',
    labelGu: 'સસ્પેન્ડેડ',
    textClass: 'text-[#B91C1C] dark:text-red-400',
    dotClass: 'bg-[#B91C1C] dark:bg-red-400',
  },
};

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

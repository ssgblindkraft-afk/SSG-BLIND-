import { useI18n } from '../i18n/I18nContext';
import { ACCOUNT_STATUS_META, ORDER_STATUS_META } from '../utils/formatters';
import type { AccountStatus, OrderStatus } from '../types';

export function OrderStatusText({ status }: { status: OrderStatus }) {
  const { lang } = useI18n();
  const meta = ORDER_STATUS_META[status] || ORDER_STATUS_META.submitted;
  const label = lang === 'gu' ? meta.labelGu : meta.label;
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] font-bold whitespace-nowrap ${meta.textClass}`}>
      <span className={`w-2 h-2 rounded-sm shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function AccountStatusText({ status }: { status: AccountStatus }) {
  const { lang } = useI18n();
  const meta = ACCOUNT_STATUS_META[status] || ACCOUNT_STATUS_META.review;
  const label = lang === 'gu' ? meta.labelGu : meta.label;
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] font-bold whitespace-nowrap ${meta.textClass}`}>
      <span className={`w-2 h-2 rounded-sm shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

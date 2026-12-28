import React, { useState } from 'react';
import {
  AlertCircle,
  Backpack,
  BookOpen,
  Calculator,
  CheckCircle2,
  CreditCard,
  CupSoda,
  Headphones,
  Info,
  Laptop,
  Package,
  PenTool,
  Wallet,
  X,
} from 'lucide-react';
import { STATUS_LABELS } from '../shared/constants.ts';

function getCategoryIcon(category: string) {
  switch (category) {
    case 'ID Card':
      return CreditCard;
    case 'Electronics':
      return Laptop;
    case 'Earphones':
      return Headphones;
    case 'Water Bottles':
      return CupSoda;
    case 'Books':
      return BookOpen;
    case 'Calculators':
      return Calculator;
    case 'Bags':
      return Backpack;
    case 'Wallets':
      return Wallet;
    case 'Stationery':
      return PenTool;
    default:
      return Package;
  }
}

export function ItemImage({
  src,
  alt,
  category,
  className = 'w-full h-44',
}: {
  src?: string | null;
  alt: string;
  category: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const Icon = getCategoryIcon(category);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-[#EEF2F6] via-[#E2E8F0] to-[#E0F2FE]/70 text-[#334155] select-none`}
        aria-label={alt}
      >
        <div className="w-12 h-12 rounded-xl bg-white/85 flex items-center justify-center mb-2 text-[#0F172A]">
          <Icon className="w-6 h-6 stroke-[1.75]" />
        </div>
        <span className="text-xs font-medium text-[#475569] px-3 text-center truncate max-w-full">
          {category}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover bg-[#F1F5F9]`}
    />
  );
}

export function StatusText({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status;
  let colorClass = 'text-[#475569]';
  if (status === 'returned' || status === 'approved' || status === 'verified') {
    colorClass = 'text-[#15803D] font-semibold';
  } else if (status === 'matched' || status === 'suggested' || status === 'claim_pending' || status === 'pending' || status === 'claimed') {
    colorClass = 'text-[#B45309] font-semibold';
  } else if (status === 'rejected' || status === 'lost') {
    colorClass = 'text-[#B91C1C] font-semibold';
  } else if (status === 'open') {
    colorClass = 'text-[#0369A1] font-medium';
  }

  return <span className={`text-xs whitespace-nowrap ${colorClass}`}>{label}</span>;
}

export function ScoreBar({
  label,
  value,
  compact = false,
}: {
  label: string;
  value: number;
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass =
    clamped >= 75 ? 'bg-[#0284C7]' : clamped >= 50 ? 'bg-[#38BDF8]' : 'bg-[#94A3B8]';

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#475569]">{label}</span>
        <span className="font-mono tabular-nums font-medium text-[#0F172A]">{clamped}%</span>
      </div>
      <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl px-6 py-12 text-center">
      <div className="w-11 h-11 rounded-xl bg-[#F1F5F9] text-[#475569] flex items-center justify-center mx-auto mb-3">
        <Info className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
      <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3 animate-pulse"
        >
          <div className="h-3 w-20 bg-[#E2E8F0] rounded" />
          <div className="h-7 w-14 bg-[#E2E8F0] rounded" />
          <div className="h-3 w-28 bg-[#F1F5F9] rounded" />
        </div>
      ))}
    </div>
  );
}

export function LoadingList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p-4 flex items-center gap-4 animate-pulse">
          <div className="w-16 h-12 rounded-lg bg-[#E2E8F0] shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-48 bg-[#E2E8F0] rounded" />
            <div className="h-3 w-64 bg-[#F1F5F9] rounded" />
          </div>
          <div className="h-4 w-16 bg-[#E2E8F0] rounded shrink-0" />
        </div>
      ))}
    </div>
  );
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
              ? AlertCircle
              : Info;
        const iconColor =
          t.type === 'success'
            ? 'text-[#16A34A]'
            : t.type === 'error'
              ? 'text-[#DC2626]'
              : 'text-[#0284C7]';
        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto bg-[#0F172A] text-white rounded-xl px-4 py-3 flex items-start gap-3 shadow-lg animate-fade-in border border-[#1E293B]"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <p className="text-sm leading-snug flex-1">{t.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-[#94A3B8] hover:text-white transition-colors shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

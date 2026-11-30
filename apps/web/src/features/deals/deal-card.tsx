import { DEAL_TYPE_META } from '@solaris/validation';
import { BadgePercent, CalendarClock, Gauge, Gift, Handshake, Package, Plane, Recycle, ShieldCheck, Star, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { VerifiedBadge } from '@/features/marketplace/cards';
import { cn, formatDate } from '@/lib/format';
import type { DealCardData } from './types';

export const DEAL_ICON: Record<DealCardData['type'], LucideIcon> = {
  DISCOUNT: BadgePercent,
  BUNDLE: Package,
  FREE_EXTRA: Gift,
  INSTALLMENT: CalendarClock,
  PAYG: Wallet,
  METERED: Gauge,
  TRADE_IN: Recycle,
  GROUP_BUY: Users,
  WARRANTY: ShieldCheck,
  DIASPORA: Plane,
};

export const DEAL_TONE: Record<DealCardData['type'], string> = {
  DISCOUNT: 'from-sun-400/25 to-sun-400/5 text-sun-300',
  BUNDLE: 'from-sun-400/25 to-volt-500/10 text-sun-300',
  FREE_EXTRA: 'from-volt-500/25 to-volt-500/5 text-volt-300',
  INSTALLMENT: 'from-sky-500/25 to-sky-500/5 text-sky-200',
  PAYG: 'from-volt-500/30 to-sky-500/10 text-volt-200',
  METERED: 'from-sky-500/25 to-volt-500/10 text-sky-200',
  TRADE_IN: 'from-volt-500/20 to-white/5 text-volt-300',
  GROUP_BUY: 'from-fuchsia-500/20 to-white/5 text-fuchsia-200',
  WARRANTY: 'from-white/15 to-white/5 text-ink-100',
  DIASPORA: 'from-sky-500/20 to-white/5 text-sky-200',
};

export function DealTypeBadge({ type, className }: { type: DealCardData['type']; className?: string }) {
  const Icon = DEAL_ICON[type];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full bg-ink-950/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur', className)}>
      <Icon className="h-3 w-3" /> {DEAL_TYPE_META[type].short}
    </span>
  );
}

export function DealCard({ d }: { d: DealCardData }) {
  const Icon = DEAL_ICON[d.type];
  const h = d.highlights;
  const soldOut = d.maxRedemptions !== null && d.redemptions >= d.maxRedemptions;
  return (
    <Link href={`/deals/${d.id}`} className="card group flex flex-col overflow-hidden p-0 transition hover:border-white/15">
      <div className={cn('relative grid h-36 place-items-center bg-gradient-to-br', DEAL_TONE[d.type])}>
        {d.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.images[0]} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-[1.03]" />
        ) : (
          <Icon className="h-12 w-12 opacity-80" />
        )}
        <DealTypeBadge type={d.type} className="absolute left-3 top-3" />
        {d.isFeatured && <Star className="absolute right-3 top-3 h-4 w-4 fill-sun-400 text-sun-400" />}
      </div>
      <div className="flex flex-1 flex-col p-4">
        {h && (
          <div>
            <p className="text-xl font-extrabold text-sun-300">{h.headline}</p>
            {h.sub && <p className="text-xs font-medium text-ink-300">{h.sub}</p>}
          </div>
        )}
        <h3 className="mt-2 line-clamp-2 font-bold leading-snug text-white group-hover:text-sun-200">{d.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-ink-400">{d.summary}</p>
        {h?.financing && (
          <p className="mt-2 text-[11px] text-ink-400">
            Total {fmt(h.financing.totalPayable)} vs {fmt(h.financing.cashPrice)} cash
            {h.financing.markupPercent > 0 ? ` (+${h.financing.markupPercent}%)` : ''}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs text-ink-400">
          <span className="flex min-w-0 items-center gap-1.5"><span className="truncate">{d.organization.name}</span><VerifiedBadge org={d.organization} /></span>
          {soldOut ? <span className="shrink-0 text-red-300">Fully taken</span> : d.endsAt ? <span className="shrink-0">Ends {formatDate(d.endsAt)}</span> : <Handshake className="h-3.5 w-3.5 shrink-0" />}
        </div>
      </div>
    </Link>
  );
}

const fmt = (n: number) => `₦${n.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

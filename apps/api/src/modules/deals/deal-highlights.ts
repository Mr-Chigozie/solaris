import { financingSummary, PERIOD_LABEL, type DealTerms } from '@solaris/validation';
import { toKobo } from '../commerce/commerce.service';

export type ItemSnap = { productId: string | null; serviceId: string | null; quantity: number; snapshot: { name: string; price: number | null; image?: string | null; category?: string } };

const naira = (n: number) => `₦${n.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

/** Headline figures shown on deal cards, computed once on save (kobo-exact). */
export function highlights(terms: DealTerms, items: ItemSnap[]) {
  const listKobo = items.reduce((s, i) => s + (i.snapshot.price === null ? 0 : toKobo(i.snapshot.price) * i.quantity), 0);
  switch (terms.type) {
    case 'DISCOUNT':
      return { headline: terms.kind === 'PERCENT' ? `${terms.value}% off` : `${naira(terms.value)} off`, headlinePrice: null };
    case 'BUNDLE': {
      const saving = listKobo > 0 ? listKobo - toKobo(terms.bundlePrice) : 0;
      return { headline: naira(terms.bundlePrice), sub: saving > 0 ? `Save ${naira(saving / 100)} vs buying separately` : 'Complete package price', listPrice: listKobo / 100, saving: saving / 100, headlinePrice: terms.bundlePrice };
    }
    case 'FREE_EXTRA':
      return { headline: `Free ${terms.extra.toLowerCase().replace('_', ' ')}`, headlinePrice: null };
    case 'INSTALLMENT':
    case 'PAYG': {
      const f = financingSummary(terms)!;
      return {
        headline: `${naira(f.deposit)} deposit`,
        sub: `then ${naira(f.perPeriod)}/${PERIOD_LABEL[f.period]} × ${f.periods}`,
        financing: f,
        headlinePrice: f.deposit,
      };
    }
    case 'METERED':
      return {
        headline: terms.pricingModel === 'PER_KWH' ? `${naira(terms.tariffPerKwh ?? 0)}/kWh` : `${naira(terms.fixedMonthlyFee ?? 0)}/month`,
        sub: `${terms.installationFee ? `${naira(terms.installationFee)} setup` : 'No setup fee'} · ${terms.contractMonths}-month contract`,
        headlinePrice: terms.installationFee,
      };
    case 'TRADE_IN':
      return { headline: terms.maxCredit ? `Up to ${naira(terms.maxCredit)} credit` : 'Trade-in credit', headlinePrice: null };
    case 'GROUP_BUY':
      return { headline: `${terms.discountPercent}% off`, sub: `when ${terms.minParticipants} join in ${terms.area}`, headlinePrice: null };
    case 'WARRANTY':
      return { headline: `${terms.years}-year cover`, sub: terms.includedWithPurchase ? 'Included with purchase' : terms.price ? naira(terms.price) : undefined, headlinePrice: terms.price ?? null };
    case 'DIASPORA':
      return { headline: 'Pay from abroad', headlinePrice: null };
  }
}


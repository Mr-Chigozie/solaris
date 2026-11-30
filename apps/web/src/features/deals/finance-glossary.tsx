import { InfoTip } from '@/components/ui/info-tip';

interface Entry {
  term: string;
  body: string;
  example?: string;
}

const PER_PERIOD: Entry = {
  term: 'Regular payment',
  body: 'What you pay each day, week or month after the deposit. If it’s missed, the plan becomes overdue. On a pay-as-you-go plan with remote lock, power pauses until you top up.',
};

/** Plain-language explanations of financing terms, keyed by the label shown on the page. */
const FINANCE_GLOSSARY: Record<string, Entry> = {
  Deposit: {
    term: 'Deposit',
    body: 'Paid upfront before the plan starts. Installation is arranged once it clears.',
  },
  'Total payable': {
    term: 'Total payable',
    body: 'Everything you will pay over the whole plan: the deposit plus every regular payment. Compare it with the cash price before you agree.',
  },
  'Cash price': {
    term: 'Cash price',
    body: 'What the same system costs if you pay for it all at once today.',
  },
  'Cost of financing': {
    term: 'Cost of paying over time',
    body: 'Total payable minus the cash price: the extra you pay for spreading the cost. The percentage shows how much more than cash that is.',
    example: 'Above about 40% is expensive. Compare a few offers.',
  },
  'Monthly payment': PER_PERIOD,
  'Own it after': {
    term: 'Own it after',
    body: 'Once you have made this many payments, the system is yours and no more top-ups are needed.',
  },
  'Deposit includes': {
    term: 'Deposit includes',
    body: 'Your deposit already pays for this much use, so your first top-up is due later.',
  },
  'Remote lock if unpaid': {
    term: 'Remote lock',
    body: 'Many pay-as-you-go systems have a controller that switches the power off when your credit runs out and back on as soon as you top up. Nothing is removed from your home.',
  },
  Pricing: {
    term: 'Pricing',
    body: 'How you are billed: per kWh of electricity you use (read from a meter), or a fixed fee every month.',
  },
  'Monthly service fee': {
    term: 'Monthly service fee',
    body: 'A fixed fee on each bill, on top of the energy you use.',
  },
  'Minimum monthly charge': {
    term: 'Minimum monthly charge',
    body: 'The least you pay for a month, even if you use very little power.',
  },
  'Setup / installation fee': {
    term: 'Setup fee',
    body: 'A one-off payment made before installation.',
  },
  'Contract length': {
    term: 'Contract length',
    body: 'How long you agree to stay on the plan. Ask the provider what happens if you want to end it early.',
  },
  'Who owns the system': {
    term: 'Who owns the system',
    body: 'On a metered plan the provider owns, insures and maintains the equipment. You only pay for the power.',
  },
  'Buy-out option': {
    term: 'Buy-out option',
    body: 'A way to buy the system from the provider, usually at the end of the contract.',
  },
  'People needed': {
    term: 'People needed',
    body: 'The group discount unlocks only when at least this many people in the area sign up.',
  },
  'Paid through': {
    term: 'Paid through',
    body: 'Your credit lasts until this time. Top up before then to keep the power on.',
  },
  'Ownership progress': {
    term: 'Ownership progress',
    body: 'How many of the payments needed to own the system you have made so far.',
  },
  'Automatic payments': {
    term: 'Automatic payments',
    body: 'With your permission, Paystack keeps a secure token for your card (SOLARIS never sees or stores the number) and charges it on each due date. We remind you 3 days before. Turn it off any time, and the card is removed.',
  },
};

function lookup(label: string): Entry | undefined {
  if (FINANCE_GLOSSARY[label]) return FINANCE_GLOSSARY[label];
  // Period-dependent labels: "Then per week", "Per month", "Payment per day", "Number of months".
  if (/^(then )?per |^payment per /i.test(label)) return PER_PERIOD;
  if (/^number of /i.test(label)) return { term: 'Number of payments', body: 'How many regular payments you make after the deposit.' };
  return undefined;
}

/** ⓘ caption bubble for a financing label; renders nothing for labels without an entry. */
export function FinanceTerm({ label, className }: { label: string; className?: string }) {
  const e = lookup(label);
  if (!e) return null;
  return (
    <InfoTip term={e.term} className={className}>
      <p>{e.body}</p>
      {e.example && <p className="text-sun-200/90">{e.example}</p>}
    </InfoTip>
  );
}

import { InfoTip } from '@/components/ui/info-tip';

interface Entry {
  term: string;
  body: string;
  example?: string;
}

/** Plain-language explanations of every calculator term, in one place. */
export const GLOSSARY = {
  gridConnection: {
    term: 'Grid connection',
    body: 'Do you get any power from the grid (your DisCo / “NEPA”)? With the grid, it recharges the battery whenever it’s on, so the battery only covers outages. Off-grid, solar is your only source, so the battery must carry you through every night.',
  },
  backupHours: {
    term: 'Backup hours',
    body: 'How long the battery must run your “On battery” appliances when there is no grid and no sun. More hours means a bigger, more expensive battery.',
    example: 'Light goes off at 7 pm and comes back at 5 am → 10 hours.',
  },
  autonomyDays: {
    term: 'Days of autonomy',
    body: 'How many days in a row the battery must last with no recharge at all: no sun and no grid (heavy rain, a long blackout). Each extra day multiplies the battery size.',
    example: '1 day suits most homes and offices. Use 2–3 for clinics, telecom sites or remote farms.',
  },
  batteryType: {
    term: 'Battery type',
    body: 'Lithium (LiFePO4) costs more upfront, but you can use about 90% of it and it lasts 10+ years. Tubular and AGM are cheaper, but only about 50% is usable, so you need roughly twice the capacity, and they last 2–4 years.',
  },
  designBasis: {
    term: 'Size the array for',
    body: '“Annual average” sizes the panels for a typical day. “Worst month” sizes them for the cloudiest month (rainy season in the south, harmattan haze in the north). That means more panels, but fewer shortfalls.',
  },
  peakSunHours: {
    term: 'Peak sun hours',
    body: 'A day’s sunshine squeezed into hours of full-strength sun. 1 kW of panels makes roughly this many kWh per day before losses. We use your state’s value; override it only if you have site data.',
    example: 'Abuja ≈ 5.5 h, Lagos ≈ 4.8 h, Kano ≈ 6 h.',
  },
  panelSize: {
    term: 'Panel size',
    body: 'Watts per panel. 550 W is the most common size in Nigeria today. Bigger panels mean fewer panels for the same total power.',
  },
  losses: {
    term: 'System losses',
    body: 'Power lost to heat, dust, wiring and conversion. Nigerian rooftops run hot, so 20% is a realistic default. Higher losses mean more panels.',
  },
  watts: {
    term: 'Watts',
    body: 'The running power printed on the appliance’s sticker or nameplate. Edit it to match yours.',
    example: 'A 1.5 HP AC ≈ 1,300 W; a 1.5 HP inverter AC ≈ 1,000 W.',
  },
  hoursPerDay: {
    term: 'Hours per day',
    body: 'How long it’s switched on each day. For ACs, enter the time it’s switched on; the calculator allows for the compressor cycling on and off.',
  },
  nightHours: {
    term: 'Night hours',
    body: 'Of its daily hours, how many are after sunset. Night use must come from the battery or the grid, so it drives the battery size.',
  },
  onBattery: {
    term: 'On battery',
    body: 'On: the battery is sized to run this appliance during outages and at night. “Sun / grid only”: it runs only when there’s sunshine or grid power. That keeps it off the battery and cuts the cost.',
    example: 'Good candidates for sun / grid only: ACs, pumps, irons, washing machines.',
  },
  dailyEnergy: {
    term: 'Daily energy use',
    body: 'All the electricity your appliances use in a day, in kWh (the “units” on your prepaid meter). This sets how many panels you need.',
  },
  peakDemand: {
    term: 'Peak demand',
    body: 'The most power drawn at one moment if everything runs together. This sets the inverter size.',
  },
  startingSurge: {
    term: 'Starting surge',
    body: 'Motors in ACs, fridges and pumps draw up to 3× their power for a second when they start. The inverter must handle this burst, or it trips.',
  },
  averageLoad: {
    term: '24-hour average',
    body: 'Your daily energy spread evenly over 24 hours. It shows how hard the system works on average, compared with the peak.',
  },
  inverterKva: {
    term: 'kVA inverter',
    body: 'The inverter’s size. kVA is “apparent power”; at the usual 0.8 power factor, a 5 kVA inverter runs about 4 kW of appliances. We add 25% headroom so it isn’t run at its limit.',
  },
  storage: {
    term: 'Storage required vs installed',
    body: 'The battery capacity your design needs, against what the nearest standard battery modules give you. The difference is spare capacity.',
  },
  usableKwh: {
    term: 'Usable kWh',
    body: 'The part of the battery you can safely use each day without shortening its life: about 90% for lithium and 50% for lead-acid.',
  },
  generation: {
    term: 'Expected generation',
    body: 'What the panels should produce on an average day at your location, after losses.',
  },
  worstMonth: {
    term: 'Worst month coverage',
    body: 'How much of your daily need the panels cover in the cloudiest month. Below 90%, expect to top up from the grid or a generator during that month.',
  },
  estimatedCost: {
    term: 'Estimated cost',
    body: 'Built from mid-market Nigerian prices for panels, batteries and inverters, plus cables, labour, transport and a contingency. Real quotes vary with brand and site, hence the range. Ask verified installers on SOLARIS for exact quotes.',
  },
} satisfies Record<string, Entry>;

export type GlossaryKey = keyof typeof GLOSSARY;

/** ⓘ caption bubble for a glossary term. */
export function Term({ k, className }: { k: GlossaryKey; className?: string }) {
  const e: Entry = GLOSSARY[k];
  return (
    <InfoTip term={e.term} className={className}>
      <p>{e.body}</p>
      {e.example && <p className="text-sun-200/90">{e.example}</p>}
    </InfoTip>
  );
}

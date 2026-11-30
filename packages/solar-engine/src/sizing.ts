import { resolveAssumptions } from './assumptions';
import { sizeBattery } from './battery';
import { estimateCost } from './cost';
import { findCatalogAppliance } from './data/appliances';
import { NATIONAL_FALLBACK, SOLAR_DATA_VERSION, findState } from './data/locations';
import { analyseEnergy, normaliseLoads, type NormalisedLoad } from './energy';
import { sizeInverter } from './inverter';
import { sizeChargeController, sizeSolarArray } from './panels';
import type { ApplianceLoad, DesignWarning, SavingsSuggestion, SizingInput, SizingResult } from './types';
import { ENGINE_VERSION } from './version';

export class SizingInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SizingInputError';
  }
}

/**
 * Full calculation pipeline: validate → energy → inverter → battery → solar →
 * charge controller → cost → engineering checks.
 *
 * Pure and deterministic: the same input (and engine/data version) always produces
 * the same output, which is what makes saved designs and quotations reproducible.
 */
export function calculateSystem(input: SizingInput): SizingResult {
  const result = calculateCore(input);
  result.savings = suggestSavings(input, result);
  return result;
}

function calculateCore(input: SizingInput): SizingResult {
  if (!Array.isArray(input.appliances) || input.appliances.length === 0) {
    throw new SizingInputError('At least one appliance is required.');
  }

  const found = findState(input.location.state);
  const resource = found ?? NATIONAL_FALLBACK;
  const { assumptions: a, overriddenKeys } = resolveAssumptions(
    resource,
    input.batteryChemistry,
    input.assumptions,
    input.referencePrices,
  );

  const loads = normaliseLoads(input.appliances, a.defaultNightFraction);
  if (loads.length === 0) {
    throw new SizingInputError('Every appliance has zero quantity, watts or hours — nothing to size.');
  }

  const energy = analyseEnergy(loads, input.backupHours);
  const inverter = sizeInverter(energy, a);
  const battery = sizeBattery(energy, inverter.recommendedKva, input.gridAvailable, input.autonomyDays, a);
  const solar = sizeSolarArray(energy, resource, a);
  const chargeController = sizeChargeController(solar.installedArrayKw, battery.bankVoltage, a);
  const cost = estimateCost(solar, battery, inverter, a);

  const warnings = collectWarnings({ found: Boolean(found), loads, overriddenKeys, energy, inverter, battery, solar, gridAvailable: input.gridAvailable, a });

  return {
    engineVersion: ENGINE_VERSION,
    dataVersion: SOLAR_DATA_VERSION,
    status: 'ESTIMATED_REVIEW_REQUIRED',
    location: { ...resource, resolved: Boolean(found) },
    energy,
    inverter,
    battery,
    solar,
    chargeController,
    cost,
    savings: [],
    assumptions: a,
    warnings,
  };
}

function collectWarnings(ctx: {
  found: boolean;
  loads: NormalisedLoad[];
  overriddenKeys: string[];
  energy: SizingResult['energy'];
  inverter: SizingResult['inverter'];
  battery: SizingResult['battery'];
  solar: SizingResult['solar'];
  gridAvailable: boolean;
  a: SizingResult['assumptions'];
}): DesignWarning[] {
  const w: DesignWarning[] = [];
  const { loads, inverter, battery, solar, a } = ctx;

  if (!ctx.found) {
    w.push({ code: 'UNKNOWN_LOCATION', severity: 'WARNING', message: 'Location not recognised — a conservative national solar resource value was used.' });
  }

  const surgeLoads = loads.filter((l) => l.surgeFactor >= 3);
  if (surgeLoads.length > 0) {
    w.push({
      code: 'HIGH_SURGE_LOAD',
      severity: 'WARNING',
      message: `Motor/compressor loads with high starting current: ${surgeLoads.map((l) => l.name).join(', ')}. The inverter was sized for surge; confirm against the inverter's datasheet surge rating.`,
    });
  }

  if (loads.some((l) => /air ?condition|\bac\b/i.test(l.name) || l.catalogId?.startsWith('ac-'))) {
    w.push({ code: 'AIR_CONDITIONING_LOAD', severity: 'INFO', message: 'Air conditioning dominates solar system cost. Inverter-type ACs and limiting night-time AC use significantly reduce battery size.' });
  }

  if (loads.some((l) => l.watts >= 1000 && l.surgeFactor === 1)) {
    w.push({ code: 'HIGH_HEATING_LOAD', severity: 'INFO', message: 'Heating appliances (iron, kettle, cooker) draw high power. Schedule them during peak sun hours.' });
  }

  if (solar.worstMonthCoverage < 0.9) {
    w.push({
      code: 'WORST_MONTH_SHORTFALL',
      severity: ctx.gridAvailable ? 'INFO' : 'WARNING',
      message: `In the lowest-irradiation month the array covers about ${Math.round(solar.worstMonthCoverage * 100)}% of daily needs. Expect to rely on grid or generator top-up, or size against the worst month.`,
    });
  }

  if (!battery.required) {
    w.push({ code: 'NO_BATTERY_STORAGE', severity: 'INFO', message: 'No battery storage was sized (zero backup hours). Loads will drop when there is no sun or grid.' });
  }

  if (battery.required && a.batteryChemistry !== 'LIFEPO4') {
    w.push({ code: 'LEAD_ACID_SHALLOW_DISCHARGE', severity: 'INFO', message: 'Lead-acid batteries are sized at 50% depth of discharge to protect cycle life, which roughly doubles the nominal capacity needed.' });
  }

  if (inverter.exceedsStandardRange) {
    w.push({ code: 'INVERTER_EXCEEDS_STANDARD_RANGE', severity: 'CRITICAL', message: 'The load exceeds a single standard inverter. This needs parallel inverters or a three-phase design by a qualified engineer.' });
  }

  if (inverter.recommendedKva > 15 || solar.installedArrayKw > 20) {
    w.push({ code: 'LARGE_SYSTEM', severity: 'WARNING', message: 'Commercial-scale system: a site survey and engineered design are required before quotation.' });
  }

  if (ctx.overriddenKeys.length > 0) {
    w.push({ code: 'ASSUMPTION_OVERRIDDEN', severity: 'INFO', message: `Custom assumptions applied: ${ctx.overriddenKeys.join(', ')}.` });
  }

  w.push({
    code: 'ENGINEERING_REVIEW_REQUIRED',
    severity: 'INFO',
    message: 'This is a calculated estimate, not an installer-approved design. Final sizing must be confirmed by a qualified installer against equipment datasheets and a site survey.',
  });

  return w;
}

/* ─────────────────────────────────────────────── savings suggestions */

const NON_INVERTER_AC_SWAP: Record<string, string> = {
  'ac-1hp': 'ac-inverter-1hp',
  'ac-1-5hp': 'ac-inverter-1-5hp',
  'ac-2hp': 'ac-inverter-2hp',
};

const isAirConditioner = (l: ApplianceLoad) =>
  !l.catalogId?.startsWith('server-') && (Boolean(l.catalogId?.startsWith('ac-')) || /air ?condition|ac/i.test(l.name));

const isCritical = (l: ApplianceLoad) => findCatalogAppliance(l.catalogId)?.category === 'MEDICAL';

const kwh = (n: number) => `${Math.round(n * 10) / 10} kWh`;

/**
 * Cost-cutting alternatives. Each is a full re-run of the engine with one change,
 * so the saving shown is exactly what the user would see if they made it.
 */
function suggestSavings(input: SizingInput, base: SizingResult): SavingsSuggestion[] {
  const baseTotal = base.cost.total;
  const baseBattery = base.battery.configuration?.installedNominalKwh ?? 0;
  const out: SavingsSuggestion[] = [];

  type Change = SavingsSuggestion['apply'];
  const applyChange = (change: Change): SizingInput => ({
    ...input,
    ...(change.backupHours !== undefined ? { backupHours: change.backupHours } : {}),
    appliances: input.appliances.map((l, i) => {
      const p = change.appliances?.find((c) => c.index === i);
      return p ? { ...l, ...p.patch } : l;
    }),
  });

  const tryVariant = (change: Change, make: (r: SizingResult) => Pick<SavingsSuggestion, 'code' | 'title' | 'detail'>) => {
    try {
      const r = calculateCore(applyChange(change));
      const saving = baseTotal - r.cost.total;
      if (saving >= Math.max(baseTotal * 0.03, 50_000)) out.push({ ...make(r), newTotal: r.cost.total, saving, apply: change });
    } catch {
      /* a variant that cannot be sized is simply not suggested */
    }
  };
  const batteryAfter = (r: SizingResult) => `Battery goes from ${kwh(baseBattery)} to ${kwh(r.battery.configuration?.installedNominalKwh ?? 0)}.`;
  const indexed = input.appliances.map((l, index) => ({ l, index }));
  const offBattery = (rows: typeof indexed) => rows.map(({ index }) => ({ index, patch: { backedUp: false } }));

  const acs = indexed.filter(({ l }) => isAirConditioner(l) && l.backedUp !== false);
  if (acs.length > 0 && base.battery.required) {
    tryVariant({ appliances: offBattery(acs) }, (r) => ({
      code: 'AC_OFF_BATTERY',
      title: 'Run the ACs on sun and grid only',
      detail: `Keep lights, fans, fridge and sockets on battery, and let the ACs run whenever there is sunshine or grid power. ${batteryAfter(r)}`,
    }));
  }

  const swaps = indexed.flatMap(({ l, index }) => {
    const from = findCatalogAppliance(l.catalogId);
    const to = l.catalogId ? findCatalogAppliance(NON_INVERTER_AC_SWAP[l.catalogId]) : undefined;
    if (!from || !to) return [];
    const patch: Partial<ApplianceLoad> = { catalogId: to.id, name: to.name, watts: Math.round((l.watts * to.defaultWatts) / from.defaultWatts), surgeFactor: to.surgeFactor, dutyCycle: to.dutyCycle ?? 1 };
    return [{ index, patch }];
  });
  if (swaps.length > 0) {
    tryVariant({ appliances: swaps }, (r) => ({
      code: 'INVERTER_AC',
      title: 'Choose inverter-type ACs',
      detail: `Inverter ACs soft-start and run at about half power once the room is cool. They cost more to buy, but shrink the inverter and battery. ${batteryAfter(r)} Inverter: ${r.inverter.recommendedKva} kVA instead of ${base.inverter.recommendedKva} kVA.`,
    }));
  }

  const heavy = indexed.filter(({ l }) => !isAirConditioner(l) && !isCritical(l) && l.backedUp !== false && l.watts >= 800);
  if (heavy.length > 0 && base.battery.required) {
    tryVariant({ appliances: offBattery(heavy) }, (r) => ({
      code: 'HEAVY_LOADS_OFF_BATTERY',
      title: 'Use heavy appliances in the daytime',
      detail: `${heavy.map(({ l }) => l.name).join(', ')} draw a lot of power. Using them only when there is sun or grid power keeps them off the battery. ${batteryAfter(r)}`,
    }));
  }

  if (input.backupHours > 6 && base.battery.required) {
    tryVariant({ backupHours: 6 }, (r) => ({
      code: 'SHORTER_BACKUP',
      title: `Plan for 6 hours of backup instead of ${input.backupHours}`,
      detail: `An evening of backup covers most outages; the panels recharge the battery the next morning. ${batteryAfter(r)}`,
    }));
  }

  return out.sort((x, y) => y.saving - x.saving);
}

import type { ApplianceCategory } from '../types';

export interface CatalogAppliance {
  id: string;
  name: string;
  category: ApplianceCategory;
  /** Typical running power per unit, in watts. */
  defaultWatts: number;
  /** Starting surge multiple of running power. */
  surgeFactor: number;
  /** A sensible starting value for the calculator. */
  typicalHoursPerDay: number;
  /** Typical share of operating hours after sunset. */
  typicalNightFraction: number;
  /**
   * Share of "on" hours the appliance draws rated power (thermostat cycling).
   * Omitted = 1. Refrigeration entries already use effective compressor hours.
   */
  dutyCycle?: number;
  note?: string;
}

const AC_NOTE = 'Hours = time switched on. The compressor cycles, so average draw is about 75% of rating.';
const INV_AC_NOTE = 'Soft-start; once the room is cool it runs at about half its rating.';

/**
 * Appliance reference catalogue for Nigerian homes, offices and small businesses
 * across sectors (clinics, schools, shops, salons, worship centres, farms,
 * filling stations). Wattages are typical nameplate/running values — users
 * should edit them to match their own equipment. Seeded into the `appliances`
 * table; the engine uses surge factors and duty cycles when the client does not
 * supply them.
 */
export const APPLIANCE_CATALOG: readonly CatalogAppliance[] = [
  // Lighting
  { id: 'led-bulb', name: 'LED bulb', category: 'LIGHTING', defaultWatts: 10, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.9 },
  { id: 'led-tube', name: 'LED tube light', category: 'LIGHTING', defaultWatts: 20, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.9 },
  { id: 'led-panel', name: 'LED ceiling panel (office)', category: 'LIGHTING', defaultWatts: 40, surgeFactor: 1, typicalHoursPerDay: 9, typicalNightFraction: 0.2 },
  { id: 'security-light', name: 'Outdoor security light', category: 'LIGHTING', defaultWatts: 30, surgeFactor: 1, typicalHoursPerDay: 12, typicalNightFraction: 1 },
  { id: 'floodlight', name: 'LED floodlight (100 W)', category: 'LIGHTING', defaultWatts: 100, surgeFactor: 1, typicalHoursPerDay: 12, typicalNightFraction: 1 },
  { id: 'led-signage', name: 'Illuminated shop sign', category: 'LIGHTING', defaultWatts: 80, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.8 },

  // Cooling
  { id: 'ceiling-fan', name: 'Ceiling fan', category: 'COOLING', defaultWatts: 75, surgeFactor: 1.5, typicalHoursPerDay: 10, typicalNightFraction: 0.6 },
  { id: 'standing-fan', name: 'Standing fan', category: 'COOLING', defaultWatts: 60, surgeFactor: 1.5, typicalHoursPerDay: 8, typicalNightFraction: 0.6 },
  { id: 'exhaust-fan', name: 'Extractor / exhaust fan', category: 'COOLING', defaultWatts: 40, surgeFactor: 1.5, typicalHoursPerDay: 6, typicalNightFraction: 0.3 },
  { id: 'air-cooler', name: 'Evaporative air cooler', category: 'COOLING', defaultWatts: 150, surgeFactor: 1.5, typicalHoursPerDay: 8, typicalNightFraction: 0.5 },
  { id: 'ac-1hp', name: 'Air conditioner (1 HP)', category: 'COOLING', defaultWatts: 900, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.75, note: AC_NOTE },
  { id: 'ac-1-5hp', name: 'Air conditioner (1.5 HP)', category: 'COOLING', defaultWatts: 1300, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.75, note: AC_NOTE },
  { id: 'ac-2hp', name: 'Air conditioner (2 HP)', category: 'COOLING', defaultWatts: 1800, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.75, note: AC_NOTE },
  { id: 'ac-2-5hp', name: 'Air conditioner (2.5 HP)', category: 'COOLING', defaultWatts: 2200, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.5, dutyCycle: 0.75, note: AC_NOTE },
  { id: 'ac-standing-3hp', name: 'Standing AC (3 HP)', category: 'COOLING', defaultWatts: 2700, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.3, dutyCycle: 0.8, note: 'Halls, churches and offices. Usually needs a large inverter.' },
  { id: 'ac-inverter-1hp', name: 'Inverter air conditioner (1 HP)', category: 'COOLING', defaultWatts: 750, surgeFactor: 1.5, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.55, note: INV_AC_NOTE },
  { id: 'ac-inverter-1-5hp', name: 'Inverter air conditioner (1.5 HP)', category: 'COOLING', defaultWatts: 1000, surgeFactor: 1.5, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.55, note: INV_AC_NOTE },
  { id: 'ac-inverter-2hp', name: 'Inverter air conditioner (2 HP)', category: 'COOLING', defaultWatts: 1400, surgeFactor: 1.5, typicalHoursPerDay: 6, typicalNightFraction: 0.6, dutyCycle: 0.55, note: INV_AC_NOTE },

  // Refrigeration
  { id: 'fridge', name: 'Refrigerator', category: 'REFRIGERATION', defaultWatts: 150, surgeFactor: 3, typicalHoursPerDay: 12, typicalNightFraction: 0.5, note: 'Hours = effective compressor run time, not hours plugged in.' },
  { id: 'chest-freezer', name: 'Chest freezer', category: 'REFRIGERATION', defaultWatts: 200, surgeFactor: 3, typicalHoursPerDay: 12, typicalNightFraction: 0.5, note: 'Hours = effective compressor run time.' },
  { id: 'inverter-fridge', name: 'Inverter refrigerator', category: 'REFRIGERATION', defaultWatts: 100, surgeFactor: 1.5, typicalHoursPerDay: 12, typicalNightFraction: 0.5 },
  { id: 'solar-dc-freezer', name: 'Solar DC freezer', category: 'REFRIGERATION', defaultWatts: 80, surgeFactor: 1.2, typicalHoursPerDay: 12, typicalNightFraction: 0.5, note: 'Efficient direct-current freezer built for solar.' },
  { id: 'display-chiller', name: 'Drinks display chiller', category: 'REFRIGERATION', defaultWatts: 350, surgeFactor: 3, typicalHoursPerDay: 14, typicalNightFraction: 0.4, note: 'Hours = effective compressor run time.' },
  { id: 'upright-freezer', name: 'Upright commercial freezer', category: 'REFRIGERATION', defaultWatts: 450, surgeFactor: 3, typicalHoursPerDay: 14, typicalNightFraction: 0.5, note: 'Hours = effective compressor run time.' },

  // Entertainment
  { id: 'tv-32', name: 'LED TV (32")', category: 'ENTERTAINMENT', defaultWatts: 50, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.6 },
  { id: 'tv-55', name: 'LED TV (55")', category: 'ENTERTAINMENT', defaultWatts: 120, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.6 },
  { id: 'tv-75', name: 'LED TV (75")', category: 'ENTERTAINMENT', defaultWatts: 220, surgeFactor: 1, typicalHoursPerDay: 5, typicalNightFraction: 0.6 },
  { id: 'decoder', name: 'Satellite decoder', category: 'ENTERTAINMENT', defaultWatts: 20, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.6 },
  { id: 'sound-system', name: 'Home sound system', category: 'ENTERTAINMENT', defaultWatts: 100, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.6 },
  { id: 'game-console', name: 'Game console', category: 'ENTERTAINMENT', defaultWatts: 180, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.6 },

  // Networking & IT infrastructure
  { id: 'router', name: 'Wi-Fi router / modem', category: 'NETWORKING', defaultWatts: 15, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'mifi', name: 'MiFi / 4G hotspot', category: 'NETWORKING', defaultWatts: 5, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'starlink', name: 'Starlink satellite internet', category: 'NETWORKING', defaultWatts: 75, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5, note: 'Standard kit averages 50–75 W; more when melting rain.' },
  { id: 'access-point', name: 'Wi-Fi access point', category: 'NETWORKING', defaultWatts: 12, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'switch-8', name: 'Network switch (8-port)', category: 'NETWORKING', defaultWatts: 10, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'switch-24', name: 'Network switch (24-port)', category: 'NETWORKING', defaultWatts: 30, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'poe-switch', name: 'PoE switch (cameras / access points)', category: 'NETWORKING', defaultWatts: 120, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5, note: 'Includes the power it feeds to cameras and access points.' },
  { id: 'firewall', name: 'Firewall / VPN appliance', category: 'NETWORKING', defaultWatts: 25, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'nas', name: 'NAS storage (2–4 bay)', category: 'NETWORKING', defaultWatts: 40, surgeFactor: 1.2, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'server-tower', name: 'Small office server (tower)', category: 'NETWORKING', defaultWatts: 250, surgeFactor: 1.2, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'server-rack-1u', name: 'Rack server (1U)', category: 'NETWORKING', defaultWatts: 350, surgeFactor: 1.2, typicalHoursPerDay: 24, typicalNightFraction: 0.5, note: 'Average draw; check the PSU rating and actual load.' },
  { id: 'server-rack-2u', name: 'Rack server (2U)', category: 'NETWORKING', defaultWatts: 500, surgeFactor: 1.2, typicalHoursPerDay: 24, typicalNightFraction: 0.5, note: 'Average draw; check the PSU rating and actual load.' },
  { id: 'server-room-ac', name: 'Server room AC (1.5 HP, 24/7)', category: 'NETWORKING', defaultWatts: 1300, surgeFactor: 3, typicalHoursPerDay: 24, typicalNightFraction: 0.5, dutyCycle: 0.6, note: 'Continuous cooling is the biggest cost of an on-site server room.' },
  { id: 'ip-phone', name: 'IP desk phone', category: 'NETWORKING', defaultWatts: 6, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },

  // Office
  { id: 'laptop', name: 'Laptop', category: 'OFFICE', defaultWatts: 65, surgeFactor: 1, typicalHoursPerDay: 8, typicalNightFraction: 0.3 },
  { id: 'desktop', name: 'Desktop computer + monitor', category: 'OFFICE', defaultWatts: 250, surgeFactor: 1, typicalHoursPerDay: 8, typicalNightFraction: 0.2 },
  { id: 'monitor', name: 'Extra monitor (24")', category: 'OFFICE', defaultWatts: 25, surgeFactor: 1, typicalHoursPerDay: 8, typicalNightFraction: 0.2 },
  { id: 'phone-charger', name: 'Phone charger', category: 'OFFICE', defaultWatts: 10, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.6 },
  { id: 'inkjet-printer', name: 'Inkjet printer', category: 'OFFICE', defaultWatts: 30, surgeFactor: 1, typicalHoursPerDay: 1, typicalNightFraction: 0 },
  { id: 'laser-printer', name: 'Laser printer', category: 'OFFICE', defaultWatts: 400, surgeFactor: 1.5, typicalHoursPerDay: 0.5, typicalNightFraction: 0 },
  { id: 'photocopier', name: 'Photocopier', category: 'OFFICE', defaultWatts: 1200, surgeFactor: 1.5, typicalHoursPerDay: 1, typicalNightFraction: 0, note: 'Fuser heats up on each wake; peak draw is high.' },
  { id: 'projector', name: 'Projector', category: 'OFFICE', defaultWatts: 250, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.1 },
  { id: 'shredder', name: 'Paper shredder', category: 'OFFICE', defaultWatts: 200, surgeFactor: 2, typicalHoursPerDay: 0.2, typicalNightFraction: 0 },
  { id: 'pos-terminal', name: 'POS terminal', category: 'OFFICE', defaultWatts: 15, surgeFactor: 1, typicalHoursPerDay: 10, typicalNightFraction: 0.2 },
  { id: 'cash-counter', name: 'Note counting machine', category: 'OFFICE', defaultWatts: 60, surgeFactor: 1.5, typicalHoursPerDay: 1, typicalNightFraction: 0 },

  // Kitchen
  { id: 'microwave', name: 'Microwave oven', category: 'KITCHEN', defaultWatts: 1200, surgeFactor: 1.5, typicalHoursPerDay: 0.3, typicalNightFraction: 0.5 },
  { id: 'blender', name: 'Blender', category: 'KITCHEN', defaultWatts: 400, surgeFactor: 2, typicalHoursPerDay: 0.2, typicalNightFraction: 0.3 },
  { id: 'kettle', name: 'Electric kettle', category: 'KITCHEN', defaultWatts: 1500, surgeFactor: 1, typicalHoursPerDay: 0.3, typicalNightFraction: 0.5 },
  { id: 'toaster', name: 'Toaster / sandwich maker', category: 'KITCHEN', defaultWatts: 800, surgeFactor: 1, typicalHoursPerDay: 0.2, typicalNightFraction: 0.2 },
  { id: 'rice-cooker', name: 'Rice cooker', category: 'KITCHEN', defaultWatts: 700, surgeFactor: 1, typicalHoursPerDay: 0.7, typicalNightFraction: 0.5 },
  { id: 'air-fryer', name: 'Air fryer', category: 'KITCHEN', defaultWatts: 1500, surgeFactor: 1, typicalHoursPerDay: 0.4, typicalNightFraction: 0.5 },
  { id: 'hot-plate', name: 'Electric hot plate / cooker', category: 'KITCHEN', defaultWatts: 1500, surgeFactor: 1, typicalHoursPerDay: 1, typicalNightFraction: 0.5, note: 'Heating loads are expensive to run on solar.' },

  // Laundry & personal care
  { id: 'washing-machine', name: 'Washing machine', category: 'LAUNDRY', defaultWatts: 500, surgeFactor: 2, typicalHoursPerDay: 1, typicalNightFraction: 0 },
  { id: 'pressing-iron', name: 'Pressing iron', category: 'LAUNDRY', defaultWatts: 1000, surgeFactor: 1, typicalHoursPerDay: 0.5, typicalNightFraction: 0, note: 'Heating load — best used during peak sun.' },
  { id: 'hair-dryer', name: 'Hand hair dryer', category: 'LAUNDRY', defaultWatts: 1200, surgeFactor: 1, typicalHoursPerDay: 0.2, typicalNightFraction: 0.3 },
  { id: 'vacuum', name: 'Vacuum cleaner', category: 'LAUNDRY', defaultWatts: 1000, surgeFactor: 2, typicalHoursPerDay: 0.3, typicalNightFraction: 0 },

  // Water
  { id: 'pump-0-5hp', name: 'Water pump (0.5 HP)', category: 'WATER', defaultWatts: 450, surgeFactor: 3.5, typicalHoursPerDay: 1, typicalNightFraction: 0 },
  { id: 'pump-1hp', name: 'Water pump (1 HP)', category: 'WATER', defaultWatts: 800, surgeFactor: 3.5, typicalHoursPerDay: 1, typicalNightFraction: 0 },
  { id: 'borehole-pump-1-5hp', name: 'Borehole submersible pump (1.5 HP)', category: 'WATER', defaultWatts: 1100, surgeFactor: 3.5, typicalHoursPerDay: 1.5, typicalNightFraction: 0, note: 'Run in the day to fill the tank — no battery needed.' },
  { id: 'water-dispenser', name: 'Water dispenser (hot/cold)', category: 'WATER', defaultWatts: 500, surgeFactor: 2, typicalHoursPerDay: 4, typicalNightFraction: 0.4 },
  { id: 'water-heater', name: 'Water heater (geyser)', category: 'WATER', defaultWatts: 3000, surgeFactor: 1, typicalHoursPerDay: 1, typicalNightFraction: 0.5, dutyCycle: 0.6, note: 'Very expensive on solar — consider a solar water heater or gas.' },

  // Security
  { id: 'cctv-4', name: 'CCTV system (4 cameras + DVR)', category: 'SECURITY', defaultWatts: 60, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'cctv-8', name: 'CCTV system (8 cameras + NVR)', category: 'SECURITY', defaultWatts: 110, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'electric-fence', name: 'Electric fence energiser', category: 'SECURITY', defaultWatts: 15, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'gate-motor', name: 'Automatic gate motor', category: 'SECURITY', defaultWatts: 300, surgeFactor: 3, typicalHoursPerDay: 0.2, typicalNightFraction: 0.4 },
  { id: 'access-control', name: 'Access control / intercom', category: 'SECURITY', defaultWatts: 20, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },

  // Medical (clinics, pharmacies, labs)
  { id: 'vaccine-fridge', name: 'Vaccine refrigerator (solar direct drive)', category: 'MEDICAL', defaultWatts: 60, surgeFactor: 1.5, typicalHoursPerDay: 24, typicalNightFraction: 0.5, dutyCycle: 0.5 },
  { id: 'pharmacy-fridge', name: 'Pharmacy / lab refrigerator', category: 'MEDICAL', defaultWatts: 200, surgeFactor: 3, typicalHoursPerDay: 14, typicalNightFraction: 0.5, note: 'Hours = effective compressor run time.' },
  { id: 'oxygen-concentrator', name: 'Oxygen concentrator', category: 'MEDICAL', defaultWatts: 350, surgeFactor: 2, typicalHoursPerDay: 12, typicalNightFraction: 0.5, note: 'Critical load — always keep it on battery backup.' },
  { id: 'patient-monitor', name: 'Patient monitor', category: 'MEDICAL', defaultWatts: 50, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5 },
  { id: 'suction-machine', name: 'Suction machine', category: 'MEDICAL', defaultWatts: 200, surgeFactor: 2.5, typicalHoursPerDay: 1, typicalNightFraction: 0.3 },
  { id: 'nebuliser', name: 'Nebuliser', category: 'MEDICAL', defaultWatts: 100, surgeFactor: 2, typicalHoursPerDay: 1, typicalNightFraction: 0.4 },
  { id: 'microscope', name: 'LED lab microscope', category: 'MEDICAL', defaultWatts: 20, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0 },
  { id: 'centrifuge', name: 'Lab centrifuge', category: 'MEDICAL', defaultWatts: 250, surgeFactor: 2.5, typicalHoursPerDay: 1, typicalNightFraction: 0 },
  { id: 'haematology-analyser', name: 'Haematology / chemistry analyser', category: 'MEDICAL', defaultWatts: 300, surgeFactor: 1.5, typicalHoursPerDay: 6, typicalNightFraction: 0 },
  { id: 'ultrasound', name: 'Ultrasound scanner', category: 'MEDICAL', defaultWatts: 300, surgeFactor: 1.5, typicalHoursPerDay: 4, typicalNightFraction: 0 },
  { id: 'autoclave', name: 'Autoclave / steriliser', category: 'MEDICAL', defaultWatts: 2000, surgeFactor: 1, typicalHoursPerDay: 1, typicalNightFraction: 0, dutyCycle: 0.7, note: 'Heating load — schedule it in peak sun.' },
  { id: 'infant-incubator', name: 'Infant incubator', category: 'MEDICAL', defaultWatts: 400, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5, dutyCycle: 0.4, note: 'Critical load — always keep it on battery backup.' },

  // Commercial (shops, salons, restaurants, worship centres, schools, farms, filling stations)
  { id: 'hair-clipper', name: 'Hair clipper (barbing)', category: 'COMMERCIAL', defaultWatts: 15, surgeFactor: 1, typicalHoursPerDay: 6, typicalNightFraction: 0.3 },
  { id: 'hood-dryer', name: 'Salon hood dryer', category: 'COMMERCIAL', defaultWatts: 1000, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.1, dutyCycle: 0.7 },
  { id: 'hair-straightener', name: 'Hair straightener / tong', category: 'COMMERCIAL', defaultWatts: 60, surgeFactor: 1, typicalHoursPerDay: 3, typicalNightFraction: 0.1 },
  { id: 'sewing-machine', name: 'Electric sewing machine', category: 'COMMERCIAL', defaultWatts: 100, surgeFactor: 2, typicalHoursPerDay: 6, typicalNightFraction: 0.1 },
  { id: 'industrial-sewing', name: 'Industrial sewing machine (servo)', category: 'COMMERCIAL', defaultWatts: 550, surgeFactor: 2, typicalHoursPerDay: 4, typicalNightFraction: 0.1, dutyCycle: 0.4 },
  { id: 'commercial-blender', name: 'Commercial blender', category: 'COMMERCIAL', defaultWatts: 1500, surgeFactor: 2, typicalHoursPerDay: 0.5, typicalNightFraction: 0.2 },
  { id: 'popcorn-machine', name: 'Popcorn machine', category: 'COMMERCIAL', defaultWatts: 1200, surgeFactor: 1, typicalHoursPerDay: 2, typicalNightFraction: 0.3, dutyCycle: 0.6 },
  { id: 'pa-system', name: 'PA system (amplifier + speakers)', category: 'COMMERCIAL', defaultWatts: 500, surgeFactor: 1.2, typicalHoursPerDay: 4, typicalNightFraction: 0.4, note: 'Worship centres and events; average draw is below the amplifier rating.' },
  { id: 'stage-light', name: 'LED stage light (PAR)', category: 'COMMERCIAL', defaultWatts: 60, surgeFactor: 1, typicalHoursPerDay: 4, typicalNightFraction: 0.5 },
  { id: 'musical-keyboard', name: 'Keyboard / instrument amp', category: 'COMMERCIAL', defaultWatts: 80, surgeFactor: 1, typicalHoursPerDay: 4, typicalNightFraction: 0.4 },
  { id: 'fuel-dispenser', name: 'Fuel dispenser pump', category: 'COMMERCIAL', defaultWatts: 750, surgeFactor: 3, typicalHoursPerDay: 6, typicalNightFraction: 0.3, dutyCycle: 0.5, note: 'Motor load; motor runs only while dispensing.' },
  { id: 'grinding-machine', name: 'Grinding / milling machine (3 HP)', category: 'COMMERCIAL', defaultWatts: 2200, surgeFactor: 3, typicalHoursPerDay: 3, typicalNightFraction: 0, note: 'Large motor — needs a big inverter; run it in the day.' },
  { id: 'egg-incubator', name: 'Egg incubator (poultry)', category: 'COMMERCIAL', defaultWatts: 150, surgeFactor: 1, typicalHoursPerDay: 24, typicalNightFraction: 0.5, dutyCycle: 0.6 },
  { id: 'poultry-brooder', name: 'Poultry brooder lamp', category: 'COMMERCIAL', defaultWatts: 100, surgeFactor: 1, typicalHoursPerDay: 12, typicalNightFraction: 0.8 },
  { id: 'welding-machine', name: 'Inverter welding machine', category: 'COMMERCIAL', defaultWatts: 3500, surgeFactor: 1.5, typicalHoursPerDay: 2, typicalNightFraction: 0, dutyCycle: 0.5, note: 'Very heavy load; run on direct sun or grid only.' },
];

export function findCatalogAppliance(id: string | undefined): CatalogAppliance | undefined {
  if (!id) return undefined;
  return APPLIANCE_CATALOG.find((a) => a.id === id);
}

/**
 * DEVELOPMENT DEMO DATA — never run against production.
 *
 *   npm run db:seed:demo -w @solaris/api            create / refresh demo businesses
 *   npm run db:seed:demo -w @solaris/api -- --remove delete them again
 *
 * Creates two clearly labelled "Demo" businesses (a vendor and an installer)
 * with listings and their own logins, so both sides of the marketplace and
 * messaging can be tested locally. Prices are illustrative, not market data.
 */
import 'dotenv/config';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { highlights, type ItemSnap } from '../src/modules/deals/deal-highlights';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const PASSWORD = 'DemoSolar2026';
const DEMO_EMAILS = ['vendor@demo.solaris.local', 'installer@demo.solaris.local'];
const DEMO_SLUGS = ['demo-lagos-solar-supplies', 'demo-abuja-solar-installers'];

async function remove() {
  const orgs = await prisma.organization.findMany({ where: { slug: { in: DEMO_SLUGS } }, select: { id: true } });
  const orgIds = orgs.map((o) => o.id);
  const plans = await prisma.paymentPlan.findMany({ where: { organizationId: { in: orgIds } }, select: { id: true } });
  await prisma.payment.deleteMany({ where: { planCharge: { planId: { in: plans.map((p) => p.id) } } } });
  await prisma.paymentPlan.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.dealApplication.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.deal.deleteMany({ where: { organizationId: { in: orgIds } } });
  const orders = await prisma.order.findMany({ where: { organizationId: { in: orgIds } }, select: { id: true } });
  await prisma.payment.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.quotation.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.conversation.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.product.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.service.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  const users = await prisma.user.findMany({ where: { email: { in: DEMO_EMAILS } }, select: { id: true } });
  await prisma.message.deleteMany({ where: { senderId: { in: users.map((u) => u.id) } } });
  await prisma.user.deleteMany({ where: { email: { in: DEMO_EMAILS } } });
  console.log(`✔ removed ${orgIds.length} demo businesses and ${users.length} demo users`);
}

async function owner(email: string, firstName: string, role: 'VENDOR' | 'INSTALLER') {
  const passwordHash = await hash(PASSWORD, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash, firstName, lastName: 'Demo', roles: ['CONSUMER', role], termsAcceptedAt: new Date(), emailVerifiedAt: new Date() },
  });
}

async function seed() {
  await remove();
  const allStates = ['Lagos', 'Ogun', 'Oyo', 'Osun', 'Ekiti', 'Ondo', 'Edo', 'Delta', 'Rivers', 'Federal Capital Territory', 'Kaduna', 'Kano'];

  const v = await owner(DEMO_EMAILS[0]!, 'Tola', 'VENDOR');
  const vendor = await prisma.organization.create({
    data: {
      name: 'Demo — Lagos Solar Supplies',
      slug: DEMO_SLUGS[0]!,
      types: ['VENDOR'],
      verification: 'VERIFIED',
      verifiedAt: new Date(),
      verificationNote: 'Demo data',
      tagline: 'Tier-1 panels, hybrid inverters & lithium batteries — delivered across the South-West',
      description:
        'DEMO BUSINESS for local testing. We stock mono PERC and N-type panels, hybrid inverters from 3.5 to 10 kVA and LiFePO4 batteries, with delivery from our Ikeja warehouse.',
      state: 'Lagos',
      city: 'Ikeja',
      phone: '+2348030000001',
      serviceStates: allStates,
      yearsInBusiness: 6,
      cacNumber: 'RC 0000001',
      // Test-mode payout connection so online payments and plans work locally.
      paystackSubaccountCode: 'ACCT_mock_demo',
      payoutBankCode: '058',
      payoutBankName: 'Guaranty Trust Bank',
      payoutAccountName: 'DEMO ACCOUNT HOLDER',
      payoutAccountLast4: '7890',
      payoutsEnabledAt: new Date(),
      memberships: { create: { userId: v.id, role: 'OWNER' } },
      subscription: { create: { plan: 'FREE' } },
    },
  });

  const products: Array<{ name: string; category: 'SOLAR_PANEL' | 'INVERTER' | 'BATTERY' | 'CHARGE_CONTROLLER' | 'MOUNTING' | 'CABLE_AND_PROTECTION'; brand: string; price: number; stock: number; specs: Record<string, string | number>; featured?: boolean }> = [
    { name: '550W Mono PERC Solar Panel', category: 'SOLAR_PANEL', brand: 'Jinko', price: 165_000, stock: 120, specs: { watts: 550, cellType: 'Mono PERC', efficiency: 21.3, warrantyYears: 12 }, featured: true },
    { name: '450W Mono Half-Cell Solar Panel', category: 'SOLAR_PANEL', brand: 'Canadian Solar', price: 135_000, stock: 64, specs: { watts: 450, cellType: 'Mono half-cell', efficiency: 20.6, warrantyYears: 12 } },
    { name: '5kVA 48V Hybrid Inverter', category: 'INVERTER', brand: 'Growatt', price: 850_000, stock: 18, specs: { kva: 5, batteryVoltage: 48, inverterType: 'Hybrid', mpptAmps: 100, warrantyYears: 2 }, featured: true },
    { name: '3.5kVA 24V Hybrid Inverter', category: 'INVERTER', brand: 'Felicity', price: 520_000, stock: 25, specs: { kva: 3.5, batteryVoltage: 24, inverterType: 'Hybrid', mpptAmps: 80, warrantyYears: 2 } },
    { name: '10kVA 48V Hybrid Inverter', category: 'INVERTER', brand: 'Deye', price: 1_650_000, stock: 6, specs: { kva: 10, batteryVoltage: 48, inverterType: 'Hybrid', mpptAmps: 200, warrantyYears: 5 } },
    { name: '5.12kWh 48V LiFePO4 Battery', category: 'BATTERY', brand: 'Pylontech', price: 1_750_000, stock: 30, specs: { kwh: 5.12, voltage: 51.2, ah: 100, chemistry: 'LiFePO4', cycles: 6000, warrantyYears: 5 }, featured: true },
    { name: '2.56kWh 24V LiFePO4 Battery', category: 'BATTERY', brand: 'Felicity', price: 950_000, stock: 4, specs: { kwh: 2.56, voltage: 25.6, ah: 100, chemistry: 'LiFePO4', cycles: 4000, warrantyYears: 3 } },
    { name: '220Ah 12V Tubular Battery', category: 'BATTERY', brand: 'Luminous', price: 360_000, stock: 40, specs: { kwh: 2.64, voltage: 12, ah: 220, chemistry: 'Tubular lead-acid', cycles: 1500, warrantyYears: 2 } },
    { name: '60A MPPT Charge Controller', category: 'CHARGE_CONTROLLER', brand: 'Victron', price: 180_000, stock: 12, specs: { amps: 60, voltage: 48, controllerType: 'MPPT' } },
    { name: 'Roof Mounting Kit (4 panels)', category: 'MOUNTING', brand: 'Generic', price: 45_000, stock: 50, specs: { material: 'Anodised aluminium' } },
    { name: 'DC Breaker & Surge Protection Kit', category: 'CABLE_AND_PROTECTION', brand: 'Chint', price: 65_000, stock: 35, specs: { rating: '63A DC breaker + 1000V SPD' } },
  ];
  for (const [i, p] of products.entries()) {
    await prisma.product.create({
      data: {
        organizationId: vendor.id,
        slug: `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-demo${i}`,
        name: p.name,
        category: p.category,
        brand: p.brand,
        price: p.price,
        stockQuantity: p.stock,
        specifications: p.specs,
        description: 'Demo listing for local testing. Specifications and prices are illustrative.',
        status: 'PUBLISHED',
        isFeatured: Boolean(p.featured),
      },
    });
  }

  const ins = await owner(DEMO_EMAILS[1]!, 'Musa', 'INSTALLER');
  const installer = await prisma.organization.create({
    data: {
      name: 'Demo — Abuja Solar Installers',
      slug: DEMO_SLUGS[1]!,
      types: ['INSTALLER', 'VENDOR'],
      verification: 'VERIFIED',
      verifiedAt: new Date(),
      verificationNote: 'Demo data',
      tagline: 'Certified hybrid & off-grid installations in FCT, Niger, Nasarawa and Kaduna',
      description: 'DEMO BUSINESS for local testing. Site surveys, system design, installation and maintenance for homes, offices and filling stations.',
      state: 'Federal Capital Territory',
      city: 'Gwarinpa',
      phone: '+2348030000002',
      serviceStates: ['Federal Capital Territory', 'Niger', 'Nasarawa', 'Kaduna', 'Kogi'],
      yearsInBusiness: 9,
      cacNumber: 'RC 0000002',
      // Test-mode payout connection so online payments and plans work locally.
      paystackSubaccountCode: 'ACCT_mock_demo',
      payoutBankCode: '058',
      payoutBankName: 'Guaranty Trust Bank',
      payoutAccountName: 'DEMO ACCOUNT HOLDER',
      payoutAccountLast4: '7890',
      payoutsEnabledAt: new Date(),
      memberships: { create: { userId: ins.id, role: 'OWNER' } },
      subscription: { create: { plan: 'FREE' } },
    },
  });
  const services: Array<{ title: string; category: 'SITE_SURVEY' | 'INSTALLATION' | 'MAINTENANCE' | 'BATTERY_REPLACEMENT' | 'SYSTEM_DESIGN'; priceType: 'FIXED' | 'FROM' | 'ON_QUOTE'; price: number | null; description: string }> = [
    { title: 'Site survey & load assessment', category: 'SITE_SURVEY', priceType: 'FIXED', price: 25_000, description: 'On-site visit, roof assessment, load audit and written recommendation within 48 hours.' },
    { title: 'Hybrid system design review', category: 'SYSTEM_DESIGN', priceType: 'FIXED', price: 15_000, description: 'We review your SOLARIS design against your site and equipment datasheets and send an approved design.' },
    { title: '3.5–5kVA hybrid installation', category: 'INSTALLATION', priceType: 'FROM', price: 250_000, description: 'Full installation with mounting, DC/AC protection, earthing and commissioning. 12-month workmanship warranty.' },
    { title: 'Quarterly maintenance visit', category: 'MAINTENANCE', priceType: 'FROM', price: 30_000, description: 'Panel cleaning, torque checks, battery health test and firmware updates.' },
    { title: 'Battery bank replacement', category: 'BATTERY_REPLACEMENT', priceType: 'ON_QUOTE', price: null, description: 'Swap tubular banks for LiFePO4, including inverter settings changes.' },
  ];
  for (const s of services) await prisma.service.create({ data: { ...s, organizationId: installer.id, status: 'PUBLISHED' } });


  // ── Demo deals: one of each kind. Financing/metered ones are pre-approved for local testing only.
  const vp = await prisma.product.findMany({ where: { organizationId: vendor.id } });
  const byName = (n: string) => vp.find((p) => p.name.startsWith(n))!;
  const snap = (p: (typeof vp)[number], quantity = 1): ItemSnap => ({ productId: p.id, serviceId: null, quantity, snapshot: { name: p.name, price: Number(p.price), image: p.images[0] ?? null, category: p.category } });
  const ends = new Date(Date.now() + 30 * 86_400_000);

  const deals: Array<{ org: string; title: string; summary: string; terms: Record<string, unknown> & { type: string }; items?: ItemSnap[]; endsAt?: Date; featured?: boolean; licence?: string }> = [
    {
      org: vendor.id,
      title: '5kVA complete home package',
      summary: '5kVA hybrid inverter, 2 × 5.12kWh lithium and 6 × 550W panels — installed',
      terms: { type: 'BUNDLE', bundlePrice: 5_900_000, includesInstallation: true, includesDelivery: true, systemSizeKva: 5 },
      items: [snap(byName('5kVA 48V')), snap(byName('5.12kWh'), 2), snap(byName('550W'), 6)],
      featured: true,
    },
    { org: vendor.id, title: 'Black Friday: 12% off all panels', summary: 'Tier-1 mono panels at 12% off until the end of the month', terms: { type: 'DISCOUNT', kind: 'PERCENT', value: 12, appliesTo: 'ALL_PRODUCTS' }, endsAt: ends },
    { org: vendor.id, title: 'Free delivery across the South-West', summary: 'Free delivery on orders above ₦1,000,000 to Lagos, Ogun, Oyo, Osun, Ondo and Ekiti', terms: { type: 'FREE_EXTRA', extra: 'DELIVERY', details: 'Free delivery on orders above ₦1,000,000 within the South-West', minOrder: 1_000_000 } },
    {
      org: vendor.id,
      title: 'Pay small-small: 1kVA starter system',
      summary: '₦25,000 deposit, then ₦4,500 a week — yours after a year',
      terms: { type: 'PAYG', cashPrice: 220_000, depositAmount: 25_000, period: 'WEEKLY', periodAmount: 4_500, termPeriods: 52, depositCoversPeriods: 1, minTopUpPeriods: 1, lockoutWhenUnpaid: true, systemDescription: '1kVA inverter, 1.2kWh lithium battery, 2 × 400W panels' },
      featured: true,
      licence: 'DEMO-LICENCE-PAYG',
    },
    {
      org: vendor.id,
      title: '3.5kVA system on 6-month instalments',
      summary: '30% deposit, then 6 monthly payments — installation included',
      terms: { type: 'INSTALLMENT', cashPrice: 2_400_000, depositAmount: 720_000, months: 6, monthlyAmount: 300_000, includesInstallation: true },
      licence: 'DEMO-LICENCE-INST',
    },
    { org: vendor.id, title: 'Trade in your old tubular batteries', summary: 'Get up to ₦40,000 per working 220Ah tubular battery towards lithium', terms: { type: 'TRADE_IN', accepts: ['TUBULAR_BATTERY', 'INVERTER'], creditDescription: 'Up to ₦40,000 per working 220Ah tubular battery, ₦60,000 per working inverter', maxCredit: 400_000, conditions: 'Batteries must hold charge; collection within Lagos' } },
    { org: vendor.id, title: 'Diaspora: power your family’s home', summary: 'Pay from the UK, US or Canada — we install for your family in Lagos and send photos', terms: { type: 'DIASPORA', details: 'Pay by international card. We call your family to schedule a survey, install, and send photos and a handover video.', statesCovered: ['Lagos', 'Ogun', 'Oyo'], installationIncluded: true } },
    {
      org: installer.id,
      title: 'Solar for businesses — no upfront cost',
      summary: 'We install and maintain a 20kW system; you pay ₦165 per kWh used',
      terms: { type: 'METERED', pricingModel: 'PER_KWH', tariffPerKwh: 165, minimumMonthlyCharge: 150_000, installationFee: 0, contractMonths: 60, systemSizeKw: 20, maintenanceIncluded: true, buyoutOption: 'Buy the system at depreciated value after 36 months' },
      licence: 'DEMO-LICENCE-METER',
      featured: true,
    },
    { org: installer.id, title: 'Gwarinpa estate group buy', summary: '15% off installations when 10 homes in Gwarinpa sign up', terms: { type: 'GROUP_BUY', minParticipants: 10, discountPercent: 15, area: 'Gwarinpa, Abuja' }, endsAt: ends },
    { org: installer.id, title: '2-year maintenance plan', summary: 'Quarterly servicing, battery health checks and priority call-outs', terms: { type: 'WARRANTY', coverage: 'Quarterly servicing, panel cleaning, battery health checks, firmware updates and priority call-outs', years: 2, price: 220_000, includedWithPurchase: false } },
  ];

  for (const d of deals) {
    const items = d.items ?? [];
    const h = highlights(d.terms as never, items);
    const regulated = ['INSTALLMENT', 'PAYG', 'METERED'].includes(d.terms.type);
    await prisma.deal.create({
      data: {
        organizationId: d.org,
        type: d.terms.type as never,
        status: 'ACTIVE',
        title: d.title,
        summary: d.summary,
        description: 'Demo deal for local testing. Terms and prices are illustrative.',
        terms: d.terms as object,
        highlights: h as object,
        headlinePrice: h.headlinePrice,
        endsAt: d.endsAt,
        isFeatured: Boolean(d.featured),
        ...(regulated ? { licenceRef: d.licence, licenceAttestedAt: new Date(), reviewedAt: new Date(), reviewNote: 'Demo data' } : {}),
        items: { create: items.map((i) => ({ ...i, snapshot: i.snapshot as object })) },
      },
    });
  }
  console.log(`✔ ${deals.length} demo deals`);

  console.log('✔ demo businesses created');
  console.log(`  Vendor login:    ${DEMO_EMAILS[0]} / ${PASSWORD}`);
  console.log(`  Installer login: ${DEMO_EMAILS[1]} / ${PASSWORD}`);
}

(process.argv.includes('--remove') ? remove() : seed())
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

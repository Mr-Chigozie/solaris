# SOLARIS architecture

## 1. Product model

SOLARIS is **the open marketplace and operating platform for the solar industry**. It is not a directory and not a calculator with a contact form. Customers, vendors and installers **transact and run their work inside the platform**.

| Capability | Customer | Vendor | Installer |
|---|---|---|---|
| Browse marketplace | ✓ | ✓ | ✓ |
| Publish products | – | ✓ | optional |
| Publish services | – | – | ✓ |
| In-app messaging | ✓ | ✓ | ✓ |
| Enquiries & quotations | request | respond | respond |
| Orders | track | manage | relevant jobs |
| Reviews | submit | receive | receive |
| Business dashboard | – | ✓ | ✓ |
| Projects | view own | related orders | manage |

**Open-marketplace principle.** SOLARIS is a participant, not the gatekeeper. SOLARIS's own trading entity is an `Organization` with `isPlatformOwned = true`. It runs a storefront and services under the same rules as every other business, and is labelled as official. Supply can then grow without SOLARIS owning inventory or employing installers.

### Three layers

| Layer | Purpose | Main models |
|---|---|---|
| **Commerce** | What is bought and sold | `Product`, `Service`, `Order`, `OrderItem`, `OrderEvent`, `Payment`, `Review` |
| **Operations** | How the work gets done | `Conversation`, `Message`, `Quotation`, `QuotationRevision`, `Project`, `ProjectMilestone`, `Installation`, `MaintenanceRecord` |
| **Intelligence** | Energy knowledge | `EnergyAudit`, `SolarDesign`, `EnergyReading`, and the `@solaris/solar-engine` package |

The connected flow, without leaving SOLARIS:

```
design → conversation with a business → quotation (immutable revisions) → accept
       → order (+ payment via provider) / project (+ milestones) → installation → readings & maintenance → review
```

## 2. Multi-tenant business accounts

- A **User** is a person. Everyone is a customer by default (`roles` includes `CONSUMER`).
- An **Organization** is a business tenant. `types` can be `VENDOR`, `INSTALLER` or both, since many Nigerian companies sell and install.
- **OrganizationMember** links people to businesses with a `role` (OWNER / ADMIN / MEMBER) and, for members, fine-grained `permissions` (`MANAGE_PRODUCTS`, `MANAGE_INVENTORY`, `MESSAGE_CUSTOMERS`, `MANAGE_QUOTATIONS`, `MANAGE_ORDERS`, `MANAGE_PROJECTS`, `VIEW_ANALYTICS`, `MANAGE_BILLING`, …).
- One person can buy from one business, work as staff at another and own a third. Registration as installer/vendor creates a business; an existing customer can open one later (`POST /organizations`).

Authorisation layers (API middleware):

| Check | Middleware | Example |
|---|---|---|
| Signed in | `requireAuth` | save a design |
| Platform role (re-read from DB) | `requireRole('ADMIN')` | verify a business |
| Member of *this* business | `requireOrgRole(getOrgId)` | open business workspace |
| Staff permission in *this* business | `requireOrgPermission(getOrgId, 'MANAGE_PRODUCTS')` | edit listings |
| Ownership of a personal record | query scoped by `userId` → 404 if not yours | view a design |

**Rules.** Every business-owned row carries `organizationId`. Never authorise on a role claim alone. Cross-tenant access returns 403 for workspaces and 404 for personal records, so the existence of other people's records is never revealed.

**Verification.** New businesses start `PENDING`. An admin moves them to `VERIFIED` / `REJECTED` / `SUSPENDED`, and every change is written to `AuditLog` with a note. The "verified" badge means SOLARIS reviewed business registration, credentials and evidence of past work. It does **not** mean SOLARIS certified technical competence.

## 3. System architecture

```
Next.js web (public site · customer · business workspace · admin)
        │  HTTPS / JSON  (access token in memory, rotating refresh token in httpOnly cookie)
Express API: modular monolith
  auth · catalog · calculator · designs · organizations · admin   (built)
  products · services · messaging · quotations · orders · payments · projects · reviews   (Release 2)
        │
PostgreSQL (Prisma 7, driver adapter) · object storage (images, documents) · Redis (later)
        │
Integrations: Paystack/Flutterwave · email/SMS · maps · inverter APIs / MQTT (Release 3)
```

**Why a modular monolith.** It is one deployable with clear module boundaries. Modules talk through service functions, not across each other's tables. The solar engine is a separate package so it can later ship as a paid API without change.

## 4. Commerce design decisions

- **One order = one customer × one business.** A cart that spans several sellers is split into one order per seller, so each business only ever sees its own orders.
- **Snapshots, not live links.** `QuotationRevision.lineItems`, `OrderItem.snapshot` and `DesignComponent.snapshot` freeze price and specs at the time they are created. A vendor changing a price never silently changes a sent quote.
- **Commission captured on the order** (`commissionRate`, `commissionAmount`) so plan-specific rates are auditable.
- **Payments.** SOLARIS never holds card data or customer funds. Payment status changes only through verified provider webhooks (idempotent on `providerRef`). Split payouts / escrow will use the provider's subaccount features, subject to merchant onboarding and compliance.
- **Reviews require a completed order or project** (`orderId` / `projectId` unique), so only real customers can rate a business.
- **Promoted listings** use `promotedUntil` on `Product` / `Service`. They must always be visibly labelled as promoted.

## 5. Revenue model (built into the data model)

| Stream | Where it lives |
|---|---|
| Marketplace commission | `Order.commissionRate/commissionAmount` |
| Vendor / installer subscriptions | `Subscription.plan` per organisation (FREE by default; no fee to join) |
| Promoted listings | `Product.promotedUntil`, `Service.promotedUntil` |
| Premium intelligence | design/report features gated by plan |
| Engine API | `@solaris/solar-engine` behind API keys (later) |

**Liquidity first.** Joining and listing are free at launch. Charge for tools (CRM, quotations, analytics, inventory) and for visibility, not for access.

## 6. Roadmap

| Release | Scope |
|---|---|
| **Foundation v1** ✅ | Monorepo, solar engine, open calculator, auth (Argon2id, rotating refresh tokens, reuse detection), multi-tenant businesses + staff permissions, verification workflow, saved designs, admin, full commerce/operations schema |
| **R2 Commerce** | ✅ Storefronts, listings with photos and stock, marketplace search, installer directory, messaging (incl. sharing a design), quotations with immutable revisions and VAT, orders from accepted quotes, Paystack split payments with seller payouts, fulfilment tracking. ⏳ Reviews, business staff invitations, refunds/disputes tooling |
| **R2.5 Deals & financing** | ✅ All deal types, admin review of regulated offers, PAYG / instalment / metered plans with SOLARIS-collected recurring payments, reminders, auto-charge, defaults |
| **R3 Operations & Intelligence** | Projects & milestones, installation registry (serials, warranties), manual + device energy readings, maintenance schedules, alerts, first inverter integrations |
| **R4 Expansion** | Mobile apps, financing / PAYG partners, public engine API, AI recommendations, other African markets |

## 7. Marketplace & messaging rules

- **Visibility:** a listing is public only if it is `PUBLISHED`, not hidden by an admin, and its business is `VERIFIED` and not hidden. Unverified businesses can build their storefront in advance and go live the moment they are verified.
- **Storefront URL:** `/store/:slug`. Product URL: `/marketplace/:orgSlug/:productSlug`. Both are server-rendered for search engines.
- **Uploads:** JPEG/PNG/WebP up to 5 MB. The type is checked from the file's actual bytes, files get random names, and they are served with `nosniff` and a no-script CSP. Storage sits behind a `StorageDriver` interface: local disk in development, swap to S3-compatible storage for production.
- **Messaging:** one thread per customer × business × context (product, service, saved design or general). Any staff member with `MESSAGE_CUSTOMERS` can reply. Customers see the business name, not which staff member replied. Businesses see the customer's name, not their email or phone. Non-participants get 404. Updates are polled every 6 s; real-time push (Socket.IO) and email/SMS notifications come later.
- **Rate limits:** login counts failed attempts only (10 per 15 min). Registration is limited to 20 per 15 min, session refresh to 300 per 15 min, and messages to 30 per minute.

## 8. Quotations, orders & payments

- **Flow:** conversation → quotation (built by the business, sent as a card in the chat) → customer accepts the *current* revision with a delivery address → order `PENDING_PAYMENT` → Paystack checkout → `PAID` → seller moves it through PROCESSING / READY / SHIPPED / DELIVERED → customer confirms → `COMPLETED`.
- **Money is computed in integer kobo** on the server. Client totals are never trusted. VAT (default 7.5%, admin-configurable) applies only when a VAT-registered seller ticks it. Commission is charged on the pre-VAT value.
- **Immutability:** each revision snapshots its line items, including catalogue product details at that moment. Orders copy the accepted revision. Later price changes never alter a sent quote or an order.
- **SOLARIS never holds funds.** A seller connects a bank account, which creates a Paystack **subaccount**. Each charge is initialised with `subaccount` + a flat `transaction_charge` (the commission), and `bearer: subaccount`. Paystack settles the seller's share directly to them.
- **Payment confirmation is idempotent.** The webhook (HMAC-SHA512 verified, then re-verified via the Paystack API) and the browser's verify call can race safely. The first applies the payment, decrements stock (never below zero) and posts an order card in the chat; the rest are no-ops. Amount or currency mismatches mark the order `DISPUTED`. A payment arriving after cancellation is flagged for refund.
- **Unpaid orders** lapse after a configurable window (default 72 h). Stock is not reserved before payment.
- **Local development** uses a mock provider (`PAYMENTS_PROVIDER=mock`) with a simulated checkout page. The API refuses the mock in production. To use Paystack, set `PAYMENTS_PROVIDER=paystack` and `PAYSTACK_SECRET_KEY=sk_test_…`, and point Paystack's webhook at `<API origin>/api/v1/payments/paystack/webhook`.

## 9. Deals, offers & payment plans

**Deal types:** discount, bundle / complete kit, free extra, instalments, pay-as-you-go (PAYG), metered / energy-as-a-service, trade-in, group buy, warranty / service plan, and diaspora offer. Each type has its own validated `terms` schema (`@solaris/validation/deals`). Headline figures are precomputed when a deal is saved.

**Simple deals** (discount, bundle, free extra, trade-in, warranty, diaspora) go live as soon as they're published by a verified business. The customer messages the seller from the deal, and the purchase runs through the normal quote → order → Paystack flow. A bundle conversation pre-fills the quote: items at list price, plus a discount or a "package services" line so the quote totals the advertised package price.

**Regulated deals** (instalments, PAYG, metered) need a licence reference, a signed attestation and a connected payout account. They then wait for admin review (`PENDING_REVIEW` → approved by a marketplace curator). Editing their terms sends them back for review. The `financing` feature toggle hides all of them platform-wide.

**Consumer protection:** every financing deal and plan shows the total payable against the cash price, the cost of financing and the markup percentage. These are computed by one shared function on the server and in the browser. PAYG deals must state whether the system can be locked remotely.

**Plan lifecycle:**
1. The customer applies for a deal.
2. The vendor approves, which creates a `PaymentPlan` in `OFFERED` status with a terms snapshot and a canonical hash of those terms.
3. The customer accepts, explicitly acknowledging the terms and optionally consenting to card-on-file. The plan moves to `AWAITING_DEPOSIT`.
4. The deposit (or setup fee) is paid and the plan becomes `ACTIVE`, with its schedule built.
5. The plan ends as `COMPLETED`, or `DEFAULTED` (more than 30 days overdue, reversed when paid), or `CANCELLED`.

**How each plan type bills:**
- **Instalments:** N monthly charges.
- **PAYG:** customer-driven top-ups of whole periods. Each top-up extends `paidThrough`, and the customer owns the system once `periodsPaid` reaches `termPeriods`. Vendors read `/organizations/:orgId/plans/:id/status` (credit active, owned) to lock or unlock devices.
- **Metered:** per-kWh plans bill from meter readings submitted by the vendor. The first reading is the baseline, and each bill is `max(minimum, kWh × tariff) + service fee`. Fixed-monthly plans schedule monthly subscription charges.

**Collection:** every plan charge goes through Paystack, split to the vendor's subaccount with the commission rate frozen in the plan terms. Customers can pay any due charge through checkout (any payment channel). With consent, the card from the deposit payment is stored as an **AES-256-GCM-encrypted** Paystack authorization. It's never returned by the API, and turning auto-pay off deletes it.

**Billing cycle:** `runBillingCycle` runs every 15 minutes inside the API, or in a separate worker with `BILLING_SCHEDULER=off`. A Postgres advisory lock makes it safe across instances. Each cycle:
- posts reminders in the chat 3 days before a charge is due
- auto-charges due instalment, subscription and meter bills on consenting plans, at most 3 attempts and at most daily
- flags plans with a charge more than 30 days overdue

Settlement is idempotent and shared with orders (`payments/settlement.ts`).

## 10. Admin control panel

Admin users (`roles` includes `ADMIN`) get scoped **admin roles**. `SUPER_ADMIN` implies every other role.

| Area (`/admin/...`) | What it controls | Role |
|---|---|---|
| Site content | Homepage copy, footer, announcement banner | CONTENT_EDITOR |
| Branding & SEO | Name, logo, colours, font, corner style; search & social metadata | CONTENT_EDITOR |
| Features | Calculator, marketplace, directory, each sign-up type, demo monitoring, maintenance mode | SUPER_ADMIN |
| Marketplace | Feature/hide businesses (and products/services via API), appliance catalogue, reference prices | MARKETPLACE_CURATOR |
| Verification | Verify / reject / suspend businesses | OPERATIONS |
| Admin team | Grant, change, revoke admin roles (the last super admin can't be removed) | SUPER_ADMIN |
| Audit log | Browse every audited action | OPERATIONS |

**How it works**
- Settings are rows in `site_settings`, one per key. Each key has a Zod schema in `@solaris/validation` (`SITE_SETTING_SCHEMAS`) with built-in defaults. The API validates on save and re-validates on read.
- Every save appends an immutable `site_setting_revisions` row and an audit entry. Restoring an old version publishes it as a *new* version, so history is never rewritten.
- The web app reads `GET /site/config` on the server (revalidated every ~5 s). Admin changes go live without a redeploy. If the API is down, the site renders with defaults.
- Branding becomes CSS variables (`--brand-primary`, `--brand-secondary`, `--brand-bg`, `--brand-font`, `--brand-radius`…). Tailwind colour scales are derived from them with `color-mix`, so two colours re-theme the whole UI.
- Feature toggles are **enforced by the API** (registration returns 403 `REGISTRATION_CLOSED`, a disabled calculator returns 503 `FEATURE_DISABLED`, maintenance returns 503 `MAINTENANCE` for everyone except admins), as well as hidden in the UI.
- Reference prices are a server-side baseline for the engine (`referencePrices`), separate from user overrides. They are never exposed publicly.
- Page layout and icons are fixed in code, and editors change wording only. That keeps the premium design consistent no matter who edits content.

## 11. Security baseline

Argon2id (OWASP params) · short-lived JWT + rotating refresh tokens with theft detection and a 10 s multi-tab grace window · roles re-read from the DB for privileged routes · Zod validation on every input · rate limits (global, auth, calculator) · 100 kB body limit · Helmet headers · CORS allow-list · audit log for security, admin and financial actions · Nigeria Data Protection Act 2023 consent captured at registration.

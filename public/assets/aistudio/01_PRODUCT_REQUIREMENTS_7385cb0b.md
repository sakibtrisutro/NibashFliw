# 01 --- Product Requirements Document (PRD)

## নিবাস ফ্লো (NibashFlow) --- V1.0

## 1. Product summary

NibashFlow is a Bengali-first, offline-first Android application for
individual landlords in Bangladesh. It replaces paper notebooks and
scattered records with one private digital place to manage multiple
properties, rental units, tenants, rent, utility charges, staff,
payroll, property expenses, personal finances, maintenance and shareable
statements.

The primary user may be an older or non-technical property owner. The
product must prioritize clarity, safe data entry and reliable
calculations over feature density.

## 2. Goals

-   Manage more than one property from one app.
-   Track flats/shops, occupancy, tenants and lease history.
-   Know what rent and utility amounts are due, paid, partially paid and
    overdue.
-   Track advances, security deposits and adjustments separately.
-   Manage guards, caretakers, cleaners and other staff, including
    salary history.
-   Separate property finances from personal finances.
-   Record maintenance and recurring expenses.
-   Produce clear statements that can be shared as images or PDFs
    without sharing app access.
-   Protect private documents in app-controlled encrypted storage.
-   Work without internet and provide encrypted backup/restore.

## 3. Non-goals for V1

-   Tenant-facing app or tenant login.
-   Cloud account, cloud database or automatic cloud sync.
-   Online collection/payment gateway.
-   Direct bKash/Nagad/Rocket/bank account integration.
-   Multi-user collaboration or staff login.
-   AI chatbot or automated financial advice.
-   Tax filing or legal compliance automation.
-   Property marketplace, listing or rent discovery.
-   Ads or paid subscription.

Payment methods such as Cash, bKash, Nagad, Rocket and Bank Transfer are
labels entered manually; the app does not verify transactions with those
providers.

## 4. Users and usage context

**Primary persona:** A landlord who manages one or more
residential/commercial properties, often with help from family or a
caretaker, and wants a simple monthly হিসাব.

**Typical tasks:** - Add a building and its flats. - Add a tenant and
lease terms. - Record rent received, including partial payments. - See
outstanding amounts by tenant and month. - Record electricity/water/gas
bills. - Pay a caretaker or guard and retain salary history. - Record
repairs and household/personal expenses. - Send a tenant a statement
image/PDF. - Back up the records before changing phones.

## 5. Functional requirements

### 5.1 First-run setup and owner workspace

-   Create a local owner profile without registration.
-   Allow app language Bengali or English; Bengali is default.
-   Set currency to BDT by default.
-   Set default rent due day and optional reminder preferences.
-   Offer a short privacy and backup explanation.
-   No internet permission unless a future approved feature requires it.

### 5.2 Dashboard

-   Show portfolio totals and a property filter.
-   Show expected rent, collected rent, overdue balance and expenses for
    a selected period.
-   Show vacant/occupied unit counts.
-   Show upcoming rent, utility and payroll reminders.
-   Show recent activity.
-   Clearly distinguish cash collected from amounts merely charged.
-   Every total must be drillable to its underlying records.

### 5.3 Property and unit management

-   Create, edit, archive properties.
-   Store name, address, type, notes and optional photo.
-   Add floors and units (flat, shop, parking or other rentable unit).
-   Store unit identifier, floor, type, optional size and occupancy
    state.
-   Support multiple properties and multiple units per property.
-   Prevent accidental deletion where historical transactions exist;
    archive instead.
-   Allow property-specific reports.

### 5.4 Tenant management

-   Store tenant name, phone, correspondence address, optional
    occupation, emergency contact, notes and optional profile image.
-   Store only necessary identity data. NID number and NID image are
    sensitive; encrypt at rest and mask by default.
-   Link a tenant to one or more lease periods, not directly as the only
    permanent unit occupant field.
-   Preserve history after move-out.
-   Support active, former and prospective tenant statuses.

### 5.5 Lease management

-   Store unit, tenant, start/end dates, rent amount, due day, deposit,
    advance rent, notice period and notes.
-   Attach agreement documents.
-   Support renewals, termination and rent revisions with effective
    dates.
-   Preserve historical lease terms.
-   Warn about overlapping active leases for the same unit.
-   Do not assume a deposit is rent income.

### 5.6 Rent and charge management

-   Generate monthly rent charges from active leases.
-   Make generation idempotent: running it twice must not create
    duplicate charges.
-   Support full and partial payment.
-   Track due date, charge period, original amount, adjustments, paid
    amount and balance.
-   Support opening balances for a landlord moving from notebooks.
-   Support advance rent as a liability/credit balance, with explicit
    allocation to future charges.
-   Keep security deposits separate from advance rent.
-   Allow manual charge adjustments with reason and audit entry.

### 5.7 Payment management

-   Record amount, date/time, method, reference (optional), payer,
    receiver/notes and allocations.
-   Payment method options: cash, bKash, Nagad, Rocket, bank transfer,
    cheque, other.
-   Methods are manually recorded; no provider verification.
-   One payment may be split across multiple charges; one charge may
    receive multiple payments.
-   Support unallocated credit where the user explicitly chooses.
-   Prevent duplicate save on repeated taps.
-   Correct posted payments using reversal/refund/adjustment records,
    not destructive edits.
-   Generate a receipt preview and shareable copy.

### 5.8 Utility bills

-   Categories: electricity, gas, water, internet, service charge and
    custom.
-   Support individual meter readings, fixed bills, equal split, fixed
    per-unit amount, manual allocation and included-in-rent
    configuration.
-   Store billing period, previous/current reading, consumption, rate,
    fixed charge, total, due date and allocations.
-   Avoid double-counting utility collections as rent income.
-   Allow tenant-paid and landlord-paid status to be recorded
    distinctly.
-   Do not calculate a provider's official tariff unless the user
    configures the rate.

### 5.9 Staff and payroll

-   Employee types: guard, caretaker, cleaner, manager, gardener,
    maintenance worker and custom.
-   Store name, phone, address, job, start/end dates, emergency contact,
    notes and optional photograph.
-   NID number/document are sensitive and must be protected.
-   Assign a staff member to one or more properties and define
    allocation percentage/amount when cost is shared.
-   Support monthly fixed salary and configurable daily/other
    arrangements.
-   Record salary period, gross salary, advance, deduction, bonus,
    overtime, amount paid, payment date and remaining due.
-   Preserve employment and payroll history after termination.
-   Do not treat salary advance as a second salary expense when later
    adjusted.

### 5.10 Property income and expenses

-   Income categories: rent, parking, service recovery and other.
-   Expense categories: payroll, repair, maintenance, cleaning,
    security, tax, utility paid by owner and other.
-   Support recurring and one-time expenses.
-   Link each property expense to a property where applicable.
-   Record vendor/payee, date, amount, payment method, notes and
    attachment.
-   Show gross income, expenses and net operating result for selected
    period.
-   Clearly label cash movement versus income/expense recognition.

### 5.11 Personal finance

-   Keep personal accounts separate from property accounts.
-   Track personal income, expenses, loans given/received, savings and
    account balances.
-   Allow explicit transfer between personal and property accounts with
    paired entries.
-   Prevent transfer entries from being counted as income or expense on
    both sides.
-   Categories must be editable.

### 5.12 Maintenance

-   Record property/unit, issue, report date, priority, assigned
    worker/vendor, status, cost, completion date and attachments.
-   Statuses: reported, planned, in progress, completed, cancelled.
-   Maintain maintenance history.

### 5.13 Reports and sharing

-   Tenant statement: charges, payments, utility items if selected,
    adjustments, advance allocation and outstanding balance.
-   Staff salary statement: salary, advances, deductions, bonuses, paid
    and due.
-   Property report: income, expenses, payroll, maintenance and net
    result.
-   Personal finance report: income, expenses and balances.
-   Filters: property, tenant/staff, category and date range.
-   Export PNG and PDF for sharing; CSV for data analysis.
-   Preview before sharing.
-   Hide NID and other sensitive identifiers by default.
-   Reports must show generated date, period, currency and whether
    figures are paid/charged/outstanding.
-   Share a report file through Android Sharesheet; do not share app
    database or access.

### 5.14 Reminders

-   Local notifications for rent, bills, payroll, lease expiry, rent
    revision, maintenance and backup.
-   User can enable/disable categories and set quiet hours.
-   Notification content must not expose NID or sensitive financial
    details on lock screen.
-   WorkManager scheduling must tolerate device restart and Android
    background limits.

### 5.15 Documents

-   Import through Android Photo Picker/Storage Access Framework.
-   Copy into app-private internal storage, encrypt and verify before
    reporting import success.
-   Deleting the gallery original must not remove the app's copy.
-   Preview inside app after controlled decryption to temporary
    storage/memory.
-   Delete from app only, with confirmation and recovery/trash policy.
-   Document metadata includes owner entity, category, original filename
    (sanitized), MIME type, size, hash, encrypted path and timestamps.
-   Do not store sensitive plaintext thumbnails or cache files.

### 5.16 Backup and restore

-   User-initiated encrypted full backup.
-   Include database, encrypted documents, metadata and format/schema
    version.
-   Portable recovery must not rely solely on the original device's
    Keystore.
-   Use password-based key derivation with a reviewed, supported KDF and
    documented parameters.
-   Verify archive integrity before restore.
-   Preview backup contents and destination impact.
-   Never silently overwrite current data.
-   Remind users that app-private data can be lost on uninstall,
    clear-data, device loss or failure.

## 6. Non-functional requirements

-   Core functions work offline.
-   Local database operations are transactional.
-   Financial values use integer minor units (poisha).
-   Dates are stored consistently and displayed in Asia/Dhaka local
    time.
-   Support Bengali Unicode and localized number/date display.
-   UI remains usable on common low/mid-range Android devices.
-   Handle low storage and interrupted operations safely.
-   Maintain schema migrations and backup format versioning.
-   No sensitive values in logs, crash messages or exported debug
    reports.
-   Avoid unnecessary permissions.

## 7. V1 acceptance criteria

V1 is acceptable only when: - A user can create multiple properties and
units. - Tenants and lease histories can be managed. - Monthly rent
charges are generated without duplicates. - Partial payments and advance
allocation reconcile correctly. - Utility bills support the configured
allocation methods. - Staff payroll and salary advances reconcile
correctly. - Property and personal finances remain separate. - Reports
can be previewed and shared. - Imported documents survive deletion of
their gallery originals. - Database and files are encrypted and
tested. - A backup can be restored on a different device. - Core
workflows work in airplane mode. - Critical unit, integration, migration
and restore tests pass.

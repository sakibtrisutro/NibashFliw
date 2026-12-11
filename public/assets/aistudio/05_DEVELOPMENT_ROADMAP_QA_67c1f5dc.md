# 05 --- Development Roadmap & QA

## নিবাস ফ্লো (NibashFlow) --- V1.0

## 1. Delivery strategy

Build in vertical, testable phases. Do not create all screens first with
fake data. Each phase must include working persistence, business logic,
validation and tests.

## Phase 0 --- Repository and project foundation

-   Confirm application ID/package name.
-   Create native Android Kotlin project.
-   Configure Gradle/version catalog.
-   Configure Compose and navigation.
-   Establish package structure and coding conventions.
-   Configure lint, unit tests and CI/build checks where available.
-   Add brand placeholders and localization resources. **Exit gate:**
    clean debug build; navigation shell works; no architecture
    shortcuts.

## Phase 1 --- Local data and security foundation

-   Room schema and schema export.
-   SQLCipher integration proof-of-concept with Room.
-   Key generation and Keystore wrapping.
-   Encrypted document import/preview/delete.
-   File integrity checks and orphan cleanup.
-   DataStore preferences.
-   Backup archive format design and proof-of-concept. **Exit gate:**
    wrong-key database open fails; imported file survives gallery
    deletion; app-private file is encrypted; backup/restore proof works
    across a second test installation/device.

## Phase 2 --- Property, unit, tenant and lease

-   Owner setup.
-   Property CRUD/archive.
-   Unit management.
-   Tenant profiles.
-   Sensitive identity fields.
-   Lease creation, renewal, termination.
-   Rent revision history. **Exit gate:** relational integrity and
    migration tests pass; overlapping leases are handled.

## Phase 3 --- Accounting engine

-   Charge ledger.
-   Rent generation.
-   Payment records and allocations.
-   Partial payment.
-   Advance rent and security deposit.
-   Opening balances.
-   Reversal and adjustments.
-   Reconciliation and duplicate prevention. **Exit gate:**
    deterministic accounting test suite passes; every balance
    reconciles.

## Phase 4 --- Utilities and staff

-   Meter and utility bill entry.
-   Allocation methods and rounding.
-   Staff profiles and assignments.
-   Payroll periods.
-   Advances, deductions, bonus, overtime and salary payments. **Exit
    gate:** utility allocations reconcile; payroll totals and advances
    reconcile.

## Phase 5 --- Expenses, personal finance and maintenance

-   Property income/expenses.
-   Recurring expense handling.
-   Personal accounts and transactions.
-   Paired transfers.
-   Maintenance tasks and cost linkage. **Exit gate:** no
    double-counting between transfers, utility collections and expenses.

## Phase 6 --- Dashboard, reports and reminders

-   Dashboard totals and drill-down.
-   Tenant statements.
-   Salary statements.
-   Property and personal reports.
-   PNG/PDF/CSV export.
-   Sharesheet integration.
-   WorkManager reminders. **Exit gate:** exported report matches
    underlying records; notifications work under Android restrictions.

## Phase 7 --- Hardening and release

-   Security review.
-   Backup/restore across devices.
-   Low-storage and interruption tests.
-   Large data/performance tests.
-   Bengali UI review with target user.
-   Accessibility and font checks.
-   Release build and signing.
-   Privacy and backup help text. **Exit gate:** all release-blocking
    defects closed; owner acceptance test passed.

## 2. Mandatory test matrix

### Financial

-   Rent generation twice does not duplicate charges.
-   Full, partial and multiple payments.
-   Payment allocated to multiple charges.
-   Advance received and applied later.
-   Deposit received/refunded/deducted.
-   Rent revision effective mid-history.
-   Opening balance.
-   Payment reversal and charge adjustment.
-   Shared utility allocation rounding.
-   Payroll advance and monthly settlement.
-   Personal/property transfer does not inflate income.
-   Large amounts and poisha precision.

### Storage/security

-   Import image/PDF from Photo Picker.
-   Delete gallery original; app copy still opens.
-   Encrypted file cannot be read as plaintext.
-   Wrong key/password fails safely.
-   Tampered file fails authentication.
-   App process killed during import.
-   Low storage during import.
-   Trash restore and expiry.
-   No NID or secrets in logs/exports.
-   App lock and biometric fallback.

### Backup/restore

-   Empty and large database backup.
-   Many encrypted documents.
-   Incorrect password.
-   Corrupted/truncated archive.
-   Restore to another device.
-   Restore over existing data with confirmation.
-   Interrupted restore rollback.
-   Schema-version compatibility.
-   Missing document reference detection.

### UX

-   Bengali and English.
-   Long names and addresses.
-   Small screens.
-   Large font/accessibility.
-   Offline airplane mode.
-   Notification permission denied.
-   Empty states and validation.
-   Share PDF/PNG with another app.

## 3. Definition of Done for every task

A task is complete only when: - Requirements are understood. -
Implementation is real, not placeholder/mock behavior. - Validation and
error states exist. - Relevant tests are added. - Build succeeds. - No
regression in previous phases. - Documentation is updated. - Agent
reports files changed, tests run and known limitations.

## 4. Release gates

Do not release if: - Financial totals do not reconcile. - Encryption is
unverified. - Backup cannot be restored to another device. - Sensitive
documents leak to public storage or logs. - Critical crash or data-loss
bugs remain. - Bengali UI is unreadable on the target device. - App
claims a backup exists when it is incomplete.

## 5. Device testing

Use at least: - One lower/mid-range Android device. - One newer Android
device or emulator. - Real-device tests for Photo Picker, Keystore,
biometric, notifications, storage pressure and restore.

## 6. Project tracking

Maintain: - `README.md` - `PRD.md` - `TECHNICAL_ARCHITECTURE.md` -
`DATABASE_SCHEMA.md` - `UI_UX_SPECIFICATION.md` -
`DEVELOPMENT_ROADMAP.md` - `IMPLEMENTATION_STATUS.md` - `CHANGELOG.md` -
`SECURITY_NOTES.md`

Update implementation status after each phase. Do not mark a feature
complete until verified.

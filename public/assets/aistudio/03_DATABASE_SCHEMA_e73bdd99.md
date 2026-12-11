# 03 --- Database Schema & Accounting Model

## নিবাস ফ্লো (NibashFlow) --- V1.0

This is the logical schema baseline. The coding agent must convert it
into Room entities, DAO queries, indexes, constraints and migrations,
then validate it with tests. Names may be adapted to Kotlin conventions
without changing semantics.

## 1. Global conventions

-   Primary keys: UUID strings or 16-byte UUID representation.
-   Every owner-scoped table includes `owner_id` (local workspace ID)
    even though V1 has one local owner.
-   Use `created_at`, `updated_at`, and where relevant `archived_at`.
-   Use integer poisha for all BDT amounts.
-   Use ISO currency code `BDT`.
-   Use explicit status enums stored safely as strings or stable
    integers.
-   Foreign keys should use restrictive deletion for historical
    financial data.
-   Prefer archive/status changes over destructive deletion.
-   Add indexes for foreign keys, dates, status and common filters.
-   Use unique constraints for period-based generated charges.

## 2. Core entities

### OwnerProfile

-   `id`
-   `display_name`
-   `phone` (optional)
-   `preferred_language`
-   `currency_code` (default BDT)
-   `timezone` (default Asia/Dhaka)
-   `created_at`

### Property

-   `id`, `owner_id`
-   `name`
-   `property_type`
-   `address_line`, `area`, `city`, `district`
-   `notes`
-   `photo_document_id` (optional)
-   `status` (active/archived)
-   timestamps

### Unit

-   `id`, `property_id`
-   `unit_code`
-   `floor_label`
-   `unit_type` (flat/shop/parking/other)
-   `size_value`, `size_unit` (optional)
-   `bedroom_count` (optional)
-   `status` (vacant/occupied/reserved/maintenance)
-   notes
-   timestamps
-   Unique: `(property_id, unit_code)`.

### Tenant

-   `id`, `owner_id`
-   `full_name`
-   `phone`
-   `address`
-   `occupation` (optional)
-   `nid_encrypted` (optional)
-   `emergency_contact_name`, `emergency_contact_phone`
-   `profile_document_id` (optional)
-   notes
-   status (prospective/active/former)
-   timestamps

### Lease

-   `id`, `unit_id`, `tenant_id`
-   `start_date`, `end_date` (nullable)
-   `monthly_rent_paisa`
-   `rent_due_day`
-   `security_deposit_paisa`
-   `advance_rent_paisa`
-   `notice_period_days`
-   `status` (draft/active/ended/terminated)
-   `agreement_document_id`
-   terms/notes
-   timestamps
-   Validate no overlapping active lease for a unit unless explicitly
    supported.

### RentRevision

-   `id`, `lease_id`
-   `effective_date`
-   `old_rent_paisa`, `new_rent_paisa`
-   reason
-   created_at

## 3. Charges, payments and balances

### Charge

A general amount owed, allowing rent, utilities, service charges and
other tenant charges to use one collection engine.

-   `id`, `owner_id`, `property_id`, `unit_id`, `tenant_id`
-   `lease_id` (nullable)
-   `charge_type` (rent/utility/service/other)
-   `period_start`, `period_end` (nullable)
-   `issue_date`, `due_date`
-   `amount_paisa`
-   `status` (open/partially_paid/paid/void)
-   `source_id` (optional link to utility bill or source record)
-   `created_at`
-   Unique generation key,
    e.g. `(lease_id, charge_type, period_start, period_end)` for
    recurring rent; utility uniqueness must include bill source.

### Payment

-   `id`, `owner_id`
-   `payment_direction` (inflow/outflow)
-   `payment_date`
-   `amount_paisa`
-   `method` (cash/bKash/Nagad/Rocket/bank/cheque/other)
-   `reference` (optional)
-   `counterparty_name` (optional)
-   `notes`
-   `status` (posted/reversed)
-   `idempotency_key`
-   timestamps

### PaymentAllocation

-   `id`, `payment_id`, `charge_id`
-   `allocated_amount_paisa`
-   created_at
-   Sum of allocations must not exceed payment amount or charge balance,
    except an explicitly modelled credit/advance workflow.

### AccountBalance / AdvanceCredit

Use a ledger or account-entry model for advance rent and credits rather
than one mutable number. - `id`, `owner_id`, `tenant_id`, `lease_id` -
`entry_type` (advance_received/advance_applied/refund/adjustment) -
`amount_paisa` - `effective_date` - `source_payment_id` (optional) -
`related_charge_id` (optional) - notes - reversal linkage

### SecurityDepositEntry

-   `id`, `lease_id`, `tenant_id`
-   `entry_type` (received/refund/deduction/adjustment)
-   `amount_paisa`
-   date
-   notes
-   payment linkage Security deposits must not automatically count as
    rental income.

### FinancialAdjustment

-   `id`, `owner_id`
-   `target_type`, `target_id`
-   `amount_paisa` (signed convention documented)
-   reason
-   date
-   created_by/local owner
-   reversal linkage
-   created_at

## 4. Utilities

### UtilityMeter

-   `id`, `property_id`, `unit_id` (nullable for shared meter)
-   `utility_type`
-   `meter_identifier`
-   `unit_of_measure`
-   `allocation_method`
-   `rate_paisa_per_unit` or configured tariff structure
-   active flag

### UtilityBill

-   `id`, `property_id`, `unit_id` (nullable)
-   `meter_id` (nullable)
-   `utility_type`
-   `period_start`, `period_end`
-   `previous_reading`, `current_reading`, `consumption` (decimal
    quantity allowed; money remains integer)
-   `rate_config_snapshot`
-   `fixed_charge_paisa`
-   `total_amount_paisa`
-   `due_date`
-   `paid_by_owner` boolean/status
-   `source_document_id`
-   timestamps

### UtilityAllocation

-   `id`, `utility_bill_id`, `tenant_id`, `unit_id`
-   `allocated_amount_paisa`
-   `charge_id`
-   rounding adjustment metadata The sum of allocations must reconcile
    to the source bill total, with any remainder explicitly assigned.

## 5. Staff and payroll

### Staff

-   `id`, `owner_id`
-   `full_name`
-   `phone`
-   `address`
-   `nid_encrypted`
-   `job_title`
-   `salary_type` (monthly/daily/other)
-   `base_salary_paisa`
-   `joining_date`, `leaving_date`
-   `emergency_contact`
-   `status`
-   `notes`
-   timestamps

### StaffPropertyAssignment

-   `id`, `staff_id`, `property_id`
-   `allocation_type` (percentage/fixed)
-   `allocation_value`
-   `start_date`, `end_date`

### PayrollRecord

-   `id`, `staff_id`, `property_id` (nullable when shared)
-   `period_start`, `period_end`
-   `base_amount_paisa`
-   `overtime_paisa`
-   `bonus_paisa`
-   `deduction_paisa`
-   `advance_applied_paisa`
-   `net_due_paisa`
-   `paid_amount_paisa`
-   `status`
-   created_at
-   Unique: `(staff_id, period_start, period_end, property_id)` where
    applicable.

### PayrollPayment

-   `id`, `payroll_record_id`, `payment_id`
-   `allocated_amount_paisa`

## 6. Property expenses and personal finance

### Expense

-   `id`, `owner_id`, `property_id` (nullable)
-   `category_id`
-   `payee`
-   `expense_date`
-   `amount_paisa`
-   `payment_id` (optional)
-   `recurrence_rule` (optional)
-   `notes`
-   `document_id`
-   status Property expenses and personal expenses must remain
    distinguishable.

### PersonalAccount

-   `id`, `owner_id`
-   `name`
-   `account_type` (cash/bank/mobile_wallet/savings/other)
-   opening_balance_paisa
-   active

### PersonalTransaction

-   `id`, `owner_id`, `account_id`
-   `transaction_type`
    (income/expense/transfer/loan_given/loan_received/repayment)
-   `category_id`
-   `amount_paisa`
-   date
-   notes
-   paired_transfer_id (nullable)
-   linked_property_id (nullable, informational only)
-   status

Transfers must create paired entries and must not count as income or
expense.

## 7. Maintenance

### MaintenanceTask

-   `id`, `property_id`, `unit_id` (nullable)
-   title, description
-   priority
-   status
-   reported_date, due_date, completed_date
-   assigned_staff_id (nullable)
-   vendor_name (optional)
-   cost_paisa
-   expense_id (optional)
-   timestamps

## 8. Documents and audit

### Document

-   `id`, `owner_id`
-   `entity_type`, `entity_id`
-   `category`
-   `display_name`
-   `mime_type`
-   `file_size_bytes`
-   `encrypted_relative_path`
-   `encryption_version`
-   `nonce`
-   `content_hash`
-   `created_at`
-   `deleted_at` (nullable)
-   `purge_after` (nullable) Never store plaintext file bytes in the
    database.

### AuditLog

-   `id`, `owner_id`
-   `entity_type`, `entity_id`
-   `action` (created/updated/archived/reversed/deleted/restored)
-   `timestamp`
-   `summary` (sanitized; no NID or secret values)
-   `before_hash`, `after_hash` (optional) Audit log should be
    append-only through application logic; do not store unnecessary
    sensitive snapshots.

### Reminder

-   `id`, `owner_id`
-   `entity_type`, `entity_id`
-   `reminder_type`
-   `scheduled_at`
-   `repeat_rule`
-   `enabled`
-   `status`

## 9. Relationship summary

-   OwnerProfile 1---many Property.
-   Property 1---many Unit.
-   Unit 1---many Lease over time.
-   Tenant 1---many Lease over time.
-   Lease 1---many RentRevision and rent Charges.
-   Tenant 1---many Charges and Payments.
-   Payment many---many Charge through PaymentAllocation.
-   Property 1---many UtilityMeter, UtilityBill, Expense and
    MaintenanceTask.
-   Staff many---many Property through StaffPropertyAssignment.
-   Staff 1---many PayrollRecord.
-   PayrollRecord many---many Payment through PayrollPayment.
-   Any supported entity 1---many Document.
-   OwnerProfile 1---many PersonalAccount and PersonalTransaction.

## 10. Accounting invariants

-   A posted payment amount must equal allocated amount + explicitly
    retained unallocated credit/refund remainder.
-   Allocations cannot exceed available payment amount.
-   Charge balance = original charge + adjustments − allocations.
-   Security deposit balance is not rent income.
-   Advance rent remains a credit until applied/refunded.
-   Payroll net due = base + overtime + bonus − deductions − advance
    applied.
-   Paid payroll amount cannot exceed net due without an explicitly
    recorded overpayment/credit.
-   Transfers are not income or expense.
-   Reversal entries must reference the original entry.
-   All calculations must be deterministic and covered by tests.

## 11. Migration and deletion policy

-   Use Room schema export and version-controlled migration tests.
-   Never use destructive migration in production.
-   Financial records with references must be archived or reversed, not
    hard-deleted.
-   Document trash is separate from financial history.
-   Restore must validate references and report missing files/records.

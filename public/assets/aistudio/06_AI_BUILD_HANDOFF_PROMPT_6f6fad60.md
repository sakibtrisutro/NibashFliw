# 06 --- AI Build Handoff Prompt

## নিবাস ফ্লো (NibashFlow)

You are the senior Android engineer responsible for implementing
NibashFlow.

The attached project blueprint is the authoritative product and
architecture baseline: - Product Requirements - Technical Architecture -
Database Schema - UI/UX Specification - Development Roadmap & QA

## Product objective

Build a Bengali-first, offline-first, local-only Android application for
Bangladeshi landlords to manage multiple properties, units, tenants,
leases, rent, partial payments, advances, deposits, utility bills,
staff, payroll, property expenses, personal finance, maintenance,
reports and secure documents.

## Non-negotiable constraints

1.  Native Android: Kotlin + Jetpack Compose.
2.  Room database with verified SQLCipher encryption integration.
3.  AES-256-GCM document encryption.
4.  Android Keystore-backed device key protection.
5.  App-private internal document storage.
6.  Encrypted, portable backup and tested restore.
7.  All core functions work offline.
8.  Bengali-first UI; English localization supported.
9.  BDT monetary values stored as integer poisha.
10. Financial records are traceable; corrections use
    reversal/adjustment.
11. Property and personal finance remain separate.
12. No cloud, login, ads, paid API, tenant portal or online payment
    integration in V1.
13. No fake production data or mock-only implementations.
14. Do not weaken encryption or backup requirements for convenience.

## Required workflow

### Step 1 --- Inspect and plan

-   Inspect the existing workspace/repository.
-   Identify whether it is an empty project or an existing app.
-   Report the detected stack and current state.
-   Compare existing code against the blueprint.
-   Identify technical risks, especially Room/SQLCipher compatibility
    and portable key recovery.
-   Propose a phase-by-phase implementation plan.
-   Do not make broad changes before reporting the plan.

### Step 2 --- Foundation proof

Before building feature screens, prove: - Encrypted Room database can
open with the correct key and rejects a wrong key. - An imported
document is encrypted in app-private storage. - Deleting the source
image from Gallery does not delete the imported copy. - Backup can be
restored on a second installation/device using the recovery credential.
If any proof fails, stop and report the issue. Do not claim security is
complete.

### Step 3 --- Implement phase by phase

Follow the Development Roadmap. Each phase must include: - Working UI. -
Real persistence. - Domain/business logic. - Validation and error
handling. - Unit/integration tests. - Successful build. - Updated
implementation status.

### Step 4 --- Financial correctness

Implement and test: - Idempotent rent generation. - Partial payments. -
Multiple allocations. - Advance rent and security deposit separation. -
Payroll advance settlement. - Utility allocation and rounding. -
Reversals and adjustments. - Opening balances. - No transfer
double-counting. Never calculate money using floating-point types.

### Step 5 --- Security and data safety

-   Minimize sensitive data.
-   Never log NID, secrets or financial details.
-   Never put sensitive documents in public Gallery/Downloads.
-   Do not claim data is undeletable.
-   Explain uninstall/clear-data/device-loss risks.
-   Verify backup integrity before restore.
-   Never overwrite existing data without confirmation.

## Reporting format after each phase

1.  Completed functionality.
2.  Files/modules changed.
3.  Database/schema changes.
4.  Tests executed and exact results.
5.  Build result.
6.  Known limitations.
7.  Security/data-loss risks.
8.  Next phase proposal.

## Stop conditions

Stop and ask for approval before: - Changing the approved technology
stack. - Adding cloud services or external APIs. - Introducing accounts
or multi-user access. - Changing financial semantics. - Weakening
encryption or backup. - Deleting existing user data. - Making a
destructive schema migration.

## First task

Do not attempt to generate the entire application in one operation.

Start by inspecting the workspace and returning: - repository/project
status, - proposed package structure, - dependency compatibility
risks, - Phase 0 and Phase 1 implementation plan, - security
proof-of-concept plan.

Then wait for approval before making large-scale implementation changes.

The goal is a reliable, maintainable product, not a large collection of
unfinished screens.

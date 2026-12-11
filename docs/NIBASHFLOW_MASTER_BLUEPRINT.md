# NibashFlow (নিবাস ফ্লো) — Master Product & Architecture Blueprint (V1 Family Beta)

## 1. Product Scope & Family Beta Objectives
NibashFlow is a private, offline-first property and tenant management ledger designed specifically for landlords in Bangladesh. 
- **Core Philosophy**: A quiet physical desk of 3D cards with tactile physics, Bengali-first interface, zero mandatory cloud accounts, and AES-256-GCM local-first encryption.
- **Family Beta Goal**: Enable real family members to manage multi-building properties, record rent charges, track partial payments, handle security deposits and advance credits separately, monitor utility meters and staff payroll, and maintain personal finances without data loss.

---

## 2. Technology Stack & Architecture
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS (v4).
- **Persistence**: IndexedDB (`nibashflow_encrypted_store`) with AES-256-GCM encryption at rest via Web Crypto API.
- **State Management**: React hooks with immutable ledger update actions and idempotent accounting functions.
- **Security & Privacy**: Client-side encryption key derivation, device-bound keys, and secure password-protected portable `.nibash` backup archives.

---

## 3. Navigation & Screen Hierarchy
The application follows the 6-screen UI reference layout with 5 primary bottom navigation tabs:
1. **Home (হোম)**: Dashboard, property/unit occupancy metrics, quick access actions, recent ledger activity.
2. **Buildings (বিল্ডিং)**: Property and unit management, floor directory, unit status (vacant/occupied).
3. **Tenants (ভাড়াটিয়া)**: Tenant directory, contact info, lease histories, NID masking, active/former filters.
4. **Finance (ফাইন্যান্স)**: Financial summary, total collections, rent payments, expenses, security deposits, and personal loans.
5. **More (অন্যান্য)**: Central hub for secondary modules (Utilities & Meters, Staff & Payroll, Maintenance, Encrypted Documents, Reports, Google Drive Backup & Sync, Settings, About).

---

## 4. Entity Models & Database Relationships (`NibashDatabase`)
- **Property** 1:N **Unit**
- **Unit** 1:N **Lease** (linking Unit and Tenant)
- **Tenant** 1:N **Charge** (`rent`, `opening_arrears`, `utility`, `other`)
- **Charge** 1:N **PaymentAllocation** (linked to **Payment**)
- **Lease** 1:N **SecurityDepositEntry** (`received`, `refund`, `deduction`)
- **Tenant** 1:N **AdvanceCreditEntry** (`advance_received`, `advance_applied`, `refund`)
- **Property** 1:N **UtilityMeter** -> **UtilityBill** -> **UtilityAllocation**
- **Owner** 1:N **StaffMember** -> **PayrollRecord** -> **PayrollPayment**
- **Owner** 1:N **Expense** / **PersonalLoan** -> **LoanRepayment**
- **Owner** 1:N **EncryptedDocument** (linked to tenants, properties, leases, expenses)
- **Owner** 1:N **AuditLogEntry** (immutable action log)

---

## 5. Domain Services & Business Rules
- **Accounting Core (`accounting.ts`)**: Idempotent monthly rent generation, oldest-due payment allocation (`suggestOldestDueAllocations`), financial adjustments, reversals, and voiding.
- **Deposits & Advances**: Kept strictly separate from rent income and personal loans.
- **Security & Recovery (`storage.ts`, `crypto.ts`)**: Decryption or JSON parsing failure triggers a non-destructive error state with `VaultRecoveryScreen`, preventing silent empty database overwrites.
- **Google Drive Backup (`googleDrive.ts`, `MoreDesk.tsx`)**: Uploads password-encrypted `.nibash` backup envelopes securely via Google Drive API with OAuth token caching.

---

## 6. Implementation Status & Verification
- **Implemented & Verified**: Core database schema, AES-256-GCM encryption, 5-tab bottom navigation, Home dashboard, Buildings desk, Tenants desk, Finance desk, More desk modules, Settings, Vault recovery, and TypeScript production compilation (`compile_applet`).
- **Family Beta Readiness**: Ready for real-world family testing across desktop and mobile viewports.

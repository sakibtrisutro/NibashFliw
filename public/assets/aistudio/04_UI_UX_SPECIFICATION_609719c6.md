# 04 --- UI/UX Specification

## নিবাস ফ্লো (NibashFlow) --- V1.0

## 1. Design objective

Make the app feel like a familiar, well-organized digital হিসাবখাতা. The
user should understand the current financial position quickly and
complete common tasks with minimal steps.

The interface is Bengali-first, calm, readable and accessible to older
users.

## 2. Brand direction

-   Name: নিবাস ফ্লো
-   Transliteration: NibashFlow
-   Tagline direction: "সহজ হিসাব। সুন্দর ব্যবস্থাপনা।"
-   Retain the previously liked simple house/building logo direction.
-   Retain the previously liked green/teal, warm neutral and muted gold
    color direction.
-   Provisional tokens pending actual visual approval:
    -   Deep teal: `#234C46`
    -   Warm ivory: `#F3F0E8`
    -   Muted gold: `#B89A62`
    -   Charcoal: `#252A28`
    -   White surface: `#FFFFFF`
-   Do not add gradients, excessive shadows or decorative complexity.
-   Color must not be the only indicator of payment status.

## 3. Navigation

Suggested bottom navigation: 1. হোম 2. বাড়ি 3. হিসাব 4. রিপোর্ট 5. আরও

The "আরও" area contains staff, personal finance, maintenance, documents,
reminders, backup and settings.

A persistent contextual "+" action may expose: - নতুন বাড়ি - নতুন
ভাড়াটিয়া - ভাড়া জমা - খরচ যোগ - বিল যোগ - কর্মচারী যোগ

Do not overwhelm the home screen with every module.

## 4. Key screen specifications

### 4.1 Onboarding

-   Welcome and short explanation.
-   Language choice.
-   Owner display name (optional).
-   PIN/biometric setup (optional, clearly explained).
-   Explain local-only storage and backup risk.
-   Skip non-essential setup.

### 4.2 Home dashboard

-   Greeting and selected property/all-properties filter.
-   Monthly summary cards: expected, collected, due, expenses.
-   Occupied/vacant overview.
-   Upcoming tasks/reminders.
-   Recent activity.
-   Clear quick actions.
-   Tap any amount to see its breakdown.

### 4.3 Property list

-   Search/filter.
-   Property card with name, address summary, unit count and occupancy.
-   Add property action.
-   Archive action with confirmation.

### 4.4 Property detail

Tabs or sections: - Overview - Units - Tenants - Income/expenses -
Staff - Documents - Reports

### 4.5 Unit detail

-   Unit identifier and occupancy.
-   Current tenant and lease.
-   Rent amount and due date.
-   Outstanding balance.
-   Utility/meter information.
-   Payment history.
-   Unit documents.

### 4.6 Tenant profile

-   Name and phone.
-   Unit and active lease.
-   Current balance.
-   Payment timeline.
-   Documents.
-   Past lease history.
-   Actions: record payment, view statement, edit profile, move out.

Mask NID and require explicit reveal/authentication.

### 4.7 Record payment flow

-   Select tenant/unit.
-   Show outstanding charges.
-   Enter amount.
-   Select date and method.
-   Choose allocation or use recommended oldest-due-first allocation
    with user review.
-   Optional reference/note.
-   Preview.
-   Confirm and save.
-   Show receipt/share action only after successful commit.

### 4.8 Utility bill flow

-   Select property, unit/meter and billing period.
-   Enter readings or fixed amount.
-   Choose allocation method.
-   Preview allocation totals.
-   Confirm and create tenant charges where applicable.

### 4.9 Staff profile and salary

-   Profile and employment details.
-   Assigned property.
-   Salary configuration.
-   Monthly payroll history.
-   Advance and deduction history.
-   Record payment and share salary statement.

### 4.10 Personal finance

-   Visually separate from property accounts.
-   Account balance cards.
-   Income/expense list.
-   Category filter.
-   Add transaction.
-   Explicit transfer flow.

### 4.11 Reports

-   Choose report type.
-   Choose property/person and period.
-   Preview.
-   Toggle optional non-sensitive fields.
-   Export PNG/PDF/CSV.
-   Share using Android Sharesheet.

### 4.12 Documents

-   Category filters.
-   Owner entity.
-   Import from Photo Picker/files.
-   Secure preview.
-   Rename metadata.
-   Move to trash/delete with confirmation.
-   Never show decrypted content in a public gallery.

### 4.13 Backup and restore

-   Last backup date.
-   Create backup.
-   Select destination through system document picker.
-   Set/enter backup password.
-   Verify backup.
-   Restore preview with record counts.
-   Warn before replacing current data.

## 5. Form design

-   Use clear Bengali labels.
-   Mark required fields.
-   Use numeric keyboard for amounts and phone numbers.
-   Show currency suffix/prefix consistently.
-   Preserve form input after validation errors.
-   Avoid asking for information not required for the task.
-   Use sensible defaults, but never silently guess financial amounts.
-   Confirm high-impact actions.

## 6. Financial display

-   Show paid, due, partial and advance as distinct states.
-   Display amount and period together.
-   Use consistent date format.
-   Show negative balances clearly.
-   Avoid ambiguous labels such as "Balance" without explaining whether
    it is due, credit or account cash.
-   Provide a drill-down for every dashboard total.

## 7. Accessibility and usability

-   Comfortable text size and scalable font.
-   Large touch targets.
-   High contrast.
-   Screen-reader descriptions.
-   Avoid color-only status indicators.
-   Bengali font rendering must be tested on real devices.
-   Support smaller screens and common Android aspect ratios.
-   Minimize keyboard-heavy workflows.
-   Provide clear empty states and undo/recovery where safe.

## 8. Visual QA

Test: - Bengali and English text wrapping. - Long names and addresses. -
Large currency values. - Empty properties and empty reports. -
Dark/light system appearance if supported. - Small and large font
settings. - Screen reader labels. - Form validation. - Report preview
and printed PDF readability.

## 9. Brand asset requirement

The logo shown during early concept exploration is a direction, not a
production asset. Before release, create/export: - Vector master (SVG or
equivalent). - Adaptive Android launcher icon. - Monochrome icon. -
Light and dark background variants. - Splash mark. - Approved color and
typography tokens. The owner must approve the final logo and color
tokens before release branding is frozen.

# নিবাস ফ্লো (NibashFlow)

## Project Blueprint Package --- V1.0

**Status:** Approved planning baseline; implementation must still
validate technical choices and pass tests.\
**Target:** Android, Bangladesh\
**Product:** Free-first, offline-first landlord and personal finance
manager\
**Primary language:** বাংলা \| **Secondary:** English \| **Currency:**
BDT

## Package contents

1.  `01_PRODUCT_REQUIREMENTS.md` --- product goals, users, scope and
    acceptance criteria.
2.  `02_TECHNICAL_ARCHITECTURE.md` --- application layers, technology,
    security, storage and backup.
3.  `03_DATABASE_SCHEMA.md` --- entities, relationships, accounting
    rules and migration requirements.
4.  `04_UI_UX_SPECIFICATION.md` --- navigation, screens, design system
    and accessibility.
5.  `05_DEVELOPMENT_ROADMAP_QA.md` --- implementation sequence, tests
    and release gates.
6.  `06_AI_BUILD_HANDOFF_PROMPT.md` --- ready-to-use instructions for
    Google AI Studio or another coding agent.

## Brand direction

-   Product name: **নিবাস ফ্লো**
-   English transliteration: **NibashFlow**
-   Positioning: সহজ হিসাব। সুন্দর ব্যবস্থাপনা।
-   Visual direction: calm, trustworthy, simple, locally familiar;
    retain the previously liked house/building logo direction and
    green/teal + warm neutral + muted gold palette as a starting point.
-   Suggested provisional design tokens (confirm during UI
    implementation): deep teal `#234C46`, warm ivory `#F3F0E8`, muted
    gold `#B89A62`, charcoal `#252A28`, soft surface `#FFFFFF`.
-   Do not treat a generated logo or these provisional hex values as
    finalized brand assets until the user approves the actual exported
    logo and UI preview.

## Important implementation clarifications

-   "Offline-first" means all core workflows work without internet. No
    account or cloud service is required.
-   App-private internal storage protects imported files from ordinary
    gallery deletion and other apps, but does not protect against
    uninstall, clear-data, device loss, factory reset, storage failure,
    or a compromised/rooted device. Encrypted backups are essential.
-   The app cannot prevent a device owner from deleting app data or
    uninstalling the app. Explain this clearly in onboarding and backup
    reminders.
-   Database encryption and file encryption are separate requirements.
    Key recovery must be designed before production data is stored.
-   Use a single-owner local profile for V1. Keep a stable
    `owner_id`/workspace boundary in the data model to support future
    expansion, but do not implement multi-user access or cloud sync in
    V1.
-   All financial figures must use integer poisha (or a rigorously
    defined integer minor-unit representation), never floating-point
    money.
-   Never delete or silently overwrite posted financial history. Correct
    mistakes with reversal/adjustment entries.
-   Treat security deposits, advance rent, rent income, utility
    collections and transfers as distinct accounting concepts to avoid
    double-counting.
-   Do not implement real bank/mobile-wallet integrations in V1. Payment
    method labels are manual records only.
-   Avoid storing full NID numbers in plain text. Store only what is
    needed; encrypt sensitive fields or use a documented
    field-encryption strategy, and never include NID data in ordinary
    exports or logs.

## How to use this package

Give the entire package to the coding agent, not only the handoff
prompt. Ask it to: 1. inspect the repository/workspace, 2. summarize the
plan and risks, 3. implement one phase at a time, 4. run tests and
builds after each phase, 5. report changed files, tests and unresolved
risks, 6. stop before changing architecture or weakening security
requirements.

The blueprint is a specification, not proof that the application has
been implemented. Every requirement must be verified in code and tests.

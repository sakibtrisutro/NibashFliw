# 02 --- Technical Architecture

## নিবাস ফ্লো (NibashFlow) --- V1.0

## 1. Architecture decisions

-   Native Android application.
-   Kotlin + Jetpack Compose.
-   MVVM presentation with Clean Architecture boundaries.
-   Room persistence over SQLite.
-   SQLCipher-backed database encryption, using a currently maintained
    Android-compatible integration.
-   AES-256-GCM for document encryption.
-   Android Keystore for device-bound key protection.
-   WorkManager for reminders and deferred maintenance tasks.
-   DataStore for non-sensitive preferences.
-   Hilt for dependency injection, if project complexity warrants it.
-   No backend, cloud database or required network calls in V1.

Before implementation, verify current stable versions and compatibility
of Kotlin, Android Gradle Plugin, Compose, Room, SQLCipher integration
and Android target SDK. Do not blindly copy obsolete setup snippets.

## 2. Layered structure

### Presentation

Compose screens, navigation, ViewModels, UI state and form validation.
UI must not access DAOs directly.

### Domain

Entities/value objects, repository interfaces, use cases and business
rules. Keep financial calculations deterministic and independently
testable.

### Data

Room entities, DAOs, repository implementations, migrations and local
data sources.

### Core

Encryption, document storage, backup, export, notifications, audit
logging, date/currency formatting and error handling.

Suggested package structure:

`app/` - `core/common` - `core/database` - `core/security` -
`core/storage` - `core/backup` - `core/notifications` - `core/export` -
`core/designsystem` - `feature/dashboard` - `feature/properties` -
`feature/tenants` - `feature/leases` - `feature/rent` -
`feature/utilities` - `feature/staff` - `feature/payroll` -
`feature/expenses` - `feature/personalfinance` - `feature/maintenance` -
`feature/reports` - `feature/settings`

Start as a modular monolith in one Android app module unless build
complexity justifies Gradle modules. Keep package boundaries clear;
avoid premature micro-modules.

## 3. Data flow

Compose Screen → ViewModel → Use Case → Repository Interface →
Repository Implementation → DAO/Local File Store.

All financial write operations must run in database transactions. Use
cases enforce rules; repositories persist them.

## 4. Database security

-   Use SQLCipher or a verified Room-compatible SQLCipher integration.
-   Generate a high-entropy database key.
-   Protect the device-bound wrapping key with Android Keystore.
-   Never hardcode keys or store raw keys in preferences.
-   Do not log keys, SQLCipher passphrases, NID or financial details.
-   Verify encryption by inspecting the database file and testing
    wrong-key failure.
-   Define migration strategy before production use; encrypted
    migrations must be tested on copies.

**Recovery constraint:** A Keystore-wrapped database key may not be
available after uninstall/device replacement. Therefore backup must
include a separately password-derived portable recovery mechanism or a
re-wrapping workflow. Do not promise restore until this is tested
end-to-end.

## 5. Sensitive field protection

Database encryption protects the database file at rest, but field-level
minimization still applies: - Store only required NID data. - Mask NID
in UI. - Consider field-level encryption for especially sensitive
identifiers. - Keep sensitive data out of search indexes unless securely
designed. - Do not put NID or full phone numbers into logs or report
filenames. - Exclude identity documents from ordinary statements.

## 6. Secure document storage

### Import

1.  Open Android Photo Picker or Storage Access Framework.
2.  Read the selected URI using a content resolver.
3.  Stream bytes into an encrypted temporary file under app-private
    internal storage.
4.  Use AES-256-GCM with a unique cryptographically secure nonce per
    file.
5.  Bind metadata (document ID, owner ID, format version) as
    authenticated additional data where appropriate.
6.  Flush and verify authentication/tag and plaintext hash.
7.  Atomically move the verified encrypted file to its final private
    path.
8.  Commit metadata in a database transaction.
9.  Only then show import success.

Handle failure by deleting incomplete temporary files and avoiding
orphaned database rows/files.

### Storage

-   Use `filesDir` or an equivalent internal app-private location.
-   Do not use public Pictures/Downloads for permanent sensitive files.
-   Keep plaintext temporary files out of persistent storage where
    possible.
-   If a temporary plaintext file is unavoidable for a viewer, use
    internal cache, restrict lifetime, clean up on close/startup, and
    understand that secure deletion cannot be guaranteed on flash
    storage.
-   Do not promise that files are undeletable. The app can protect
    against ordinary gallery cleanup, not owner uninstall/clear-data, OS
    cleanup, root access or hardware failure.

### Deletion

-   User confirms deletion.
-   Move metadata/file to an app-managed trash state for 30 days.
-   Restore before expiry.
-   Permanent deletion removes file and metadata; explain that flash
    storage may retain remnants at hardware level.
-   A retention policy must not cause unbounded storage growth.

## 7. Key management

-   Use Android Keystore for device-bound key wrapping.
-   Use cryptographically secure random key generation.
-   Use distinct keys or derived subkeys for database, documents and
    backup.
-   Version key envelopes and encrypted file format.
-   Define rotation and migration procedures.
-   Provide user-facing recovery instructions.
-   Never rely only on biometric-bound keys for unattended background
    access; biometric changes/device security changes can invalidate
    keys depending on configuration.
-   Test lock/unlock, reboot, app update, device migration and recovery
    scenarios.

## 8. Backup architecture

Create a versioned archive format containing: - manifest and format
version, - encrypted database export or safely closed database
snapshot, - encrypted documents, - document metadata, - integrity
hashes/authentication tags, - required app schema/version metadata.

Portable backup encryption: - Use a reviewed password-based KDF
supported by the implementation environment (Argon2id preferred if a
maintained library is available; otherwise a reviewed
PBKDF2-HMAC-SHA-256 configuration with appropriately high calibrated
work factor). - Unique random salt and nonce. - AES-256-GCM or another
reviewed authenticated encryption construction. - Never invent
cryptographic primitives or custom KDFs. - Clearly warn that a forgotten
backup password may make backup unrecoverable. - Do not store the backup
password in the same archive.

Restore: 1. Validate archive format and size limits. 2.
Authenticate/decrypt into a staging directory. 3. Verify all hashes/tags
and database integrity. 4. Show restore summary. 5. Require explicit
confirmation. 6. Close database and stage data. 7. Restore atomically
where possible; preserve/offer backup of existing data before
replacement. 8. Reopen database, run integrity checks and reconcile
document references. 9. Roll back safely on failure.

## 9. Financial domain architecture

Use a ledger-oriented model, not just editable balance fields.

-   Charges represent amounts owed.
-   Payments represent money received/paid.
-   Allocations connect payments to charges.
-   Advances and deposits are separate account balances.
-   Adjustments/reversals preserve history.
-   Transfers are paired movements and not income/expense.
-   Balances are derived from authoritative entries.
-   Cache totals only if they can be rebuilt and verified.

Every financial command should be idempotent where retries are possible.
Use database uniqueness constraints for generated charges and operation
IDs for duplicate submission protection.

## 10. Date, money and localization

-   Money: integer poisha (1 BDT = 100 poisha).
-   Never use Float/Double for monetary arithmetic.
-   Store date/time in a consistent UTC representation where timestamps
    are required.
-   Display local dates using Asia/Dhaka.
-   Store due dates and billing periods as local calendar concepts, not
    ambiguous midnight timestamps.
-   Use Bengali and English resource files.
-   Use localized number/date formatting, while preserving exact stored
    values.
-   Define rounding rules for shared bills and salary allocations;
    ensure allocated totals equal source totals.

## 11. Notifications

-   Use WorkManager for persistent scheduled work.
-   Reconcile/recreate schedules after app update, reboot and permission
    changes as appropriate.
-   Android notification permission may be required on newer versions.
-   App must remain functional if notifications are denied.
-   Notifications must not expose sensitive data.

## 12. Export and sharing

-   Generate report files locally.
-   Use FileProvider content URIs and temporary read permissions.
-   Use Android Sharesheet.
-   Do not expose internal filesystem paths.
-   Delete temporary exported files according to a documented retention
    policy.
-   PNG/PDF statements must be clearly labelled with period and
    generation date.
-   CSV export must neutralize spreadsheet formula injection for
    user-controlled text fields.

## 13. Permissions

Request only when needed: - Notifications, if user enables reminders. -
Photo Picker/SAF access through system picker. - Camera only if direct
in-app camera capture is implemented. - No broad storage permission for
normal document import. - No contacts permission unless a separately
approved feature requires it. - No internet permission for V1 unless a
documented technical dependency requires it; any such dependency must be
reviewed.

## 14. Reliability and error handling

-   Use Room transactions for multi-row financial writes.
-   Handle low disk space before import/backup.
-   Use atomic file operations where possible.
-   Clean stale temporary files on startup.
-   Detect orphan files and missing file references.
-   Provide actionable Bengali error messages.
-   Never report success before database/file commit completes.
-   Preserve user input after recoverable validation errors.

## 15. Future compatibility

Keep repository interfaces and stable IDs suitable for future sync, but
do not add cloud sync in V1. Future sync requires conflict resolution,
tombstones, identity, authorization and encryption design; it is not a
simple switch.

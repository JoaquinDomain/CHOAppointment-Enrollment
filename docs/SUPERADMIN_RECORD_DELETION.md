# Super Admin record deletion

This document describes the two destructive capabilities added for Super
Administrators:

1. Deleting (anonymising) a patient record.
2. Deleting an administrator account.

Both operations are server-authorised, transactional, audited, and intentionally
not cascading hard deletes. They are available only to accounts with the
`superadmin` role.

## Patient record deletion

### Endpoint

```http
DELETE /api/admin/patients/:patientId
Content-Type: application/json

{ "reason": "Required explanation, 5–500 characters" }
```

The patient ID is the numeric `patients.id` value returned in the administrator
appointment list as `patient_id`.

The confirmation dialog identifies the patient and their appointment, requires a
reason, and requires the Super Admin to type `DELETE` before the destructive
button becomes available. This second confirmation prevents accidental deletion
from a single click.

### What happens

In one database transaction the repository:

1. Locks the patient row and rejects missing or already-deleted records with
   `404`.
2. Locks and cancels every `scheduled` or `confirmed` appointment for that
   patient, decrementing the service/date capacity and adding a
   `cancelled` entry to `appointment_status_history`.
3. Replaces direct patient identifiers with anonymised values:
   - name fields become `Deleted` / `Patient-<id>`;
   - birthdate becomes `1900-01-01`;
   - gender becomes `Not specified`;
   - address becomes `Removed`;
   - contact number becomes `deleted`;
   - optional identifiers and flags are cleared.
4. Sets `patients.deleted_at`, `patients.deleted_by`, and
   `patients.deletion_reason`.
5. Writes an `admin.patient.deleted` audit event.

The patient row, appointments, consent records, status history, and audit rows
remain in the database. This preserves referential integrity and historical
appointment reporting. The patient is excluded from administrator searches,
appointment detail, QR lookup, and the public status page. There is no restore
operation in the application.

Completed, cancelled, and no-show appointments are not changed. Active
appointments are cancelled rather than left hidden while still consuming a
daily slot.

### Audit metadata

The audit event records the actor administrator ID, actor username, patient ID,
number of appointments retained, number of appointments cancelled, the deletion
reason, and the result. It does not contain the patient's name, address,
contact number, or other identifiers.

## Administrator account deletion

### Endpoint

```http
DELETE /api/admin/users/:administratorId
Content-Type: application/json

{ "reason": "Required explanation, 5–500 characters" }
```

### Safeguards

- Only a Super Admin can call the endpoint. An ordinary administrator receives
  `403` even if the request is made directly.
- A Super Admin cannot delete the account currently used for the request
  (`409 SELF_DELETION`).
- The last active Super Admin cannot be deleted (`409 LAST_SUPER_ADMIN`).
- The active Super Admin rows are locked during the operation, so two
  concurrent deletions cannot remove every active Super Admin.
- Every active session for the deleted account is revoked inside the same
  transaction.
- The account is soft-deleted: `is_active = 0`, the stored password hash is
  replaced with an unusable sentinel, and `deleted_at` / `deleted_by` /
  `deletion_reason` are recorded.
- Login and session validation both exclude deleted accounts, so an old cookie
  cannot keep the account usable.
- The account disappears from administrator lists and cannot be edited through
  the management API.
- Audit logs remain linked to the deleted administrator row. The username
  remains reserved by the existing unique constraint.
- The audit event records the actor, target ID, target username, previous role,
  reason, and result. It never records passwords, password hashes, or session
  tokens.

Deletion is distinct from deactivation. Deactivation can be reversed by a
Super Admin; deletion cannot be reversed in the application. The UI explains
this and requires a reason and explicit confirmation.

## Database migration

`mysql/migrations/0004_superadmin_record_deletion.sql` adds, with guarded
`information_schema` checks:

| Table | Additions |
| --- | --- |
| `patients` | `deleted_at`, `deleted_by`, `deletion_reason`, `idx_patients_deleted_at`, `fk_patients_deleted_by` |
| `administrators` | `deleted_at`, `deleted_by`, `deletion_reason`, `idx_administrators_deleted_at` |

The patient `deleted_by` foreign key references `administrators(id)` with
`ON DELETE SET NULL`. Administrator rows are soft-deleted, so this does not
remove historical audit actors. The migration is repeatable and never drops or
truncates data.

### Applying it

Do not run these commands against production without the normal MICT change
authorization and a verified backup.

```bash
npm run db:migrate:status
npm run db:migrate
npm run db:verify
```

`npm run db:verify` now requires the new deletion columns and indexes. A new
application release must not start against a database that skipped migration
`0004` when startup schema verification is enabled.

## Local testing

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The unit suite mocks the database boundary. The MySQL integration suite runs
only when a test database is configured:

```bash
npm run test:db
```

The integration suite covers the real route handlers, session validation,
repositories, and MySQL constraints when `DB_*` test settings are available. It
must be run before a production rollout.

## Production deployment requirements

1. Take a verified MySQL backup and restore it on a non-production instance.
2. Confirm the production release directory and service unit through MICT.
3. Apply migration `0004` through the approved forward-only migration process.
4. Run `npm run db:verify`.
5. Build and start the new release, then create a test patient/administrator
   record in a controlled environment and exercise both endpoints.
6. Confirm deleted patients disappear from searches and deleted administrators
   cannot authenticate.
7. Confirm audit rows contain actor, target, reason, and result without secrets.

## Known limitations

- There is no application-level restore or purge workflow.
- The existing retention policy has not been legally verified. This
  implementation preserves records and anonymises identifiers rather than
  asserting a retention period or legal compliance.
- The username of a deleted administrator remains reserved because the existing
  unique constraint is preserved. Reuse requires a separate, reviewed data
  operation.
- The database integration tests require the local MySQL test harness; they
  are not executed by the unit-only `npm test` command.

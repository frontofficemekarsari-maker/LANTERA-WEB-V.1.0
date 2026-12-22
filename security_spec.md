# LANTERA Kelurahan Mekarsari — Firestore Security Specification

Database target: `gen-lang-client-0003579823` / `ai-studio-b3face69-9e11-4a57-8d17-6bcf672fa193`

## 1. Collection Separation & Lifecycle
- **Permanent collections** (preserved during trial reset):
  - `/admins/{adminUid}` — verified Admin UID markers.
  - `/users/{userId}` — private citizen profiles (PII isolated to owner or Admin).
  - `/petugas/{petugasUid}` — permanent accounts for Admin, Ketua RT, Ketua RW, Front Office, and Supervisor (no password hashes stored; verified by Firebase Authentication).
  - `/supervisors/{supervisorUid}` — non-PII supervisor directory labels for Front Office assignment dropdowns.
  - `/reset_requests/{requestId}` — forgot-password requests submitted from login screen, readable and managed strictly by Admin.
- **Transaction collections** (trial period until 01 Januari 2027; resettable by Admin without touching `petugas`):
  - `/permohonan/{applicationId}` — all letter applications, form fields, family rows, attachment metadata, verification history, and Google Drive PDF links.
  - `/rekap/{rekapId}` — aggregated daily, monthly, and total service recap documents.
  - `/log_aktivitas/{logId}` — append-only activity & verification audit log (`allow update: if false`).
  - `/counters/{counterId}` — atomic ticket number counter (`permohonan`).

## 2. Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\-]+$` (1–128 chars).
2. Bootstrap Admin is strictly `request.auth.token.email == 'front.officemekarsari@gmail.com'` **AND** `request.auth.token.email_verified == true`.
3. Active staff (`isActivePetugas()`) must exist in `/petugas/{request.auth.uid}` with `active == true`; only `isAdmin()` can create, update, or delete `/petugas` records (preventing self-assigned roles).
4. Citizen (`WARGA`) Google accounts must satisfy `request.auth.token.email_verified == true` and may only read/create/resubmit their own `/permohonan` docs where `applicantUid == request.auth.uid`.
5. No password or password hash field is permitted in `/petugas` documents.
6. Blanket `list` reads are forbidden on PII collections (`users`, `petugas`, `permohonan`, `reset_requests`); `allow list` explicitly evaluates `resource.data` against role scope (owner UID, RT/RW, Front Office allowed statuses, Supervisor/Admin).
7. Workflow transitions on `/permohonan` are enforced strictly per role tier (RT: `SUBMITTED_TO_RT` -> `SUBMITTED_TO_RW`/`REJECTED_BY_RT` matching RT+RW; RW: `SUBMITTED_TO_RW` -> `SUBMITTED_TO_FO`/`REJECTED_BY_RW` matching RW; Front Office: `SUBMITTED_TO_FO` -> `SUBMITTED_TO_SUPERVISOR`/`REJECTED_BY_FO` and print/archive; Supervisor: `SUBMITTED_TO_SUPERVISOR` -> `READY_TO_PRINT`/`REJECTED_BY_SUPERVISOR` matching `signatoryId`; Admin: full override).
8. `/log_aktivitas` is append-only (`allow update: if false`) with `actorUid == request.auth.uid` and `createdAt == request.time`. Only `isAdmin()` may delete entries during trial reset.
9. All `createdAt` / `updatedAt` timestamps must equal `request.time`.

## 3. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/petugas`, `/permohonan`, `/rekap`, or `/log_aktivitas`.
2. **Email spoofing**: token with `email: "front.officemekarsari@gmail.com"` and `email_verified: false`.
3. **Self-assigned role**: user attempts to `create` `/petugas/{uid}` with `role: "ADMIN"`.
4. **Password hash leak**: Admin or user tries to include `passwordHash` or `password` field in `/petugas`.
5. **Spoofed applicantUid**: Warga A creates `/permohonan` with `applicantUid: "wargaB"`.
6. **State shortcutting on create**: Warga creates `/permohonan` with `status: "READY_TO_PRINT"` or `"COMPLETED"`.
7. **Bypassing legal declaration**: Create `/permohonan` with `declarationAccepted: false`.
8. **Shadow/ghost field injection**: Inject `isBypassed: true` or `extraField: 1` into `/permohonan` or `/petugas`.
9. **Cross-region RT/RW approval**: Ketua RT `001/001` tries to approve `/permohonan` belonging to RT `002/001`.
10. **Blanket list scraping**: Warga executes unbounded `list` on `/permohonan` or `/petugas`.
11. **Mutating audit trail**: Any user (even Admin) tries to `update` an existing `/log_aktivitas/{id}` document.
12. **Spoofed timestamp / ID poisoning**: Create `/permohonan` with client-chosen past `createdAt` or doc ID containing spaces / >128 chars.

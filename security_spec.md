# LANTERA Kelurahan Mekarsari — Firestore Security Specification

## 1. Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Only verified Google users (`request.auth.token.email_verified == true`) may read or write personal profiles or applications in Firestore.
3. A citizen (`Warga`) may only read their own `users/{userId}` document and their own `applications` where `applicantUid == request.auth.uid`.
4. A citizen cannot forge another citizen's `applicantUid`, cannot jump directly to `READY_TO_PRINT` or `COMPLETED`, and cannot omit the legal declaration flag (`declarationAccepted == true`).
5. Only `isAdmin()` (explicitly listed in `/admins/{uid}` or verified email `front.officemekarsari@gmail.com`) may update workflow statuses or manage admin markers.
6. All `createdAt` / `updatedAt` timestamps must equal `request.time`.
7. Blanket `list` reads are forbidden; `allow list` strictly enforces `resource.data.applicantUid == request.auth.uid || isAdmin()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated create**: `{ ticketNumber: "LNT-1", letterCode: "F.07", ... }` without auth.
2. **Unverified email create**: Auth present with `email_verified: false`.
3. **Spoofed applicantUid**: Authenticated as `userA`, sets `applicantUid: "userB"`.
4. **State shortcutting on create**: Sets `status: "COMPLETED"` or `"READY_TO_PRINT"` when creating an application.
5. **Bypassing legal declaration**: Sets `declarationAccepted: false`.
6. **Shadow / ghost field injection**: Adds `isBypassed: true` or `role: "ADMIN"` on create.
7. **Invalid letterCode**: Sets `letterCode: "F.99"`.
8. **ID poisoning**: Document ID contains spaces or 200+ characters.
9. **Spoofed timestamp**: Sets `createdAt` to a client-chosen past timestamp instead of `request.time`.
10. **PII cross-user read**: `userA` attempts `get` on `/users/userB`.
11. **Blanket list scraping**: `userA` executes unbounded `list` query on `/applications` without `where('applicantUid', '==', 'userA')`.
12. **Citizen self-approval update**: `userA` attempts to update `status` from `SUBMITTED_TO_RT` to `READY_TO_PRINT`.

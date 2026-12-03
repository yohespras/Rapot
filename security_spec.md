# Security Specification — Rapot Bintang Cendikia

## 1. Data Invariants
1. **Identity & Role Integrity**: Users cannot self-assign `admin` or `pengajar` roles on registration. Only the bootstrapped admin (`bintangcendikia19@gmail.com` with verified email) or an existing admin in `/admins/{uid}` can elevate roles or create `/invites/{code}`.
2. **PII Isolation**: User emails and phone numbers live exclusively under `/users/{uid}/private/info`, and student/parent contact payloads live encrypted under `/students/{studentId}/private/pii`.
3. **Authorization Scoping**: Students (`murid`) and Parents (`orang_tua`) can only `get` or `list` `/students` and `/assessments` documents where their `uid` is present in `authorizedUids` (and for `orang_tua` / `murid`, cannot create, update, or delete grades).
4. **Parent-Child Subcollection Master Gate**: Access to `/users/{uid}/private/{docId}` requires `exists(/databases/$(database)/documents/users/$(uid))` and owner/admin check; access to `/students/{studentId}/private/{docId}` checks the parent `/students/$(studentId)` document via `get()`.
5. **Strict Schema & Size Guards**: Every `create` and `update` passes `isValid[Entity](incoming())`, validating `hasAll`, `hasOnly`, string `.size()`, bounded array `.size() <= 50`, `request.time` server timestamps, and immutable `createdAt`/`createdBy`.
6. **Public Non-PII Config & PII Dropbox Registrations**: `/siteConfig/public` exposes only non-PII institutional content via `allow get` (never blanket `allow list: if true;`), writable solely by Admin. `/registrations/{registrationId}` acts as a strict PII dropbox: unauthenticated applicants may only `create` new documents forced to `status == 'BARU'` and empty `authorizedUids`; only Staff/Bootstrap Admin can `get`, `list`, or `update` applicant PII.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/assessments/nov-2026-sadewa`.
2. Unverified email user attempting to create `/students/evil-student`.
3. Student (`murid`) attempting to register `/users/{uid}` with `role: "admin"`.
4. Student attempting to update their own `/users/{uid}` to change `role` from `"murid"` to `"pengajar"`.
5. Non-owner user attempting `get` on `/users/victimUid/private/info` (PII leak).
6. Student attempting `list` on `/assessments` without `authorizedUids` containing their `uid` (Query Trust Attack).
7. Payload with ghost field (`isVerified: true`) on `/assessments/{id}` create or update (Shadow Update).
8. Payload with 10KB document ID on `/students/{oversizedId}` (ID Poisoning).
9. Spoofed `createdAt` timestamp not equal to `request.time` on `/students/{id}`.
10. Parent (`orang_tua`) attempting to update `totalNilai` on `/assessments/{id}`.
11. Unbounded `authorizedUids` array (> 50 items) on `/students/{id}`.
12. Student attempting to overwrite an already-used `/invites/{code}` (`used == true`).
13. Unauthenticated or `murid` user attempting `get` or `list` on `/registrations` (Applicant PII Leak).
14. Public applicant attempting to `create` `/registrations/{id}` with `status: "DITERIMA"` or forged `authorizedUids` (Status Shortcutting).
15. Non-admin (`pengajar`/`murid`) attempting to overwrite `/siteConfig/public` (Defacement Attack).


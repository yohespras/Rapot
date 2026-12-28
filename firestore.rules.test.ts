/**
 * Security test specification for Firestore rules verification.
 * Run against Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read on assessments', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email student creation', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Self-assigned admin role in /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Privilege escalation update on /users/{uid}.role', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user PII read on /users/{other}/private/info', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Blanket list query on /assessments without uid in authorizedUids', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shadow ghost field injection on /assessments', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized/invalid document ID poisoning on /students', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Client-forged createdAt timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Parent/Student mutation of published assessment score', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded authorizedUids array > 50 entries', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Replay mutation on already-claimed invite code', expected: 'PERMISSION_DENIED' },
  { id: 13, name: 'Unauthenticated/non-staff read on /registrations/{id}', expected: 'PERMISSION_DENIED' },
  { id: 14, name: 'Public registration create with pre-approved status DITERIMA', expected: 'PERMISSION_DENIED' },
  { id: 15, name: 'Non-admin write attempt on /siteConfig/public', expected: 'PERMISSION_DENIED' },
  { id: 16, name: 'Public registration create without mandatory referralSource', expected: 'PERMISSION_DENIED' },
] as const;

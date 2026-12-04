import {
  FinanceAccessLevel,
  UserAccount,
  UserRole,
} from '../types';

export const FINANCE_ACCESS_LABELS: Record<FinanceAccessLevel, string> = {
  none: 'Tidak Ada Akses Biaya',
  view: 'Lihat Saja (Read-Only)',
  manage: 'Kelola Penuh (Bendahara)',
};

export function getDefaultFinanceAccessForRole(
  role: UserRole
): FinanceAccessLevel {
  if (role === 'team_it' || role === 'bendahara') return 'manage';
  if (role === 'admin' || role === 'murid' || role === 'orang_tua') {
    return 'view';
  }
  return 'none';
}

export function resolveEffectiveFinanceAccess(params: {
  roleView: UserRole;
  actualUser?: UserAccount | null;
  isSimulatingRole?: boolean;
}): FinanceAccessLevel {
  const { roleView, actualUser, isSimulatingRole = false } = params;

  if (roleView === 'team_it') return 'manage';
  // Admin is strictly view-only across the web (except toggling Attendance)
  if (roleView === 'admin') return 'view';

  // When an active user views their own assigned role (not Team IT role-preview), honor their server/Firestore financeAccess
  if (actualUser && actualUser.role === roleView && !isSimulatingRole) {
    return actualUser.financeAccess ?? getDefaultFinanceAccessForRole(roleView);
  }

  // When Team IT previews a role view:
  if (roleView === 'bendahara') return 'manage';
  if (roleView === 'pengajar') return 'none';
  return 'view';
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe);
}

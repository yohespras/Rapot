import type {
  Assessment,
  SiteConfigData,
  Student,
  StudentRegistration,
} from '../types.ts';

export const PRIMARY_BRANCH_ID = 'pusat';
export const PRIMARY_BRANCH_LABEL = 'Sekretariat Pusat';

export function isCentralBranchId(branchId?: string | null): boolean {
  const clean = (branchId || '').trim();
  return !clean || clean === PRIMARY_BRANCH_ID;
}

export interface BranchOption {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  isPrimary?: boolean;
}

export function getBranchOptions(siteConfig?: SiteConfigData | null): BranchOption[] {
  const pusat: BranchOption = {
    id: PRIMARY_BRANCH_ID,
    name: PRIMARY_BRANCH_LABEL,
    address: siteConfig?.profile?.address || '',
    phone: siteConfig?.profile?.phone || '',
    isPrimary: true,
  };

  const extraBranches = (siteConfig?.branches || [])
    .filter((b) => Boolean(b?.id?.trim()) && b.id.trim() !== PRIMARY_BRANCH_ID)
    .map<BranchOption>((b) => ({
      id: b.id.trim(),
      name: (b.name || b.id).trim(),
      address: b.address || '',
      phone: b.phone || '',
      isPrimary: false,
    }));

  const seen = new Set<string>([pusat.id]);
  const deduped: BranchOption[] = [pusat];
  for (const branch of extraBranches) {
    if (!seen.has(branch.id)) {
      seen.add(branch.id);
      deduped.push(branch);
    }
  }
  return deduped;
}

export function resolveBranchSelection(
  siteConfig?: SiteConfigData | null,
  rawBranchId?: string | null,
  rawBranchName?: string | null
): { branchId: string; branchName: string } {
  const options = getBranchOptions(siteConfig);
  const cleanId = (rawBranchId || '').trim();
  const cleanName = (rawBranchName || '').trim();

  if (cleanId) {
    const byId = options.find((o) => o.id === cleanId);
    if (byId) {
      return { branchId: byId.id, branchName: byId.name };
    }
    return {
      branchId: cleanId,
      branchName: cleanName || cleanId,
    };
  }

  if (cleanName) {
    const lowerName = cleanName.toLowerCase();
    const byName = options.find((o) => o.name.toLowerCase() === lowerName);
    if (byName) {
      return { branchId: byName.id, branchName: byName.name };
    }
    return {
      branchId: PRIMARY_BRANCH_ID,
      branchName: cleanName,
    };
  }

  return {
    branchId: PRIMARY_BRANCH_ID,
    branchName: PRIMARY_BRANCH_LABEL,
  };
}

export function resolveStudentBranch(
  student?: Pick<Student, 'branchId' | 'branchName'> | null,
  siteConfig?: SiteConfigData | null
): { branchId: string; branchName: string } {
  if (!student) {
    return { branchId: PRIMARY_BRANCH_ID, branchName: PRIMARY_BRANCH_LABEL };
  }
  return resolveBranchSelection(siteConfig, student.branchId, student.branchName);
}

export function resolveAssessmentBranch(
  assessment?: Pick<Assessment, 'branchId' | 'branchName'> | null,
  student?: Pick<Student, 'branchId' | 'branchName'> | null,
  siteConfig?: SiteConfigData | null
): { branchId: string; branchName: string } {
  if (assessment?.branchId?.trim() || assessment?.branchName?.trim()) {
    return resolveBranchSelection(
      siteConfig,
      assessment.branchId,
      assessment.branchName
    );
  }
  return resolveStudentBranch(student, siteConfig);
}

export function resolveRegistrationBranch(
  reg?: Pick<StudentRegistration, 'branchId' | 'branchName'> | null,
  siteConfig?: SiteConfigData | null
): { branchId: string; branchName: string } {
  if (!reg) {
    return { branchId: PRIMARY_BRANCH_ID, branchName: PRIMARY_BRANCH_LABEL };
  }
  return resolveBranchSelection(siteConfig, reg.branchId, reg.branchName);
}

export function buildBranchFilterOptions(
  siteConfig: SiteConfigData | null | undefined,
  discoveredBranches: Array<{ branchId?: string; branchName?: string }>
): BranchOption[] {
  const base = getBranchOptions(siteConfig);
  const byId = new Map<string, BranchOption>();
  base.forEach((opt) => byId.set(opt.id, opt));

  for (const item of discoveredBranches) {
    const resolved = resolveBranchSelection(
      siteConfig,
      item.branchId,
      item.branchName
    );
    if (!byId.has(resolved.branchId)) {
      byId.set(resolved.branchId, {
        id: resolved.branchId,
        name: resolved.branchName,
        isPrimary: false,
      });
    }
  }

  return Array.from(byId.values());
}

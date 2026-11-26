import { UserRole } from '@prisma/client';

export type PermissionKey =
  | 'canRecordPayment'
  | 'canDeleteTenant'
  | 'canViewFinancials'
  | 'canManageProperties'
  | 'canManageLeases'
  | 'canManageStaff'
  | 'canWaiveCharges'
  | 'canManageExpenses';

export type PermissionMatrix = Record<PermissionKey, boolean>;

export const ALL_PERMISSIONS: { key: PermissionKey; label: string; description: string }[] = [
  { key: 'canRecordPayment', label: 'Record Payments', description: 'Record cash/UPI/cheque rent collections and issue receipts' },
  { key: 'canViewFinancials', label: 'View Financials & P&L', description: 'Access financial totals, reports, and property P&L' },
  { key: 'canManageProperties', label: 'Manage Properties & Units', description: 'Add or edit properties, units, and utility meters' },
  { key: 'canManageLeases', label: 'Manage Leases & Deposits', description: 'Create leases, execute move-out, and settle deposits' },
  { key: 'canManageExpenses', label: 'Manage Expenses & Tickets', description: 'Record property expenses and resolve maintenance' },
  { key: 'canWaiveCharges', label: 'Waive Late Fees / Charges', description: 'Waive or adjust invoice line items with audit reason' },
  { key: 'canDeleteTenant', label: 'Delete / Archive Tenants', description: 'Soft-delete or blacklist tenant profiles' },
  { key: 'canManageStaff', label: 'Manage Staff & Settings', description: 'Invite staff members and modify permission matrix' },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionMatrix> = {
  SUPER_ADMIN: {
    canRecordPayment: true,
    canDeleteTenant: true,
    canViewFinancials: true,
    canManageProperties: true,
    canManageLeases: true,
    canManageStaff: true,
    canWaiveCharges: true,
    canManageExpenses: true,
  },
  OWNER: {
    canRecordPayment: true,
    canDeleteTenant: true,
    canViewFinancials: true,
    canManageProperties: true,
    canManageLeases: true,
    canManageStaff: true,
    canWaiveCharges: true,
    canManageExpenses: true,
  },
  MANAGER: {
    canRecordPayment: true,
    canDeleteTenant: false,
    canViewFinancials: true,
    canManageProperties: true,
    canManageLeases: true,
    canManageStaff: false,
    canWaiveCharges: true,
    canManageExpenses: true,
  },
  STAFF: {
    canRecordPayment: true,
    canDeleteTenant: false,
    canViewFinancials: false,
    canManageProperties: false,
    canManageLeases: false,
    canManageStaff: false,
    canWaiveCharges: false,
    canManageExpenses: true,
  },
  TENANT: {
    canRecordPayment: false,
    canDeleteTenant: false,
    canViewFinancials: false,
    canManageProperties: false,
    canManageLeases: false,
    canManageStaff: false,
    canWaiveCharges: false,
    canManageExpenses: false,
  },
};

/**
 * Resolves effective permissions for an organization member by combining
 * role defaults with per-user JSONB overrides.
 */
export function resolvePermissions(
  role: UserRole,
  customPermissions?: Record<string, boolean> | null
): PermissionMatrix {
  const base = { ...DEFAULT_ROLE_PERMISSIONS[role] };
  if (!customPermissions || role === 'OWNER' || role === 'SUPER_ADMIN') {
    return base;
  }

  for (const key of Object.keys(base) as PermissionKey[]) {
    if (typeof customPermissions[key] === 'boolean') {
      base[key] = customPermissions[key];
    }
  }
  return base;
}

export function hasPermission(
  role: UserRole,
  customPermissions: Record<string, boolean> | null | undefined,
  permission: PermissionKey
): boolean {
  return resolvePermissions(role, customPermissions)[permission];
}

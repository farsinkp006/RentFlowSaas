import { describe, it, expect } from 'vitest';
import { computeDepositSettlement } from '../../src/modules/deposits/deposit.service';
import { parseAndValidateCsv } from '../../src/modules/imports/csv-importer.service';
import { hasPermission, resolvePermissions } from '../../src/lib/rbac/permissions';
import { renderAgreementTemplate } from '../../src/modules/agreements/agreement.service';

describe('Phase 3 Domain Modules Unit Tests', () => {
  describe('1. Move-Out Deposit Settlement Calculator', () => {
    it('should calculate refundable deposit after damage and unpaid rent deductions', () => {
      const result = computeDepositSettlement(
        6600000n, // ₹66,000 held
        0n,
        0n,
        [
          { type: 'DAMAGE_DEDUCTION', amountPaise: 500000n, description: 'Repainting bedroom wall' },
          { type: 'UNPAID_RENT_DEDUCTION', amountPaise: 850000n, description: 'Partial balance unpaid' },
        ]
      );

      expect(result.newDeductionsPaise).toBe(1350000n); // ₹13,500
      expect(result.refundableBalancePaise).toBe(5250000n); // ₹52,500
      expect(result.shortfallOwedByTenantPaise).toBe(0n);
    });

    it('should compute tenant shortfall when deductions exceed deposit held', () => {
      const result = computeDepositSettlement(2000000n, 500000n, 0n, [
        { type: 'DAMAGE_DEDUCTION', amountPaise: 1800000n, description: 'Major kitchen damage' },
      ]);

      expect(result.totalDeductedPaise).toBe(2300000n);
      expect(result.refundableBalancePaise).toBe(0n);
      expect(result.shortfallOwedByTenantPaise).toBe(300000n); // ₹3,000 owed by tenant
    });
  });

  describe('2. Bulk CSV Importer Validation', () => {
    it('should parse valid Indian rental CSV rows and normalize 10-digit phones to +91', () => {
      const csv = [
        'property_name,property_type,address,city,state,pincode,unit_number,unit_type,rent_rupees,deposit_rupees,tenant_name,tenant_phone,tenant_email',
        'Palm Residency,RESIDENTIAL,MG Road,Kochi,Kerala,682016,Flat 1A,2BHK,18000,54000,Rahul Nair,9847011122,rahul@example.com',
        'Palm Residency,RESIDENTIAL,MG Road,Kochi,Kerala,682016,Flat 1B,2BHK,18500,55500,,,',
      ].join('\n');

      const preview = parseAndValidateCsv(csv);

      expect(preview.totalRows).toBe(2);
      expect(preview.validRowsCount).toBe(2);
      expect(preview.invalidRowsCount).toBe(0);
      expect(preview.rows[0].rentPaise).toBe(1800000n);
      expect(preview.rows[0].tenantPhone).toBe('+919847011122');
      expect(preview.rows[1].tenantName).toBeUndefined();
    });

    it('should catch duplicate units, bad phone numbers, and non-positive rent', () => {
      const csv = [
        'property_name,property_type,address,city,state,pincode,unit_number,unit_type,rent_rupees,deposit_rupees,tenant_name,tenant_phone,tenant_email',
        'Palm Residency,INVALID_TYPE,MG Road,,Kerala,682016,Flat 1A,2BHK,-500,0,Bad Phone,12345,',
        'Palm Residency,RESIDENTIAL,MG Road,Kochi,Kerala,682016,Flat 1A,2BHK,15000,30000,,,',
      ].join('\n');

      const preview = parseAndValidateCsv(csv);

      expect(preview.totalRows).toBe(2);
      expect(preview.validRowsCount).toBe(0);
      expect(preview.invalidRowsCount).toBe(2);
      expect(preview.rows[0].errors.length).toBeGreaterThanOrEqual(4);
      expect(preview.rows[1].errors).toContain('Duplicate unit "Flat 1A" in "Palm Residency"');
    });
  });

  describe('3. RBAC Permission Matrix', () => {
    it('should enforce default STAFF restrictions while allowing custom overrides', () => {
      expect(hasPermission('STAFF', null, 'canRecordPayment')).toBe(true);
      expect(hasPermission('STAFF', null, 'canViewFinancials')).toBe(false);
      expect(hasPermission('STAFF', null, 'canDeleteTenant')).toBe(false);

      const elevated = resolvePermissions('STAFF', { canViewFinancials: true });
      expect(elevated.canViewFinancials).toBe(true);
      expect(elevated.canDeleteTenant).toBe(false);
    });

    it('should never restrict OWNER permissions even if custom JSON has false', () => {
      expect(hasPermission('OWNER', { canManageStaff: false }, 'canManageStaff')).toBe(true);
    });
  });

  describe('4. Versioned Agreement Template Rendering', () => {
    it('should interpolate landlord, tenant, unit, and rent placeholders', () => {
      const template = 'Agreement between {{landlord_name}} and {{tenant_name}} for {{unit_number}} at ₹{{rent_amount_figures}}.';
      const rendered = renderAgreementTemplate(template, {
        landlord_name: 'Rajesh Menon',
        tenant_name: 'Arun Kumar',
        unit_number: 'Flat A-101',
        rent_amount_figures: '22,000',
      });

      expect(rendered).toBe('Agreement between Rajesh Menon and Arun Kumar for Flat A-101 at ₹22,000.');
    });
  });
});

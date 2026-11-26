export interface ParsedImportRow {
  rowNumber: number;
  propertyName: string;
  propertyType: 'RESIDENTIAL' | 'COMMERCIAL' | 'PG_HOSTEL' | 'LAND' | 'EQUIPMENT_VEHICLE';
  city: string;
  state: string;
  pincode: string;
  address: string;
  unitNumber: string;
  unitType: string;
  rentPaise: bigint;
  depositPaise: bigint;
  tenantName?: string;
  tenantPhone?: string;
  tenantEmail?: string;
  isValid: boolean;
  errors: string[];
}

export interface CsvImportPreview {
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
  rows: ParsedImportRow[];
}

const VALID_PROPERTY_TYPES = new Set([
  'RESIDENTIAL',
  'COMMERCIAL',
  'PG_HOSTEL',
  'LAND',
  'EQUIPMENT_VEHICLE',
]);

/**
 * Parses and validates CSV lines for migrating landlords from Excel/notebooks.
 * Expected headers:
 * property_name,property_type,address,city,state,pincode,unit_number,unit_type,rent_rupees,deposit_rupees,tenant_name,tenant_phone,tenant_email
 */
export function parseAndValidateCsv(csvContent: string): CsvImportPreview {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { totalRows: 0, validRowsCount: 0, invalidRowsCount: 0, rows: [] };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const seenUnitKeys = new Set<string>();
  const rows: ParsedImportRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = cols[idx] || '';
    });

    const errors: string[] = [];
    const propertyName = record['property_name'] || '';
    const rawType = (record['property_type'] || 'RESIDENTIAL').toUpperCase();
    const propertyType = VALID_PROPERTY_TYPES.has(rawType)
      ? (rawType as ParsedImportRow['propertyType'])
      : 'RESIDENTIAL';

    if (!propertyName) errors.push('Missing property_name');
    if (!VALID_PROPERTY_TYPES.has(rawType)) {
      errors.push(`Invalid property_type "${rawType}"`);
    }

    const address = record['address'] || 'Main Road';
    const city = record['city'] || '';
    const state = record['state'] || 'Kerala';
    const pincode = record['pincode'] || '682001';
    if (!city) errors.push('Missing city');

    const unitNumber = record['unit_number'] || '';
    if (!unitNumber) errors.push('Missing unit_number');

    const unitKey = `${propertyName.toLowerCase()}::${unitNumber.toLowerCase()}`;
    if (propertyName && unitNumber) {
      if (seenUnitKeys.has(unitKey)) {
        errors.push(`Duplicate unit "${unitNumber}" in "${propertyName}"`);
      }
      seenUnitKeys.add(unitKey);
    }

    const rentRupees = Number(record['rent_rupees'] || '0');
    const depositRupees = Number(record['deposit_rupees'] || '0');
    if (Number.isNaN(rentRupees) || rentRupees <= 0) {
      errors.push('rent_rupees must be a positive number');
    }
    if (Number.isNaN(depositRupees) || depositRupees < 0) {
      errors.push('deposit_rupees cannot be negative');
    }

    const tenantName = record['tenant_name'] || undefined;
    let tenantPhone = record['tenant_phone'] || undefined;
    if (tenantPhone) {
      const digits = tenantPhone.replace(/\D/g, '');
      if (digits.length === 10) {
        tenantPhone = `+91${digits}`;
      } else if (digits.length === 12 && digits.startsWith('91')) {
        tenantPhone = `+${digits}`;
      } else {
        errors.push('tenant_phone must be a valid 10-digit Indian mobile number');
      }
    }
    if (tenantName && !tenantPhone) {
      errors.push('tenant_phone is required when tenant_name is provided');
    }

    rows.push({
      rowNumber: i + 1,
      propertyName,
      propertyType,
      address,
      city,
      state,
      pincode,
      unitNumber,
      unitType: record['unit_type'] || '2BHK',
      rentPaise: BigInt(Math.round((Number.isNaN(rentRupees) ? 0 : rentRupees) * 100)),
      depositPaise: BigInt(Math.round((Number.isNaN(depositRupees) ? 0 : depositRupees) * 100)),
      tenantName,
      tenantPhone,
      tenantEmail: record['tenant_email'] || undefined,
      isValid: errors.length === 0,
      errors,
    });
  }

  const validRowsCount = rows.filter((r) => r.isValid).length;
  return {
    totalRows: rows.length,
    validRowsCount,
    invalidRowsCount: rows.length - validRowsCount,
    rows,
  };
}

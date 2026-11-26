/**
 * Formats a BigInt or number in paise to Indian Rupee representation (e.g. ₹1,23,456).
 */
export function formatINR(paise: bigint | number | null | undefined, showDecimals: boolean = false): string {
  if (paise === null || paise === undefined) return '₹0';
  const rupees = Number(paise) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

/**
 * Formats a Date object to standard Indian DD/MM/YYYY format.
 */
export function formatIndianDate(date: Date | string | null | undefined): string {
  if (!date) return '-';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '-';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Masks Aadhaar number showing only the last 4 digits (e.g., "XXXX-XXXX-1234").
 */
export function maskAadhaar(aadhaar: string | null | undefined): string {
  if (!aadhaar) return '-';
  const clean = aadhaar.replace(/\D/g, '');
  if (clean.length < 4) return aadhaar;
  const last4 = clean.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

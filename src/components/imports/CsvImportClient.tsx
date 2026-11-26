'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const SAMPLE_CSV = `property_name,property_type,address,city,state,pincode,unit_number,unit_type,rent_rupees,deposit_rupees,tenant_name,tenant_phone,tenant_email
LakeView Towers,RESIDENTIAL,Marine Drive,Kochi,Kerala,682031,Flat 401,2BHK,24000,72000,Ananya Menon,9847055667,ananya@example.com
LakeView Towers,RESIDENTIAL,Marine Drive,Kochi,Kerala,682031,Flat 402,3BHK,35000,105000,,,`;

interface PreviewRow {
  rowNumber: number;
  propertyName: string;
  unitNumber: string;
  rentPaise: string;
  tenantName?: string;
  tenantPhone?: string;
  isValid: boolean;
  errors: string[];
}

export function CsvImportClient({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [csvContent, setCsvContent] = useState(SAMPLE_CSV);
  const [preview, setPreview] = useState<{
    totalRows: number;
    validRowsCount: number;
    invalidRowsCount: number;
    rows: PreviewRow[];
  } | null>(null);
  const [commitResult, setCommitResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handlePreview() {
    setLoading(true);
    setCommitResult(null);
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId, csvContent, action: 'preview' }),
      });
      const data = await res.json();
      if (data.preview) setPreview(data.preview);
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    setLoading(true);
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId, csvContent, action: 'commit' }),
      });
      const data = await res.json();
      if (data.success) {
        setCommitResult(`Imported ${data.importedCount} row(s) successfully! (${data.skippedInvalidCount} invalid skipped)`);
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Paste CSV / Excel Export</h2>
            <p className="text-xs text-slate-500">Migrate existing properties, units, rents, and tenants from notebooks or spreadsheets.</p>
          </div>
          <button
            type="button"
            onClick={() => setCsvContent(SAMPLE_CSV)}
            className="text-xs bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg font-medium text-slate-700"
          >
            Load Sample CSV
          </button>
        </div>

        <textarea
          value={csvContent}
          onChange={(e) => setCsvContent(e.target.value)}
          rows={6}
          className="w-full border border-slate-300 rounded-xl p-3 font-mono text-xs text-slate-800 bg-slate-50"
        />

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={handlePreview}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Validating...' : '1. Validate & Preview Rows'}
          </button>

          {preview && preview.validRowsCount > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={handleCommit}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
            >
              2. Commit {preview.validRowsCount} Valid Row(s) to Database
            </button>
          )}
        </div>

        {commitResult && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
            ✓ {commitResult}
          </div>
        )}
      </div>

      {preview && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-900">
              Validation Preview ({preview.totalRows} rows)
            </span>
            <div className="flex gap-3">
              <span className="text-emerald-700 font-bold">Valid: {preview.validRowsCount}</span>
              <span className="text-rose-700 font-bold">Errors: {preview.invalidRowsCount}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                <tr>
                  <th className="p-3">Row</th>
                  <th className="p-3">Property</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3">Rent (₹)</th>
                  <th className="p-3">Tenant</th>
                  <th className="p-3">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber} className={r.isValid ? '' : 'bg-rose-50/60'}>
                    <td className="p-3 font-mono">{r.rowNumber}</td>
                    <td className="p-3 font-semibold text-slate-900">{r.propertyName}</td>
                    <td className="p-3">{r.unitNumber}</td>
                    <td className="p-3 font-mono">₹{(Number(r.rentPaise) / 100).toLocaleString('en-IN')}</td>
                    <td className="p-3">{r.tenantName ? `${r.tenantName} (${r.tenantPhone})` : 'Vacant'}</td>
                    <td className="p-3">
                      {r.isValid ? (
                        <span className="text-emerald-700 font-bold">✓ Valid</span>
                      ) : (
                        <span className="text-rose-700 font-semibold">{r.errors.join('; ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function UtilitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; billed?: string; error?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({
    where: { slug: 'greenview-properties' },
    include: {
      properties: { include: { units: true } },
    },
  });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const [rates, readings] = await Promise.all([
    prisma.utilityRate.findMany({
      where: { organizationId: org.id },
      include: { property: true },
      orderBy: { effectiveFrom: 'desc' },
    }),
    prisma.meterReading.findMany({
      where: { organizationId: org.id },
      include: { unit: { include: { property: true } } },
      orderBy: { readingDate: 'desc' },
    }),
  ]);

  const allUnits = org.properties.flatMap((p) => p.units.map((u) => ({ ...u, propertyName: p.name })));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/utilities" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Utility Meter Billing</h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure electricity/water unit tariffs, enter meter readings, and bill directly to open tenant invoices.
          </p>
        </div>

        {query.saved && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ {query.saved === 'rate' ? 'Utility rate saved!' : 'Meter reading recorded!'}
          </div>
        )}
        {query.billed && (
          <div className="p-3 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl text-xs font-semibold">
            ✓ Meter charge added to Invoice <strong>{query.billed}</strong>!
          </div>
        )}
        {query.error === 'no_open_invoice' && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs font-semibold">
            ✕ No open invoice found for that unit. Generate monthly dues first on the Dashboard.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            {/* Record Meter Reading */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Record Meter Reading</h2>
              <form action="/api/utilities/readings" method="POST" className="space-y-3 text-xs">
                <input type="hidden" name="organizationId" value={org.id} />
                <input type="hidden" name="action" value="record_reading" />
                <input type="hidden" name="redirect_to" value="/utilities" />

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                  <select name="unitId" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white" required>
                    {allUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.propertyName} — {u.unitNumber}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Utility</label>
                    <select name="utilityType" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                      <option value="ELECTRICITY">Electricity (kWh)</option>
                      <option value="WATER">Water (kL)</option>
                      <option value="GAS">Piped Gas</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Rate / Unit (₹)</label>
                    <input type="number" name="ratePerUnitRupees" defaultValue="9.50" step="0.01" min="0.1" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Previous Reading</label>
                    <input type="number" name="previousReading" defaultValue="1000" step="0.1" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Current Reading</label>
                    <input type="number" name="currentReading" defaultValue="1140" step="0.1" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
                  </div>
                </div>

                <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg cursor-pointer">
                  Save Meter Reading
                </button>
              </form>
            </div>

            {/* Configure Utility Rate */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Set Property Tariff Rate</h2>
              <form action="/api/utilities/readings" method="POST" className="space-y-3 text-xs">
                <input type="hidden" name="organizationId" value={org.id} />
                <input type="hidden" name="action" value="set_rate" />
                <input type="hidden" name="redirect_to" value="/utilities" />

                <select name="propertyId" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                  {org.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select name="utilityType" className="border border-slate-300 rounded-lg px-3 py-2 bg-white">
                    <option value="ELECTRICITY">Electricity</option>
                    <option value="WATER">Water</option>
                  </select>
                  <input type="number" name="ratePerUnitRupees" placeholder="₹ / unit" step="0.01" className="border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
                </div>
                <button type="submit" className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-2 rounded-lg cursor-pointer">
                  Save Tariff
                </button>
              </form>

              {rates.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                  {rates.map((r) => (
                    <div key={r.id} className="flex justify-between text-slate-600">
                      <span>{r.property?.name || 'Org Default'} ({r.utilityType})</span>
                      <strong className="font-mono">{formatINR(r.ratePerUnitPaise, true)}/unit</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Readings Table */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden h-fit">
            <div className="p-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-sm">Meter Readings Log ({readings.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Unit</th>
                    <th className="p-3">Utility</th>
                    <th className="p-3">Reading</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {readings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        No meter readings recorded yet. Enter a reading on the left.
                      </td>
                    </tr>
                  ) : (
                    readings.map((m) => (
                      <tr key={m.id}>
                        <td className="p-3 font-mono">{formatIndianDate(m.readingDate)}</td>
                        <td className="p-3 font-semibold text-slate-800">{m.unit.unitNumber}</td>
                        <td className="p-3">{m.utilityType}</td>
                        <td className="p-3 font-mono">{String(m.previousReading)} → {String(m.currentReading)} ({String(m.unitsConsumed)} u)</td>
                        <td className="p-3 text-right font-bold text-slate-900">{formatINR(m.totalAmountPaise, true)}</td>
                        <td className="p-3 text-center">
                          {m.isBilled ? (
                            <span className="text-emerald-600 font-semibold text-[11px]">✓ Billed</span>
                          ) : (
                            <form action="/api/utilities/readings" method="POST">
                              <input type="hidden" name="organizationId" value={org.id} />
                              <input type="hidden" name="action" value="bill_reading" />
                              <input type="hidden" name="readingId" value={m.id} />
                              <input type="hidden" name="redirect_to" value="/utilities" />
                              <button type="submit" className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2.5 py-1 rounded font-semibold text-[11px] cursor-pointer">
                                Bill to Invoice →
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

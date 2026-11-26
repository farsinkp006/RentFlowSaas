import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const tickets = await prisma.maintenanceRequest.findMany({
    where: { organizationId: org.id },
    include: { unit: { include: { property: true } }, tenant: true },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/maintenance" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Maintenance & Repair Workflow</h1>
          <p className="text-xs text-slate-500 mt-1">
            Assign technicians, track resolution status, record repair costs, and optionally charge tenants.
          </p>
        </div>

        {query.updated === 'true' && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ Maintenance ticket updated!
          </div>
        )}

        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
              No maintenance tickets found. Tenants can raise tickets directly from the Tenant Mobile Portal (/portal).
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs text-blue-700">{t.ticketNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{t.category}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      t.status === 'RESOLVED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}>
                      {t.status}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm">{t.description}</div>
                  <div className="text-xs text-slate-500">
                    {t.unit.property.name} • {t.unit.unitNumber} • Raised by {t.tenant.fullName} on {formatIndianDate(t.createdAt)}
                  </div>
                  {t.actualCostPaise > 0n && (
                    <div className="text-xs text-slate-700">
                      Actual Cost: <strong>{formatINR(t.actualCostPaise)}</strong> {t.chargedToTenant ? '• Charged to tenant invoice' : ''}
                    </div>
                  )}
                </div>

                <form action="/api/maintenance/update" method="POST" className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                  <input type="hidden" name="ticketId" value={t.id} />
                  <input type="hidden" name="redirect_to" value="/maintenance" />

                  <select name="status" defaultValue={t.status} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white">
                    <option value="OPEN">OPEN</option>
                    <option value="ASSIGNED">ASSIGNED</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>

                  <input
                    type="text"
                    name="assignedToName"
                    defaultValue={t.assignedToName || ''}
                    placeholder="Technician Name"
                    className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white w-32"
                  />

                  <input
                    type="number"
                    name="actualCostRupees"
                    defaultValue={t.actualCostPaise > 0n ? Number(t.actualCostPaise) / 100 : ''}
                    placeholder="Cost (₹)"
                    className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white w-24 font-mono"
                  />

                  <label className="flex items-center gap-1 text-[11px] text-slate-700 px-1">
                    <input type="checkbox" name="chargedToTenant" defaultChecked={t.chargedToTenant} />
                    <span>Bill tenant</span>
                  </label>

                  <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer">
                    Update
                  </button>
                </form>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}

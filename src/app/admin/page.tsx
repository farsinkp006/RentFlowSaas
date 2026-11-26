import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';
import { ensureDefaultPlansAndSubscription, calculateSubscriptionBillPaise } from '../../modules/saas/plan.service';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const defaultOrg = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (defaultOrg) {
    await ensureDefaultPlansAndSubscription(defaultOrg.id);
  }

  const [organizations, totalUnits, recentPlatformLogs] = await Promise.all([
    prisma.organization.findMany({
      include: {
        _count: { select: { units: true, tenants: true, invoices: true } },
        subscriptions: { include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.unit.count(),
    prisma.auditLog.findMany({
      where: { entityType: { in: ['ORGANIZATION', 'SUBSCRIPTION'] } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  let totalMrrPaise = 0n;
  let pastDueCount = 0;

  for (const org of organizations) {
    const sub = org.subscriptions[0];
    if (sub) {
      if (sub.status === 'PAST_DUE') pastDueCount += 1;
      const bill = calculateSubscriptionBillPaise(sub.plan.pricePerUnitMonthlyPaise, org._count.units, 0);
      totalMrrPaise += bill.subtotalPaise;
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar
        orgName={defaultOrg?.name || 'RentFlow Platform'}
        gstin={defaultOrg?.gstin}
        activePath="/admin"
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-block bg-slate-900 text-white text-[10px] font-mono px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-1">
              Platform Super Admin
            </div>
            <h1 className="text-2xl font-bold text-slate-900">SaaS Control Center & Organization Directory</h1>
            <p className="text-xs text-slate-500 mt-1">
              Monitor platform MRR, unit utilization, dunning alerts, and perform audited customer support impersonation.
            </p>
          </div>

          <Link
            href="/api/openapi"
            target="_blank"
            className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold px-4 py-2 rounded-xl shadow-sm"
          >
            📄 View OpenAPI 3.0 Spec ↗
          </Link>
        </div>

        {/* Platform Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Organizations</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{organizations.length}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Total Units Managed</div>
            <div className="text-2xl font-bold text-blue-600 mt-1">{totalUnits}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Platform MRR (Excl. GST)</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">{formatINR(totalMrrPaise)}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Past-Due / Dunning</div>
            <div className="text-2xl font-bold text-rose-600 mt-1">{pastDueCount}</div>
          </div>
        </div>

        {/* Organizations Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">Registered Organizations</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                <tr>
                  <th className="p-3.5">Organization</th>
                  <th className="p-3.5">Plan</th>
                  <th className="p-3.5">Units / Limit</th>
                  <th className="p-3.5">Tenants / Invoices</th>
                  <th className="p-3.5">Sub Status</th>
                  <th className="p-3.5 text-center">Support Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {organizations.map((org) => {
                  const sub = org.subscriptions[0];
                  return (
                    <tr key={org.id}>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{org.name}</div>
                        <div className="text-[11px] text-slate-400">{org.city}, {org.state} • {org.slug}</div>
                      </td>
                      <td className="p-3.5 font-bold text-blue-700">{sub?.plan.name || 'FREE'}</td>
                      <td className="p-3.5 font-mono">
                        {org._count.units} / {sub?.plan.maxUnits || 5}
                      </td>
                      <td className="p-3.5">
                        {org._count.tenants} tenants • {org._count.invoices} invoices
                      </td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          sub?.status === 'PAST_DUE'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {sub?.status || 'ACTIVE'}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <form action="/api/admin/impersonate" method="POST">
                          <input type="hidden" name="organizationId" value={org.id} />
                          <input type="hidden" name="reason" value="Super Admin Support Inspection" />
                          <input type="hidden" name="redirect_to" value="/" />
                          <button
                            type="submit"
                            className="bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                          >
                            🕵️ Impersonate (Audited)
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Platform Audit Log */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">Platform Impersonation & Billing Audit Trail</h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {recentPlatformLogs.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No platform audit entries yet.</div>
            ) : (
              recentPlatformLogs.map((log) => (
                <div key={log.id} className="p-3 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">{log.action}</span>
                    <span className="mx-1.5 text-slate-400">•</span>
                    <span className="font-mono text-indigo-700">{log.entityType}</span>
                    <span className="text-slate-500 ml-2">{log.reason || JSON.stringify(log.newValues)}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{formatIndianDate(log.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';
import {
  ensureDefaultPlansAndSubscription,
  calculateSubscriptionBillPaise,
  canAddUnit,
} from '../../modules/saas/plan.service';

export const dynamic = 'force-dynamic';

export default async function BillingAndAutopayPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; plan?: string; dunning?: string; autopay?: string; receipt?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const activeSub = await ensureDefaultPlansAndSubscription(org.id);

  const [plans, unitCount, tenants, leases, unpaidInvoices] = await Promise.all([
    prisma.plan.findMany({ orderBy: { maxUnits: 'asc' } }),
    prisma.unit.count({ where: { organizationId: org.id, deletedAt: null } }),
    prisma.tenant.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'asc' } }),
    prisma.lease.findMany({
      where: { organizationId: org.id, status: 'ACTIVE' },
      include: {
        unit: true,
        tenants: { where: { isPrimaryPayer: true }, include: { tenant: true } },
      },
    }),
    prisma.invoice.findMany({
      where: { organizationId: org.id, balanceAmountPaise: { gt: 0n } },
      include: { tenant: true, lease: { include: { unit: true } } },
    }),
  ]);

  const bill = calculateSubscriptionBillPaise(activeSub.plan.pricePerUnitMonthlyPaise, unitCount, 18);
  const quota = canAddUnit(unitCount, activeSub.plan.maxUnits);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/billing" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">SaaS Subscription, Virtual Accounts & UPI AutoPay</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage your RentFlow subscription plan, unit limits, tenant virtual bank accounts, and recurring UPI mandates.
          </p>
        </div>

        {/* Feedback Banners */}
        {query.updated === 'plan' && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ Subscription switched to <strong>{query.plan}</strong> plan!
          </div>
        )}
        {query.dunning && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold">
            ⚠ Subscription status updated to <strong>{query.dunning}</strong>.
          </div>
        )}
        {query.autopay && (
          <div className="p-3 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl text-xs font-semibold">
            ✓ AutoPay / Virtual Account action completed ({query.autopay}{query.receipt ? ` • Receipt ${query.receipt}` : ''}).
          </div>
        )}

        {/* Current Subscription Overview */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Active Subscription</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                activeSub.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}>
                {activeSub.status}
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900">{activeSub.plan.name} Plan</h2>
            <p className="text-xs text-slate-500">
              Units Used: <strong>{unitCount} / {activeSub.plan.maxUnits}</strong> ({quota.remaining} remaining) • Renewal: {formatIndianDate(activeSub.currentPeriodEnd)}
            </p>
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1 min-w-[240px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Monthly Base ({unitCount} units):</span>
              <strong className="font-mono">{formatINR(bill.subtotalPaise, true)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">GST (18%):</span>
              <strong className="font-mono">{formatINR(bill.gstPaise, true)}</strong>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-slate-900">
              <span>Total SaaS Bill:</span>
              <span className="font-mono">{formatINR(bill.totalPaise, true)}/mo</span>
            </div>
            <form action="/api/billing/subscription" method="POST" className="pt-2">
              <input type="hidden" name="organizationId" value={org.id} />
              <input type="hidden" name="action" value="simulate_dunning" />
              <input type="hidden" name="status" value={activeSub.status === 'ACTIVE' ? 'PAST_DUE' : 'ACTIVE'} />
              <button type="submit" className="w-full text-[11px] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg py-1.5 font-semibold text-slate-700 cursor-pointer">
                {activeSub.status === 'ACTIVE' ? 'Simulate Failed Renewal (Dunning)' : 'Clear Dunning → Restore Active'}
              </button>
            </form>
          </div>
        </div>

        {/* Plans Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {plans.map((p) => {
            const isCurrent = p.id === activeSub.planId;
            return (
              <div
                key={p.id}
                className={`bg-white p-5 rounded-xl border shadow-sm flex flex-col justify-between ${
                  isCurrent ? 'border-blue-600 ring-2 ring-blue-100' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900">{p.name}</h3>
                    {isCurrent && (
                      <span className="text-[10px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-2">
                    {p.pricePerUnitMonthlyPaise === 0n ? 'Free' : `${formatINR(p.pricePerUnitMonthlyPaise)}/unit`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Up to {p.maxUnits} rental units</div>
                </div>

                <form action="/api/billing/subscription" method="POST" className="mt-4">
                  <input type="hidden" name="organizationId" value={org.id} />
                  <input type="hidden" name="action" value="switch_plan" />
                  <input type="hidden" name="planName" value={p.name} />
                  <button
                    type="submit"
                    disabled={isCurrent}
                    className={`w-full py-2 rounded-lg text-xs font-bold transition ${
                      isCurrent
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                    }`}
                  >
                    {isCurrent ? 'Active Plan' : `Switch to ${p.name}`}
                  </button>
                </form>
              </div>
            );
          })}
        </div>

        {/* Virtual Accounts & UPI AutoPay Mandates */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Virtual Accounts per Tenant */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-sm">Dedicated Tenant Virtual Accounts (NEFT/IMPS Auto-Reconcile)</h2>
              <p className="text-xs text-slate-500">Assign unique virtual bank accounts for automatic bank-transfer matching.</p>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {tenants.map((t) => (
                <div key={t.id} className="p-3.5 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">{t.fullName}</div>
                    {t.virtualAccountNumber ? (
                      <div className="text-[11px] font-mono text-emerald-700">
                        A/C: {t.virtualAccountNumber} • IFSC: {t.virtualAccountIfsc}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">No virtual account assigned</div>
                    )}
                  </div>
                  {!t.virtualAccountNumber ? (
                    <form action="/api/autopay" method="POST">
                      <input type="hidden" name="action" value="provision_va" />
                      <input type="hidden" name="tenantId" value={t.id} />
                      <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer">
                        Provision VA
                      </button>
                    </form>
                  ) : (
                    <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                      ACTIVE
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* UPI AutoPay Mandates */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-sm">UPI AutoPay Recurring Mandates</h2>
              <p className="text-xs text-slate-500">Enable recurring e-mandates on leases and trigger instant auto-debit collection.</p>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {leases.map((l) => {
                const tenant = l.tenants[0]?.tenant;
                const openInv = unpaidInvoices.find((inv) => inv.leaseId === l.id);

                return (
                  <div key={l.id} className="p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">
                        {l.unit.unitNumber} — {tenant?.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {l.autopayMandateId ? `Mandate: ${l.autopayMandateId} (${l.autopayStatus})` : 'AutoPay not configured'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!l.autopayMandateId ? (
                        <form action="/api/autopay" method="POST">
                          <input type="hidden" name="action" value="setup_mandate" />
                          <input type="hidden" name="leaseId" value={l.id} />
                          <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer">
                            Enable AutoPay
                          </button>
                        </form>
                      ) : openInv ? (
                        <form action="/api/autopay" method="POST">
                          <input type="hidden" name="action" value="trigger_autodebit" />
                          <input type="hidden" name="invoiceId" value={openInv.id} />
                          <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer">
                            ⚡ Auto-Debit {formatINR(openInv.balanceAmountPaise)}
                          </button>
                        </form>
                      ) : (
                        <span className="text-emerald-600 font-semibold text-[11px]">✓ All Paid</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

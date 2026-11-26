import { prisma } from '../lib/db/prisma';
import Link from 'next/link';
import { formatINR, formatIndianDate } from '../lib/formatters';
import { QuickRecordPaymentModal } from '../components/dashboard/QuickRecordPaymentModal';
import { OwnerNavbar } from '../components/layout/OwnerNavbar';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string; receipt?: string; reminder?: string; invoice?: string; billing?: string; generated?: string }>;
}) {
  const query = await searchParams;

  const org = await prisma.organization.findFirst({
    where: { slug: 'greenview-properties' },
    include: {
      properties: {
        include: {
          units: true,
        },
      },
      tenants: {
        include: {
          leaseTenants: {
            include: { lease: { include: { unit: true } } },
          },
        },
      },
    },
  });

  if (!org) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center p-8 bg-white rounded-xl shadow-sm border border-slate-200">
          <h2 className="text-xl font-bold text-slate-800">No Organization Found</h2>
          <p className="text-sm text-slate-500 mt-2">Please run database seed to create initial data.</p>
        </div>
      </div>
    );
  }

  const [invoices, recentPayments, maintenanceRequests] = await Promise.all([
    prisma.invoice.findMany({
      where: { organizationId: org.id },
      include: {
        tenant: true,
        lease: { include: { unit: { include: { property: true } } } },
      },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.payment.findMany({
      where: { organizationId: org.id },
      orderBy: { paymentDate: 'desc' },
      take: 8,
      include: { tenant: true },
    }),
    prisma.maintenanceRequest.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { tenant: true, unit: true },
    }),
  ]);

  const totalExpectedPaise = invoices.reduce((acc, inv) => acc + inv.totalAmountPaise, 0n);
  const totalCollectedPaise = invoices.reduce((acc, inv) => acc + inv.paidAmountPaise, 0n);
  const totalPendingPaise = invoices.reduce((acc, inv) => acc + inv.balanceAmountPaise, 0n);
  const collectionPercentage =
    totalExpectedPaise > 0n
      ? Math.round((Number(totalCollectedPaise) / Number(totalExpectedPaise)) * 100)
      : 0;

  // Occupancy metrics
  const allUnits = org.properties.flatMap((p) => p.units);
  const occupiedUnits = allUnits.filter((u) => u.status === 'OCCUPIED');
  const occupancyRate = allUnits.length > 0 ? Math.round((occupiedUnits.length / allUnits.length) * 100) : 0;

  // Aging buckets for overdue invoices
  const now = new Date();
  let overdueBucket0to7 = 0n;
  let overdueBucket8to30 = 0n;
  let overdueBucket30plus = 0n;

  for (const inv of invoices) {
    if (inv.balanceAmountPaise > 0n && inv.dueDate < now) {
      const daysOverdue = Math.floor((now.getTime() - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24));
      if (daysOverdue <= 7) {
        overdueBucket0to7 += inv.balanceAmountPaise;
      } else if (daysOverdue <= 30) {
        overdueBucket8to30 += inv.balanceAmountPaise;
      } else {
        overdueBucket30plus += inv.balanceAmountPaise;
      }
    }
  }

  // Compute outstanding per tenant for Quick Record Payment modal
  const tenantOptions = org.tenants.map((t) => {
    const outstandingPaise = invoices
      .filter((inv) => inv.tenantId === t.id && inv.balanceAmountPaise > 0n)
      .reduce((acc, inv) => acc + inv.balanceAmountPaise, 0n);
    return {
      id: t.id,
      fullName: t.fullName,
      phone: t.phone,
      outstandingRupees: Math.round(Number(outstandingPaise) / 100),
    };
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/" />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Feedback Alerts */}
        {query.payment === 'recorded' && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span>✓ Payment recorded & allocated FIFO! Receipt generated: <strong>{query.receipt}</strong></span>
            <Link href="/dev/simulator" className="underline text-emerald-700">View WhatsApp Confirmation Log →</Link>
          </div>
        )}
        {query.reminder === 'sent' && (
          <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span>💬 WhatsApp reminder dispatched for Invoice <strong>{query.invoice}</strong> with UPI Payment Link!</span>
            <Link href="/dev/simulator" className="underline text-blue-700">Inspect Sent Message →</Link>
          </div>
        )}
        {query.billing === 'done' && (
          <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span>⚡ Billing Engine ran: Generated <strong>{query.generated}</strong> new invoice(s) idempotently.</span>
            <Link href="/dev/simulator" className="underline text-indigo-700">Inspect WhatsApp Links →</Link>
          </div>
        )}

        {/* Welcome Banner */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-blue-200 font-medium uppercase tracking-wider">
              {org.city}, {org.state} • Combined Phase 1 & 2 Operations
            </div>
            <h1 className="text-2xl font-bold mt-1">Rent Collection & Automation Dashboard</h1>
            <p className="text-sm text-blue-100 mt-1">
              Manage properties, generate monthly dues, send WhatsApp UPI links, and reconcile collections.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <form action="/api/billing/generate" method="POST">
              <input type="hidden" name="organizationId" value={org.id} />
              <input type="hidden" name="redirect_to" value="/" />
              <button
                type="submit"
                className="bg-blue-500/30 hover:bg-blue-500/40 text-white border border-white/30 text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer"
              >
                ⚡ Generate Current Month Dues
              </button>
            </form>

            <QuickRecordPaymentModal organizationId={org.id} tenants={tenantOptions} />
          </div>
        </div>

        {/* Financial KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Total Expected Dues</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{formatINR(totalExpectedPaise)}</div>
            <div className="text-xs text-slate-500 mt-2 flex items-center gap-1">
              <span className="font-semibold text-slate-700">{invoices.length}</span> total invoices issued
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Collected (Settled)</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">{formatINR(totalCollectedPaise)}</div>
            <div className="text-xs text-slate-500 mt-2">
              <span className="font-semibold text-emerald-600">{collectionPercentage}%</span> collection efficiency
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Pending / Outstanding</div>
            <div className="text-2xl font-bold text-amber-600 mt-1">{formatINR(totalPendingPaise)}</div>
            <div className="text-xs text-slate-500 mt-2">
              Across partial and unpaid invoices
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Occupancy Rate</div>
            <div className="text-2xl font-bold text-blue-600 mt-1">{occupancyRate}%</div>
            <div className="text-xs text-slate-500 mt-2">
              <span className="font-semibold text-slate-800">{occupiedUnits.length}</span> of {allUnits.length} units occupied
            </div>
          </div>
        </div>

        {/* Overdue Aging Buckets */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Overdue Aging Buckets</h2>
              <p className="text-xs text-slate-500">Uncollected dues categorized by delay past due date.</p>
            </div>
            <span className="text-xs text-rose-600 font-semibold bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
              Total Overdue: {formatINR(overdueBucket0to7 + overdueBucket8to30 + overdueBucket30plus)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg bg-amber-50/60 border border-amber-200/80">
              <div className="text-xs font-semibold text-amber-800 uppercase">0 – 7 Days Overdue</div>
              <div className="text-xl font-bold text-amber-900 mt-1">{formatINR(overdueBucket0to7)}</div>
              <div className="text-[11px] text-amber-700 mt-1">Within standard grace period</div>
            </div>

            <div className="p-4 rounded-lg bg-orange-50/60 border border-orange-200/80">
              <div className="text-xs font-semibold text-orange-800 uppercase">8 – 30 Days Overdue</div>
              <div className="text-xl font-bold text-orange-900 mt-1">{formatINR(overdueBucket8to30)}</div>
              <div className="text-[11px] text-orange-700 mt-1">Late fee applied & reminders escalated</div>
            </div>

            <div className="p-4 rounded-lg bg-rose-50/60 border border-rose-200/80">
              <div className="text-xs font-semibold text-rose-800 uppercase">30+ Days Critical</div>
              <div className="text-xl font-bold text-rose-900 mt-1">{formatINR(overdueBucket30plus)}</div>
              <div className="text-[11px] text-rose-700 mt-1">High default risk / Legal notice recommended</div>
            </div>
          </div>
        </div>

        {/* Invoices List */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900">Current Invoices & Rent Dues</h2>
              <p className="text-xs text-slate-500">All tenant dues with UPI checkout links and one-click WhatsApp reminders.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                <tr>
                  <th className="p-3.5">Invoice #</th>
                  <th className="p-3.5">Tenant</th>
                  <th className="p-3.5">Unit / Property</th>
                  <th className="p-3.5">Due Date</th>
                  <th className="p-3.5 text-right">Total</th>
                  <th className="p-3.5 text-right">Balance</th>
                  <th className="p-3.5 text-center">Status</th>
                  <th className="p-3.5 text-center">Actions (UPI & Reminder)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-3.5 font-bold font-mono text-slate-900">{inv.invoiceNumber}</td>
                    <td className="p-3.5">
                      <Link href={`/portal?tenantId=${inv.tenantId}`} className="font-medium text-blue-700 hover:underline">
                        {inv.tenant.fullName}
                      </Link>
                      <div className="text-[11px] text-slate-400">{inv.tenant.phone}</div>
                    </td>
                    <td className="p-3.5">
                      <span className="font-medium text-slate-800">{inv.lease.unit.unitNumber}</span>
                      <span className="text-[11px] text-slate-500 block">{inv.lease.unit.property.name}</span>
                    </td>
                    <td className="p-3.5 font-mono">{formatIndianDate(inv.dueDate)}</td>
                    <td className="p-3.5 text-right font-medium text-slate-900">{formatINR(inv.totalAmountPaise)}</td>
                    <td className="p-3.5 text-right font-bold text-slate-900">{formatINR(inv.balanceAmountPaise)}</td>
                    <td className="p-3.5 text-center">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider ${
                          inv.status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : inv.status === 'PARTIALLY_PAID'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : inv.status === 'OVERDUE'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      {inv.balanceAmountPaise > 0n ? (
                        <div className="flex items-center justify-center gap-2">
                          {inv.paymentLinkId ? (
                            <Link
                              href={`/dev/mock-pay/${inv.paymentLinkId}`}
                              className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded border border-blue-200"
                            >
                              UPI Checkout ↗
                            </Link>
                          ) : (
                            <form action="/api/payments/generate-link" method="POST">
                              <input type="hidden" name="invoiceId" value={inv.id} />
                              <input type="hidden" name="redirect_to" value="checkout" />
                              <button
                                type="submit"
                                className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded border border-blue-200 cursor-pointer"
                              >
                                Pay / UPI Link ↗
                              </button>
                            </form>
                          )}

                          <form action="/api/reminders/send" method="POST">
                            <input type="hidden" name="invoiceId" value={inv.id} />
                            <input type="hidden" name="redirect_to" value="/" />
                            <button
                              type="submit"
                              className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 px-2 py-1 rounded border border-emerald-200 cursor-pointer"
                            >
                              💬 Remind
                            </button>
                          </form>
                        </div>
                      ) : (
                        <span className="text-emerald-600 text-[11px] font-semibold">✓ Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Payments & Maintenance Tickets */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Payments with Receipts */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Recent Payments & Receipts</h3>
              <span className="text-xs text-slate-400">{recentPayments.length} records</span>
            </div>
            <div className="divide-y divide-slate-100">
              {recentPayments.map((p) => (
                <div key={p.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div>
                    <div className="font-bold text-slate-900">
                      {p.tenant.fullName} • {formatINR(p.amountPaise)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatIndianDate(p.paymentDate)} • {p.method} • {p.status}
                    </div>
                  </div>
                  {p.receiptNumber && p.status === 'SUCCESS' ? (
                    <Link
                      href={`/portal/receipt/${p.id}`}
                      className="text-[11px] font-semibold text-blue-600 hover:underline bg-blue-50 px-2.5 py-1 rounded border border-blue-200"
                    >
                      {p.receiptNumber} ↗
                    </Link>
                  ) : (
                    <span className="text-[11px] text-rose-600 font-semibold">{p.status}</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Maintenance Requests from Tenant Portal */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Tenant Maintenance Requests</h3>
              <Link href="/portal" className="text-xs text-blue-600 hover:underline">
                Raise from Portal →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {maintenanceRequests.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No maintenance tickets yet. Submit one from the Tenant Mobile Portal!
                </div>
              ) : (
                maintenanceRequests.map((m) => (
                  <div key={m.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {m.ticketNumber}: {m.category} ({m.unit.unitNumber})
                      </div>
                      <div className="text-[11px] text-slate-500">{m.description}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                      {m.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Properties & Units Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {org.properties.map((prop) => (
            <div key={prop.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-bold text-slate-900">{prop.name}</h3>
                  <p className="text-xs text-slate-500">
                    {prop.address}, {prop.city}
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                  {prop.type}
                </span>
              </div>

              <div className="mt-4 space-y-2">
                <div className="text-xs font-semibold text-slate-400 uppercase">Units ({prop.units.length})</div>
                <div className="grid grid-cols-2 gap-2">
                  {prop.units.map((unit) => (
                    <div
                      key={unit.id}
                      className="p-2.5 rounded-lg border border-slate-100 bg-slate-50/50 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-800">{unit.unitNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          {unit.type || 'Standard'} • {formatINR(unit.defaultRentPaise)}
                        </div>
                      </div>
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          unit.status === 'OCCUPIED' ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                        title={unit.status}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

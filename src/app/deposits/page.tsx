import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function DepositsPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const deposits = await prisma.deposit.findMany({
    where: { organizationId: org.id },
    include: {
      tenant: true,
      lease: { include: { unit: { include: { property: true } } } },
      transactions: { orderBy: { transactionDate: 'desc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const totalHeld = deposits.reduce((acc, d) => acc + d.totalHeldPaise, 0n);
  const totalDeducted = deposits.reduce((acc, d) => acc + d.totalDeductedPaise, 0n);
  const totalRefunded = deposits.reduce((acc, d) => acc + d.totalRefundedPaise, 0n);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/deposits" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Security Deposits & Move-Out Settlement</h1>
            <p className="text-xs text-slate-500 mt-1">
              Track refundable deposits, add damage/unpaid rent deductions, and execute move-out settlements.
            </p>
          </div>
        </div>

        {query.updated === 'deduction' && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold">
            ✓ Deduction recorded and held deposit balance updated.
          </div>
        )}
        {query.updated === 'settled' && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ Move-out settlement finalized! Lease marked TERMINATED and Unit marked VACANT.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Currently Held</div>
            <div className="text-2xl font-bold text-blue-700 mt-1">{formatINR(totalHeld)}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Total Deductions</div>
            <div className="text-2xl font-bold text-amber-600 mt-1">{formatINR(totalDeducted)}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="text-xs font-semibold text-slate-500 uppercase">Total Refunded</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">{formatINR(totalRefunded)}</div>
          </div>
        </div>

        <div className="space-y-6">
          {deposits.map((dep) => (
            <div key={dep.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-slate-900">{dep.tenant.fullName}</h2>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      dep.status === 'SETTLED'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}>
                      {dep.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {dep.lease.unit.property.name} • {dep.lease.unit.unitNumber} • Lease {dep.lease.leaseNumber} ({dep.lease.status})
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Received</span>
                    <span className="font-bold text-slate-900">{formatINR(dep.totalReceivedPaise)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Deducted</span>
                    <span className="font-bold text-amber-600">{formatINR(dep.totalDeductedPaise)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Held / Refundable</span>
                    <span className="font-bold text-blue-700">{formatINR(dep.totalHeldPaise)}</span>
                  </div>
                  <Link
                    href={`/deposits/${dep.id}/settlement`}
                    className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold text-[11px]"
                  >
                    Settlement Statement ↗
                  </Link>
                </div>
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-bold uppercase text-slate-400 mb-2">Transaction Ledger</h3>
                  <div className="space-y-2">
                    {dep.transactions.map((tx) => (
                      <div key={tx.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex justify-between items-center text-xs">
                        <div>
                          <span className="font-semibold text-slate-800">{tx.type}</span>
                          <span className="text-slate-500 block text-[11px]">{tx.description} • {formatIndianDate(tx.transactionDate)}</span>
                        </div>
                        <span className={`font-bold ${
                          tx.type === 'COLLECTION' ? 'text-emerald-600' : tx.type === 'REFUND' ? 'text-blue-600' : 'text-rose-600'
                        }`}>
                          {tx.type === 'COLLECTION' ? '+' : '-'}{formatINR(tx.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {dep.status !== 'SETTLED' && (
                  <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <form action="/api/deposits/settle" method="POST" className="space-y-2.5">
                      <input type="hidden" name="depositId" value={dep.id} />
                      <input type="hidden" name="action" value="deduct" />
                      <input type="hidden" name="redirect_to" value="/deposits" />
                      <div className="text-xs font-bold text-slate-700">Add Deduction Entry</div>
                      <div className="grid grid-cols-2 gap-2">
                        <select name="type" className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white">
                          <option value="DAMAGE_DEDUCTION">Damage / Painting</option>
                          <option value="UNPAID_RENT_DEDUCTION">Unpaid Rent / Utility</option>
                        </select>
                        <input
                          type="number"
                          name="amountRupees"
                          min="1"
                          placeholder="Amount (₹)"
                          className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          required
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          name="description"
                          placeholder="Deduction reason (e.g. Wall repainting)"
                          className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          required
                        />
                        <button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer">
                          Deduct
                        </button>
                      </div>
                    </form>

                    <form action="/api/deposits/settle" method="POST" className="pt-3 border-t border-slate-200 flex items-center justify-between">
                      <input type="hidden" name="depositId" value={dep.id} />
                      <input type="hidden" name="action" value="settle" />
                      <input type="hidden" name="redirect_to" value="/deposits" />
                      <span className="text-[11px] text-slate-600">
                        Refunds <strong>{formatINR(dep.totalHeldPaise)}</strong> & marks unit Vacant
                      </span>
                      <button
                        type="submit"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg shadow-sm cursor-pointer"
                      >
                        Finalize Move-Out & Refund
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

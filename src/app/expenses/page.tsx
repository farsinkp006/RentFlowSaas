import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatINR, formatIndianDate } from '../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({
    where: { slug: 'greenview-properties' },
    include: { properties: { include: { units: true } } },
  });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const [expenses, invoices] = await Promise.all([
    prisma.expense.findMany({
      where: { organizationId: org.id },
      include: { property: true, unit: true },
      orderBy: { expenseDate: 'desc' },
    }),
    prisma.invoice.findMany({
      where: { organizationId: org.id },
      include: { lease: { include: { unit: true } } },
    }),
  ]);

  // Property-wise Net Income = Collected Rent - Expenses
  const propertyPnl = org.properties.map((prop) => {
    const collectedPaise = invoices
      .filter((inv) => inv.lease.unit.propertyId === prop.id)
      .reduce((acc, inv) => acc + inv.paidAmountPaise, 0n);

    const expensePaise = expenses
      .filter((exp) => exp.propertyId === prop.id)
      .reduce((acc, exp) => acc + exp.amountPaise, 0n);

    return {
      id: prop.id,
      name: prop.name,
      collectedPaise,
      expensePaise,
      netIncomePaise: collectedPaise - expensePaise,
    };
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/expenses" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Property Expenses & Net Income (P&L)</h1>
          <p className="text-xs text-slate-500 mt-1">
            Track repairs, taxes, salaries, and utilities to compute true net income per property.
          </p>
        </div>

        {query.added === 'true' && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ Expense recorded and property net income updated.
          </div>
        )}

        {/* Property P&L Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {propertyPnl.map((p) => (
            <div key={p.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <div className="font-bold text-slate-900">{p.name}</div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="bg-emerald-50 p-3 rounded-lg">
                  <span className="text-emerald-700 block text-[10px] font-semibold uppercase">Collected Rent</span>
                  <span className="text-base font-bold text-emerald-900">{formatINR(p.collectedPaise)}</span>
                </div>
                <div className="bg-rose-50 p-3 rounded-lg">
                  <span className="text-rose-700 block text-[10px] font-semibold uppercase">Expenses</span>
                  <span className="text-base font-bold text-rose-900">{formatINR(p.expensePaise)}</span>
                </div>
                <div className="bg-blue-50 p-3 rounded-lg">
                  <span className="text-blue-700 block text-[10px] font-semibold uppercase">Net Income</span>
                  <span className="text-base font-bold text-blue-900">{formatINR(p.netIncomePaise)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Add Expense Form */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm h-fit">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Record Expense</h2>
            <form action="/api/expenses" method="POST" className="space-y-3 text-xs">
              <input type="hidden" name="organizationId" value={org.id} />
              <input type="hidden" name="redirect_to" value="/expenses" />

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Property</label>
                <select name="propertyId" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white" required>
                  {org.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select name="category" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                    <option value="PLUMBING">Plumbing</option>
                    <option value="ELECTRICAL">Electrical</option>
                    <option value="PAINTING">Painting</option>
                    <option value="CIVIL_REPAIRS">Civil Repairs</option>
                    <option value="PROPERTY_TAX">Property Tax</option>
                    <option value="SALARY">Watchman / Salary</option>
                    <option value="CLEANING">Cleaning</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input type="number" name="amountRupees" min="1" step="0.01" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input type="date" name="expenseDate" defaultValue={new Date().toISOString().split('T')[0]} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vendor Name</label>
                  <input type="text" name="vendorName" placeholder="e.g. Suresh Electricals" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input type="text" name="notes" placeholder="Bill details or remarks" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
              </div>

              <label className="flex items-center gap-2 text-slate-700">
                <input type="checkbox" name="isRecurring" />
                <span>Recurring monthly expense</span>
              </label>

              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg cursor-pointer">
                + Save Expense
              </button>
            </form>
          </div>

          {/* Expense Ledger */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-bold text-slate-900 text-sm">Expense Register ({expenses.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-500 uppercase font-mono text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Property</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Vendor / Notes</th>
                    <th className="p-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        No expenses recorded yet. Add your first expense on the left.
                      </td>
                    </tr>
                  ) : (
                    expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="p-3 font-mono">{formatIndianDate(exp.expenseDate)}</td>
                        <td className="p-3 font-semibold text-slate-800">{exp.property.name}</td>
                        <td className="p-3"><span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-bold">{exp.category}</span></td>
                        <td className="p-3">{exp.vendorName || '-'} {exp.notes ? `• ${exp.notes}` : ''}</td>
                        <td className="p-3 text-right font-bold text-rose-700">{formatINR(exp.amountPaise)}</td>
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

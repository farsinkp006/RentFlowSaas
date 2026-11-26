import { prisma } from '../../../../lib/db/prisma';
import { formatINR, formatIndianDate } from '../../../../lib/formatters';
import { PrintButton } from '../../../../components/shared/PrintButton';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function DepositSettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const deposit = await prisma.deposit.findUnique({
    where: { id },
    include: {
      organization: true,
      tenant: true,
      lease: { include: { unit: { include: { property: true } } } },
      transactions: { orderBy: { transactionDate: 'asc' } },
    },
  });

  if (!deposit) notFound();

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      <div className="max-w-2xl w-full flex items-center justify-between mb-4 print:hidden">
        <Link href="/deposits" className="text-xs font-semibold text-slate-600 bg-white px-3 py-1.5 rounded-lg border border-slate-300">
          ← Back to Deposits
        </Link>
        <PrintButton />
      </div>

      <div className="max-w-2xl w-full bg-white border border-slate-300 rounded-xl p-8 shadow-md print:shadow-none print:border-none">
        <div className="border-b-2 border-slate-800 pb-4 text-center">
          <h1 className="text-xl font-bold uppercase text-slate-900">{deposit.organization.name}</h1>
          <p className="text-xs text-slate-500 mt-1">Security Deposit Final Settlement Statement</p>
        </div>

        <div className="my-5 grid grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
          <div>
            <span className="text-slate-400 block">Tenant</span>
            <strong className="text-slate-900">{deposit.tenant.fullName}</strong>
            <span className="block text-slate-500">{deposit.tenant.phone}</span>
          </div>
          <div className="text-right">
            <span className="text-slate-400 block">Unit & Lease</span>
            <strong className="text-slate-900">{deposit.lease.unit.unitNumber}, {deposit.lease.unit.property.name}</strong>
            <span className="block text-slate-500">Status: {deposit.status}</span>
          </div>
        </div>

        <table className="w-full text-xs text-left border-collapse my-4">
          <thead>
            <tr className="border-b border-slate-300 text-slate-500 uppercase text-[10px]">
              <th className="py-2">Date</th>
              <th className="py-2">Type</th>
              <th className="py-2">Description</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {deposit.transactions.map((tx) => (
              <tr key={tx.id}>
                <td className="py-2 font-mono">{formatIndianDate(tx.transactionDate)}</td>
                <td className="py-2 font-semibold">{tx.type}</td>
                <td className="py-2">{tx.description}</td>
                <td className="py-2 text-right font-mono font-bold">
                  {tx.type === 'COLLECTION' ? '+' : '-'}{formatINR(tx.amountPaise, true)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 pt-4 border-t-2 border-slate-800 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span>Total Security Deposit Received:</span>
            <strong className="font-mono">{formatINR(deposit.totalReceivedPaise, true)}</strong>
          </div>
          <div className="flex justify-between text-rose-700">
            <span>Less: Total Deductions:</span>
            <strong className="font-mono">-{formatINR(deposit.totalDeductedPaise, true)}</strong>
          </div>
          <div className="flex justify-between text-emerald-700">
            <span>Total Refunded:</span>
            <strong className="font-mono">{formatINR(deposit.totalRefundedPaise, true)}</strong>
          </div>
          <div className="flex justify-between text-sm font-bold pt-2 border-t border-slate-200">
            <span>Remaining Held / Refundable Balance:</span>
            <span className="font-mono">{formatINR(deposit.totalHeldPaise, true)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

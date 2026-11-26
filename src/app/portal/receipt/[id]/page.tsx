import { prisma } from '../../../../lib/db/prisma';
import { formatINR, formatIndianDate } from '../../../../lib/formatters';
import { PrintButton } from '../../../../components/shared/PrintButton';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ReceiptPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const payment = await prisma.payment.findUnique({
    where: { id },
    include: {
      organization: true,
      tenant: true,
      allocations: {
        include: {
          invoice: {
            include: {
              lease: { include: { unit: { include: { property: true } } } },
            },
          },
        },
      },
    },
  });

  if (!payment) {
    notFound();
  }

  const primaryAlloc = payment.allocations[0];
  const unit = primaryAlloc?.invoice.lease.unit;
  const property = unit?.property;

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      {/* Top Action Bar (hidden on print) */}
      <div className="max-w-2xl w-full flex items-center justify-between mb-4 print:hidden">
        <Link
          href="/portal"
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white px-3 py-1.5 rounded-lg border border-slate-300 shadow-sm"
        >
          ← Back to Portal
        </Link>
        <PrintButton />
      </div>

      {/* Official Indian Rent Receipt Card */}
      <div className="max-w-2xl w-full bg-white border border-slate-300 rounded-xl p-8 shadow-md print:shadow-none print:border-none print:p-0">
        {/* Header */}
        <div className="border-b-2 border-slate-800 pb-4 text-center">
          <h1 className="text-2xl font-bold uppercase tracking-wide text-slate-900">
            {payment.organization.name}
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {payment.organization.addressLine1}, {payment.organization.city}, {payment.organization.state} - {payment.organization.pincode}
          </p>
          <div className="flex justify-center gap-4 text-[11px] font-mono text-slate-500 mt-1">
            {payment.organization.gstin && <span>GSTIN: {payment.organization.gstin}</span>}
            {payment.organization.pan && <span>PAN: {payment.organization.pan}</span>}
          </div>
        </div>

        {/* Receipt Title & Number */}
        <div className="my-6 flex justify-between items-center bg-slate-50 p-3 rounded-lg border border-slate-200">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Receipt Number</span>
            <span className="text-lg font-bold font-mono text-slate-900">{payment.receiptNumber || 'REC-1001'}</span>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Date of Payment</span>
            <span className="text-sm font-semibold font-mono text-slate-900">{formatIndianDate(payment.paymentDate)}</span>
          </div>
        </div>

        {/* Body Statement */}
        <div className="space-y-4 text-sm text-slate-800 leading-relaxed">
          <p>
            Received with thanks from <strong className="underline text-slate-900">{payment.tenant.fullName}</strong> the sum of{' '}
            <strong className="text-lg text-emerald-700">{formatINR(payment.amountPaise, true)}</strong>.
          </p>

          <p>
            Towards rental payment for premises:{' '}
            <strong>
              {unit?.unitNumber || 'Unit'}, {property?.name || 'Property'}
            </strong>.
          </p>

          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs space-y-1 font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Mode:</span>
              <span className="font-bold text-slate-800">{payment.method}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Transaction Ref / UTR:</span>
              <span className="font-bold text-slate-800">{payment.utrOrReferenceNumber || 'N/A'}</span>
            </div>
            {primaryAlloc && (
              <div className="flex justify-between">
                <span className="text-slate-500">Settled Against Invoice:</span>
                <span className="font-bold text-slate-800">{primaryAlloc.invoice.invoiceNumber}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer & Signature */}
        <div className="mt-12 pt-6 border-t border-slate-200 flex justify-between items-end">
          <div className="text-[11px] text-slate-400">
            This is a computer-generated receipt valid under Indian IT Act.
          </div>
          <div className="text-center">
            <div className="h-10 border-b border-dashed border-slate-400 w-44 mx-auto mb-1"></div>
            <span className="text-xs font-semibold text-slate-700">Authorised Signatory</span>
            <span className="block text-[10px] text-slate-500">{payment.organization.name}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { prisma } from '../../../../lib/db/prisma';
import Link from 'next/link';
import { formatINR } from '../../../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function MockPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ linkId: string }>;
  searchParams: Promise<{ webhook?: string; receipt?: string }>;
}) {
  const { linkId } = await params;
  const query = await searchParams;

  const invoice = await prisma.invoice.findFirst({
    where: { paymentLinkId: linkId },
    include: {
      organization: true,
      tenant: true,
      lease: { include: { unit: { include: { property: true } } } },
      lineItems: true,
    },
  });

  if (!invoice) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow text-center">
          <h1 className="text-lg font-bold text-slate-900">Payment Link Not Found</h1>
          <p className="text-xs text-slate-500 mt-2">This payment link may be invalid or expired.</p>
          <Link href="/" className="inline-block mt-4 text-xs text-blue-600 hover:underline">
            ← Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const isPaid = invoice.balanceAmountPaise <= 0n || invoice.status === 'PAID';
  const amountRupees = (Number(invoice.balanceAmountPaise) / 100).toLocaleString('en-IN');
  const upiIntentString = `upi://pay?pa=${invoice.organization.upiId || 'greenview@icici'}&pn=${encodeURIComponent(invoice.organization.name)}&am=${Number(invoice.balanceAmountPaise) / 100}&cu=INR&tn=${encodeURIComponent(invoice.invoiceNumber)}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(upiIntentString)}`;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white text-center">
          <div className="inline-block bg-white/20 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider mb-2">
            Secure UPI Payment
          </div>
          <h1 className="text-xl font-bold">{invoice.organization.name}</h1>
          <p className="text-blue-100 text-sm mt-1">
            {invoice.lease.unit.property.name} - {invoice.lease.unit.unitNumber}
          </p>
        </div>

        {query.webhook === 'failed' && (
          <div className="m-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs text-center font-medium">
            ✕ Payment Failed (Simulated). Please try again.
          </div>
        )}

        {isPaid ? (
          <div className="p-8 text-center space-y-4">
            <div className="h-14 w-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center text-2xl mx-auto">
              ✓
            </div>
            <h2 className="text-xl font-bold text-slate-900">Invoice Paid!</h2>
            <p className="text-xs text-slate-500">
              Invoice <strong>{invoice.invoiceNumber}</strong> ({formatINR(invoice.totalAmountPaise)}) has been settled.
              {query.receipt && (
                <span className="block mt-1 font-mono text-emerald-700">Receipt No: {query.receipt}</span>
              )}
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                href={`/portal?tenantId=${invoice.tenantId}`}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-3 px-4 rounded-xl transition"
              >
                Return to Tenant Portal & View Receipt →
              </Link>
              <Link href="/" className="text-xs text-slate-500 hover:underline">
                Go to Owner Dashboard
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Amount Card */}
            <div className="p-6 text-center border-b border-slate-100">
              <span className="text-slate-500 text-sm font-medium">Amount Payable</span>
              <div className="text-4xl font-extrabold text-slate-900 mt-1">₹{amountRupees}</div>
              <p className="text-xs text-slate-400 mt-1">
                Invoice: {invoice.invoiceNumber} • Tenant: {invoice.tenant.fullName}
              </p>
            </div>

            {/* QR Code */}
            <div className="p-6 flex flex-col items-center">
              <div className="p-3 bg-white border-2 border-dashed border-slate-300 rounded-xl shadow-inner">
                <img src={qrCodeUrl} alt="UPI QR Code" className="w-48 h-48 rounded" />
              </div>
              <p className="text-xs text-slate-500 mt-3 text-center">
                Scan with Google Pay, PhonePe, Paytm, or BHIM
              </p>
              <div className="text-xs font-mono bg-slate-100 px-3 py-1 rounded-md text-slate-700 mt-2">
                UPI ID: {invoice.organization.upiId || 'greenview@icici'}
              </div>
            </div>

            {/* Simulator Action Buttons */}
            <div className="p-6 bg-slate-50 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider text-center">
                Developer Sandbox Actions
              </div>

              <form action="/api/webhooks/payment" method="POST">
                <input type="hidden" name="invoice_id" value={invoice.id} />
                <input type="hidden" name="payment_link_id" value={linkId} />
                <input type="hidden" name="amount_paise" value={invoice.balanceAmountPaise.toString()} />
                <input type="hidden" name="status" value="success" />
                <input type="hidden" name="redirect_to" value={`/dev/mock-pay/${linkId}`} />
                <button
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 px-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>✓ Simulate Successful UPI Payment</span>
                </button>
              </form>

              <form action="/api/webhooks/payment" method="POST">
                <input type="hidden" name="invoice_id" value={invoice.id} />
                <input type="hidden" name="payment_link_id" value={linkId} />
                <input type="hidden" name="amount_paise" value={invoice.balanceAmountPaise.toString()} />
                <input type="hidden" name="status" value="failed" />
                <input type="hidden" name="redirect_to" value={`/dev/mock-pay/${linkId}`} />
                <button
                  type="submit"
                  className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold py-2.5 px-4 rounded-xl transition-all text-xs cursor-pointer"
                >
                  ✕ Simulate Failed Payment
                </button>
              </form>

              <div className="flex items-center justify-between pt-2 text-xs">
                <Link href={`/portal?tenantId=${invoice.tenantId}`} className="text-slate-500 hover:underline">
                  ← Tenant Portal
                </Link>
                <Link href="/dev/simulator" className="text-blue-600 hover:underline">
                  Dev Simulator →
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

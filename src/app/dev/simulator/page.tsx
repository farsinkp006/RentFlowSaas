import { prisma } from '../../../lib/db/prisma';
import Link from 'next/link';
import { formatIndianDate, formatINR } from '../../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function DevSimulatorPage({
  searchParams,
}: {
  searchParams: Promise<{ webhook?: string; receipt?: string; invoice?: string; billing?: string; generated?: string; job?: string; status?: string }>;
}) {
  const query = await searchParams;

  const [org, logs, invoices, payments, webhookEvents] = await Promise.all([
    prisma.organization.findFirst({ where: { slug: 'greenview-properties' } }),
    prisma.notificationLog.findMany({
      orderBy: { sentAt: 'desc' },
      take: 25,
      include: { tenant: true },
    }),
    prisma.invoice.findMany({
      where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
      orderBy: { dueDate: 'asc' },
      include: { tenant: true, lease: { include: { unit: true } } },
    }),
    prisma.payment.findMany({
      orderBy: { paymentDate: 'desc' },
      take: 10,
      include: { tenant: true },
    }),
    prisma.webhookEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Navigation & Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-full font-mono uppercase tracking-wider">
                Dev Test Harness
              </span>
              <span className="text-xs text-slate-400 font-mono">Combined Phase 1 + Phase 2 Sandbox</span>
            </div>
            <h1 className="text-2xl font-bold text-white mt-1">RentFlow Message, Jobs & Webhook Simulator</h1>
            <p className="text-sm text-slate-400">
              Inspect mocked WhatsApp / SMS messages, trigger pg-boss background workers, and simulate payment webhooks.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/portal"
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              📱 Tenant Portal
            </Link>
            <Link
              href="/"
              className="bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold px-4 py-2 rounded-lg border border-slate-700 transition"
            >
              ← Owner Dashboard
            </Link>
          </div>
        </div>

        {/* Status Toast Banners */}
        {query.webhook === 'success' && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl text-xs font-semibold">
            ✓ Payment Webhook Processed! Invoice reconciled FIFO & Receipt generated: <strong>{query.receipt}</strong>. WhatsApp confirmation sent below.
          </div>
        )}
        {query.webhook === 'failed' && (
          <div className="bg-rose-500/15 border border-rose-500/40 text-rose-300 px-4 py-3 rounded-xl text-xs font-semibold">
            ✕ Simulated Failed Payment Webhook processed for Invoice <strong>{query.invoice}</strong>. Failure alert logged & sent to tenant.
          </div>
        )}
        {query.billing === 'done' && (
          <div className="bg-blue-500/15 border border-blue-500/40 text-blue-300 px-4 py-3 rounded-xl text-xs font-semibold">
            ⚡ Monthly Billing Run Completed: <strong>{query.generated}</strong> new invoice(s) generated idempotently.
          </div>
        )}
        {query.job && (
          <div className="bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 px-4 py-3 rounded-xl text-xs font-semibold">
            ⚙ Background Worker <strong>{query.job}</strong> executed successfully!
          </div>
        )}

        {/* Action Panel: Simulator Triggers */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Webhook Dispatcher */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-5 shadow-lg">
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
              Simulate Razorpay / UPI Webhook
            </h2>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Dispatch a simulated successful or failed gateway webhook for any outstanding due.
            </p>

            {invoices.length === 0 ? (
              <p className="text-xs text-slate-400 italic">All invoices are settled! Run the Billing Engine to generate new dues.</p>
            ) : (
              <div className="space-y-3">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-900/60 p-3 rounded-lg border border-slate-700/60"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-200">
                        {inv.invoiceNumber} — {inv.tenant.fullName}
                      </div>
                      <div className="text-xs text-slate-400">
                        Balance: <span className="text-amber-400 font-semibold">{formatINR(inv.balanceAmountPaise)}</span> ({inv.lease.unit.unitNumber})
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <form action="/api/webhooks/payment" method="POST">
                        <input type="hidden" name="invoice_id" value={inv.id} />
                        <input type="hidden" name="payment_link_id" value={inv.paymentLinkId || ''} />
                        <input type="hidden" name="amount_paise" value={inv.balanceAmountPaise.toString()} />
                        <input type="hidden" name="status" value="success" />
                        <input type="hidden" name="redirect_to" value="/dev/simulator" />
                        <button
                          type="submit"
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-2.5 py-1.5 rounded-md transition cursor-pointer"
                        >
                          ✓ Success
                        </button>
                      </form>

                      <form action="/api/webhooks/payment" method="POST">
                        <input type="hidden" name="invoice_id" value={inv.id} />
                        <input type="hidden" name="payment_link_id" value={inv.paymentLinkId || ''} />
                        <input type="hidden" name="amount_paise" value={inv.balanceAmountPaise.toString()} />
                        <input type="hidden" name="status" value="failed" />
                        <input type="hidden" name="redirect_to" value="/dev/simulator" />
                        <button
                          type="submit"
                          className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium px-2.5 py-1.5 rounded-md transition cursor-pointer"
                        >
                          ✕ Fail
                        </button>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Billing Engine & Phase 2 Workers */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-5 shadow-lg space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-blue-400"></span>
                Phase 1 & 2 Engine & Background Jobs
              </h2>
              <p className="text-xs text-slate-400 mt-1 mb-3">
                Run the idempotent billing engine or trigger Phase 2 scheduled workers directly.
              </p>

              {org && (
                <form action="/api/billing/generate" method="POST">
                  <input type="hidden" name="organizationId" value={org.id} />
                  <input type="hidden" name="redirect_to" value="/dev/simulator" />
                  <button
                    type="submit"
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-2.5 px-4 rounded-lg shadow transition cursor-pointer"
                  >
                    ⚡ Run Monthly Billing Engine (Generate Current Month Dues)
                  </button>
                </form>
              )}
              <p className="text-[11px] text-slate-400 mt-2">
                Protected by unique constraint <code className="text-blue-300">@@unique([leaseId, cycleStart, cycleEnd])</code>.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-700/70 space-y-2">
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                pg-boss Scheduled Workers (Manual Test Triggers)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <form action="/api/jobs/run" method="POST">
                  <input type="hidden" name="job" value="billing" />
                  <input type="hidden" name="redirect_to" value="/dev/simulator" />
                  <button
                    type="submit"
                    className="w-full bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-medium py-2 px-3 rounded-lg border border-slate-600 cursor-pointer"
                  >
                    📅 Daily Billing
                  </button>
                </form>

                <form action="/api/jobs/run" method="POST">
                  <input type="hidden" name="job" value="reminder" />
                  <input type="hidden" name="redirect_to" value="/dev/simulator" />
                  <button
                    type="submit"
                    className="w-full bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-medium py-2 px-3 rounded-lg border border-slate-600 cursor-pointer"
                  >
                    🔔 Reminders
                  </button>
                </form>

                <form action="/api/jobs/run" method="POST">
                  <input type="hidden" name="job" value="latefee" />
                  <input type="hidden" name="redirect_to" value="/dev/simulator" />
                  <button
                    type="submit"
                    className="w-full bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-medium py-2 px-3 rounded-lg border border-slate-600 cursor-pointer"
                  >
                    ⏰ Late Fees
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>

        {/* Message Log Table: "Sent" WhatsApp & SMS Messages */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl overflow-hidden shadow-lg">
          <div className="p-4 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-emerald-400 font-bold">💬</span>
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                Outbound Mock Notification Log ({logs.length} Messages)
              </h2>
            </div>
            <span className="text-xs text-slate-400">WhatsApp • SMS • OTP</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900/80 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-700">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Channel</th>
                  <th className="p-3">Recipient</th>
                  <th className="p-3">Message Body</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-slate-400">
                      No notifications logged yet. Trigger a reminder, invoice, or OTP to see messages appear here.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-700/30">
                      <td className="p-3 whitespace-nowrap text-slate-400 font-mono">
                        {log.sentAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            log.channel === 'WHATSAPP'
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              : 'bg-blue-950 text-blue-300'
                          }`}
                        >
                          {log.channel}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-200">
                        {log.recipient} {log.tenant ? `(${log.tenant.fullName})` : ''}
                      </td>
                      <td className="p-3 max-w-xl text-slate-100 font-sans">
                        {log.messageBody}
                      </td>
                      <td className="p-3">
                        <span className="bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded text-[10px] font-semibold">
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Grid: Payments & Webhook Events */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Payments Table */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl overflow-hidden shadow-lg">
            <div className="p-4 bg-slate-800 border-b border-slate-700">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                Recent Payments & Receipts ({payments.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900/80 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-700">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Receipt / Status</th>
                    <th className="p-3">Tenant</th>
                    <th className="p-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-700/30">
                      <td className="p-3 font-mono">{formatIndianDate(p.paymentDate)}</td>
                      <td className="p-3">
                        {p.status === 'SUCCESS' && p.receiptNumber ? (
                          <Link href={`/portal/receipt/${p.id}`} className="font-semibold text-emerald-400 hover:underline">
                            {p.receiptNumber} ↗
                          </Link>
                        ) : (
                          <span className="text-rose-400 font-semibold">{p.status}</span>
                        )}
                      </td>
                      <td className="p-3 text-slate-200">{p.tenant.fullName}</td>
                      <td className="p-3 text-right font-bold text-white">{formatINR(p.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Webhook Audit Log */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl overflow-hidden shadow-lg">
            <div className="p-4 bg-slate-800 border-b border-slate-700">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                Gateway Webhook Events ({webhookEvents.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900/80 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-700">
                  <tr>
                    <th className="p-3">Event ID</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {webhookEvents.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="p-4 text-center text-slate-400">
                        No webhook events dispatched yet.
                      </td>
                    </tr>
                  ) : (
                    webhookEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-700/30">
                        <td className="p-3 font-mono text-[11px]">{ev.eventId}</td>
                        <td className="p-3 font-mono text-[11px]">{ev.eventType}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            ev.status === 'PROCESSED' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                          }`}>
                            {ev.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

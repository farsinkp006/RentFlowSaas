import { prisma } from '../../lib/db/prisma';
import { cookies } from 'next/headers';
import { verifySession } from '../../lib/auth/session';
import { formatINR, formatIndianDate } from '../../lib/formatters';
import { LOCALE_LABELS, normalizeLocale, SupportedLocale, t } from '../../lib/i18n/translations';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function TenantPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tenantId?: string; lang?: string }>;
}) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('rentflow_session')?.value;
  const session = sessionToken ? await verifySession(sessionToken) : null;
  const query = await searchParams;

  let tenant = null;
  const includeRel = {
    organization: true,
    leaseTenants: {
      include: {
        lease: {
          include: {
            unit: { include: { property: true } },
            deposits: true,
          },
        },
      },
    },
  };

  if (query.tenantId) {
    tenant = await prisma.tenant.findUnique({
      where: { id: query.tenantId },
      include: includeRel,
    });
  } else if (session?.phone) {
    tenant = await prisma.tenant.findFirst({
      where: { phone: session.phone },
      include: includeRel,
    });
  }

  if (!tenant) {
    tenant = await prisma.tenant.findFirst({
      orderBy: { createdAt: 'asc' },
      include: includeRel,
    });
  }

  if (!tenant) {
    redirect('/portal/login');
  }

  const locale: SupportedLocale = normalizeLocale(query.lang || tenant.preferredLanguage);

  const allTenants = await prisma.tenant.findMany({
    where: { organizationId: tenant.organizationId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, fullName: true },
  });

  const primaryLease = tenant.leaseTenants[0]?.lease;

  const [invoices, payments, maintenanceRequests] = await Promise.all([
    prisma.invoice.findMany({
      where: { tenantId: tenant.id },
      orderBy: { dueDate: 'desc' },
      include: { lineItems: true },
    }),
    prisma.payment.findMany({
      where: { tenantId: tenant.id, status: 'SUCCESS' },
      orderBy: { paymentDate: 'desc' },
    }),
    prisma.maintenanceRequest.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);

  const activeInvoice = invoices.find((inv) => inv.balanceAmountPaise > 0n);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center">
      {/* Mobile-First Header */}
      <header className="w-full bg-slate-900 text-white p-4 shadow-md sticky top-0 z-20">
        <div className="max-w-md mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link href="/" className="h-8 w-8 bg-blue-600 rounded-lg flex items-center justify-center font-bold text-sm">
              RF
            </Link>
            <div>
              <div className="text-xs text-slate-400">{t(locale, 'portalTitle')}</div>
              <div className="text-sm font-bold text-white leading-tight">{tenant.fullName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="text-[11px] bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-md text-slate-300 border border-slate-700"
            >
              Owner View
            </Link>
            <Link
              href="/portal/login"
              className="text-[11px] bg-blue-600 hover:bg-blue-500 px-2.5 py-1 rounded-md text-white font-medium"
            >
              OTP Login
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-md w-full p-4 space-y-4 pb-12">
        {/* Language Switcher (i18n: English / Malayalam / Hindi) */}
        <div className="bg-white rounded-xl p-2 border border-slate-200 shadow-sm flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase text-slate-400 px-1.5">Language:</span>
          <div className="flex gap-1">
            {(Object.keys(LOCALE_LABELS) as SupportedLocale[]).map((loc) => (
              <Link
                key={loc}
                href={`/portal?tenantId=${tenant.id}&lang=${loc}`}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition ${
                  locale === loc
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {LOCALE_LABELS[loc]}
              </Link>
            ))}
          </div>
        </div>

        {/* Dev Tenant Switcher */}
        <div className="bg-white rounded-xl p-2.5 border border-slate-200 shadow-sm flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[10px] font-bold uppercase text-slate-400 px-1 whitespace-nowrap">Preview as:</span>
          {allTenants.map((item) => (
            <Link
              key={item.id}
              href={`/portal?tenantId=${item.id}&lang=${locale}`}
              className={`text-[11px] px-2.5 py-1 rounded-lg whitespace-nowrap font-medium transition ${
                item.id === tenant.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {item.fullName.split(' ')[0]}
            </Link>
          ))}
        </div>

        {/* Active Rent Due Card */}
        {activeInvoice ? (
          <div className="bg-gradient-to-br from-blue-700 to-indigo-800 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
            <div className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
              {t(locale, 'outstandingDue')} ({activeInvoice.invoiceNumber})
            </div>
            <div className="text-4xl font-extrabold mt-1 tracking-tight">
              {formatINR(activeInvoice.balanceAmountPaise)}
            </div>
            <div className="text-xs text-blue-100 mt-2 flex items-center justify-between">
              <span>{t(locale, 'dueLabel')}: {formatIndianDate(activeInvoice.dueDate)}</span>
              <span className="bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded text-[10px] font-bold uppercase">
                {activeInvoice.status}
              </span>
            </div>

            <div className="mt-5">
              {activeInvoice.paymentLinkId ? (
                <Link
                  href={`/dev/mock-pay/${activeInvoice.paymentLinkId}`}
                  className="w-full bg-white hover:bg-blue-50 text-blue-800 font-bold py-3.5 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm"
                >
                  <span>⚡ {t(locale, 'payNowUpi')}</span>
                </Link>
              ) : (
                <form action="/api/payments/generate-link" method="POST">
                  <input type="hidden" name="invoiceId" value={activeInvoice.id} />
                  <input type="hidden" name="redirect_to" value="checkout" />
                  <button
                    type="submit"
                    className="w-full bg-white hover:bg-blue-50 text-blue-800 font-bold py-3.5 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm cursor-pointer"
                  >
                    <span>⚡ {t(locale, 'payNowUpi')}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-emerald-800 text-white rounded-2xl p-6 shadow-md text-center">
            <div className="text-2xl">✓</div>
            <div className="text-lg font-bold mt-1">{t(locale, 'allCleared')}</div>
            <p className="text-xs text-emerald-200 mt-1">
              You have no pending invoices for this billing cycle. Thank you!
            </p>
          </div>
        )}

        {/* Virtual Account & AutoPay Badges */}
        {(tenant.virtualAccountNumber || primaryLease?.autopayMandateId) && (
          <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-sm space-y-2 text-xs">
            {tenant.virtualAccountNumber && (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">{t(locale, 'virtualAccount')}</div>
                <div className="font-mono font-bold text-slate-800">
                  A/C: {tenant.virtualAccountNumber} • IFSC: {tenant.virtualAccountIfsc}
                </div>
              </div>
            )}
            {primaryLease?.autopayMandateId && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-emerald-700 font-bold">✓ {t(locale, 'autopayActive')}</span>
                <span className="font-mono text-[10px] text-slate-500">{primaryLease.autopayMandateId}</span>
              </div>
            )}
          </div>
        )}

        {/* Lease & Unit Overview */}
        {primaryLease && (
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Premises & Lease Details
            </div>
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <div>
                <div className="text-sm font-bold text-slate-800">{primaryLease.unit.unitNumber}</div>
                <div className="text-xs text-slate-500">{primaryLease.unit.property.name}</div>
              </div>
              <span className="text-xs bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded">
                {primaryLease.unit.type}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">{t(locale, 'monthlyRent')}</span>
                <span className="font-bold text-slate-800">{formatINR(primaryLease.rentAmountPaise)}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">{t(locale, 'depositHeld')}</span>
                <span className="font-bold text-slate-800">{formatINR(primaryLease.securityDepositPaise)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Payment History & Receipts */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {t(locale, 'paymentHistory')}
            </h3>
            <span className="text-[11px] text-slate-400">{payments.length} Payments</span>
          </div>

          <div className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">No payment records found.</div>
            ) : (
              payments.map((p) => (
                <div key={p.id} className="p-3.5 flex items-center justify-between hover:bg-slate-50">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{formatINR(p.amountPaise)}</div>
                    <div className="text-[10px] text-slate-400">
                      {formatIndianDate(p.paymentDate)} • {p.method} • {p.receiptNumber}
                    </div>
                  </div>
                  <Link
                    href={`/portal/receipt/${p.id}`}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200"
                  >
                    {t(locale, 'viewReceipt')}
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Maintenance Request Quick Action */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            {t(locale, 'needMaintenance')}
          </div>
          <form action="/api/maintenance/create" method="POST" className="space-y-2">
            <input type="hidden" name="tenantId" value={tenant.id} />
            <input type="hidden" name="unitId" value={primaryLease?.unitId || ''} />
            <input type="hidden" name="organizationId" value={tenant.organizationId} />

            <select
              name="category"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs text-slate-800"
              required
            >
              <option value="Plumbing">Plumbing (Tap / Pipe Leak)</option>
              <option value="Electrical">Electrical (Switch / Wiring / Fan)</option>
              <option value="Appliance">Geyser / Water Heater</option>
              <option value="Civil">Civil / Carpentry Repair</option>
              <option value="Other">Other Issue</option>
            </select>

            <textarea
              name="description"
              placeholder="Describe the issue briefly..."
              rows={2}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
              required
            />

            <button
              type="submit"
              className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-2 px-3 rounded-lg transition cursor-pointer"
            >
              {t(locale, 'submitTicket')}
            </button>
          </form>

          {maintenanceRequests.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Your Recent Tickets</div>
              {maintenanceRequests.map((m) => (
                <div key={m.id} className="text-xs bg-slate-50 p-2 rounded-lg border border-slate-100 flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-slate-800">{m.ticketNumber}: {m.category}</span>
                    <p className="text-[11px] text-slate-500">{m.description}</p>
                  </div>
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                    {m.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

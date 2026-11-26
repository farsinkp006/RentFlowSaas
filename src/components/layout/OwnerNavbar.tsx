import Link from 'next/link';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard' },
  { href: '/deposits', label: 'Deposits' },
  { href: '/expenses', label: 'Expenses & P&L' },
  { href: '/maintenance', label: 'Maintenance' },
  { href: '/utilities', label: 'Utilities' },
  { href: '/documents', label: 'Documents' },
  { href: '/import', label: 'Bulk Import' },
  { href: '/staff', label: 'Staff & Audit' },
  { href: '/billing', label: 'Billing & AutoPay' },
  { href: '/admin', label: 'Super Admin' },
];

export function OwnerNavbar({
  orgName,
  gstin,
  activePath,
}: {
  orgName: string;
  gstin?: string | null;
  activePath: string;
}) {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-lg shadow-sm">
              RF
            </Link>
            <div>
              <span className="font-bold text-slate-900 text-lg tracking-tight">RentFlow</span>
              <span className="text-xs bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-full ml-2 border border-emerald-200">
                Full SaaS (Phases 1–4)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/login"
              className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-medium px-2.5 py-1.5 rounded-lg transition"
            >
              🔑 Login
            </Link>
            <Link
              href="/portal"
              className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 font-medium px-2.5 py-1.5 rounded-lg transition"
            >
              📱 Tenant Portal
            </Link>
            <Link
              href="/dev/simulator"
              className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-medium px-2.5 py-1.5 rounded-lg transition"
            >
              ⚡ Dev Simulator
            </Link>
            <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900">{orgName}</div>
              <div className="text-[11px] text-slate-500">GSTIN: {gstin || 'None'}</div>
            </div>
          </div>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto pb-2.5 -mb-px">
          {NAV_ITEMS.map((item) => {
            const isActive = activePath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg whitespace-nowrap transition ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

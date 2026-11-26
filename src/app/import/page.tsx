import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { CsvImportClient } from '../../components/imports/CsvImportClient';
import { formatIndianDate } from '../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function ImportPage() {
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const jobs = await prisma.importJob.findMany({
    where: { organizationId: org.id },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/import" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bulk CSV / Excel Migration</h1>
          <p className="text-xs text-slate-500 mt-1">
            Validate and import properties, units, rents, deposits, and active tenants in one batch.
          </p>
        </div>

        <CsvImportClient organizationId={org.id} />

        {jobs.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-sm">Recent Import Jobs</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {jobs.map((j) => (
                <div key={j.id} className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{j.status}</span>
                    <span className="text-slate-500 ml-2">
                      {j.successfulRows} / {j.totalRows} rows imported • {formatIndianDate(j.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

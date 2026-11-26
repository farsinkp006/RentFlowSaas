import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { formatIndianDate } from '../../lib/formatters';
import { renderAgreementTemplate } from '../../modules/agreements/agreement.service';

export const dynamic = 'force-dynamic';

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string; leaseId?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const [documents, tenants, templates, leases] = await Promise.all([
    prisma.document.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.tenant.findMany({ where: { organizationId: org.id } }),
    prisma.agreementTemplate.findMany({ where: { organizationId: org.id }, orderBy: { version: 'desc' } }),
    prisma.lease.findMany({
      where: { organizationId: org.id },
      include: {
        unit: { include: { property: true } },
        tenants: { where: { isPrimaryPayer: true }, include: { tenant: true } },
      },
    }),
  ]);

  const selectedLease = leases.find((l) => l.id === query.leaseId) || leases[0];
  const defaultTemplate = templates[0];
  const primaryTenant = selectedLease?.tenants[0]?.tenant;

  const renderedAgreement =
    defaultTemplate && selectedLease && primaryTenant
      ? renderAgreementTemplate(defaultTemplate.content, {
          landlord_name: org.name,
          tenant_name: primaryTenant.fullName,
          permanent_address: primaryTenant.permanentAddress || 'Kerala, India',
          property_address: `${selectedLease.unit.property.address}, ${selectedLease.unit.property.city}`,
          unit_number: selectedLease.unit.unitNumber,
          rent_amount_figures: (Number(selectedLease.rentAmountPaise) / 100).toLocaleString('en-IN'),
          rent_amount_words: 'Rupees',
          security_deposit_figures: (Number(selectedLease.securityDepositPaise) / 100).toLocaleString('en-IN'),
          lease_start_date: formatIndianDate(selectedLease.startDate),
          lease_end_date: formatIndianDate(selectedLease.endDate),
          billing_day: `${selectedLease.billingDay}th`,
          notice_period_days: selectedLease.noticePeriodDays,
          escalation_percentage: String(selectedLease.escalationPercentage),
          witness_1_name: 'Witness 1 (Name & Sign)',
          witness_2_name: 'Witness 2 (Name & Sign)',
        })
      : '';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/documents" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Document Vault & Rental Agreements</h1>
          <p className="text-xs text-slate-500 mt-1">
            Securely archive KYC ID proofs, police verification, and generate 11-month Kerala rental agreements.
          </p>
        </div>

        {query.added === 'true' && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ Document saved to vault!
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Add Document Form */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm h-fit">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Add Vault Record</h2>
            <form action="/api/documents" method="POST" className="space-y-3 text-xs">
              <input type="hidden" name="organizationId" value={org.id} />
              <input type="hidden" name="entityType" value="TENANT" />
              <input type="hidden" name="redirect_to" value="/documents" />

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tenant</label>
                <select name="entityId" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white" required>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.fullName} ({t.idProofNumberMasked || t.phone})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Document Type</label>
                <select name="documentType" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                  <option value="AGREEMENT">Signed Rental Agreement</option>
                  <option value="ID_PROOF">Aadhaar / PAN / Passport</option>
                  <option value="POLICE_VERIFICATION">Police Verification</option>
                  <option value="OTHER">Other Document</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Title</label>
                <input type="text" name="title" placeholder="e.g. Signed 11-Month Agreement 2026" className="w-full border border-slate-300 rounded-lg px-3 py-2" required />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">S3 / Document URL</label>
                <input type="text" name="fileUrl" defaultValue="https://s3.ap-south-1.amazonaws.com/rentflow-documents/sample-kyc.pdf" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expiry Date (Optional)</label>
                <input type="date" name="expiresAt" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
              </div>

              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg cursor-pointer">
                + Add to Vault
              </button>
            </form>
          </div>

          {/* Vault List & Agreement Preview */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h2 className="font-bold text-slate-900 text-sm">Stored Documents ({documents.length})</h2>
              </div>
              <div className="divide-y divide-slate-100">
                {documents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No documents uploaded yet. Add an agreement or KYC proof on the left.
                  </div>
                ) : (
                  documents.map((doc) => (
                    <div key={doc.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{doc.title}</span>
                          {doc.esignStatus && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              doc.esignStatus === 'SIGNED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              eSign: {doc.esignStatus}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {doc.documentType} • Added {formatIndianDate(doc.createdAt)}
                          {doc.expiresAt ? ` • Expires: ${formatIndianDate(doc.expiresAt)}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {!doc.esignStatus && (
                          <form action="/api/esign" method="POST">
                            <input type="hidden" name="documentId" value={doc.id} />
                            <input type="hidden" name="action" value="send" />
                            <button type="submit" className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded font-semibold text-[11px] cursor-pointer">
                              ✍ Send eSign
                            </button>
                          </form>
                        )}
                        {doc.esignStatus === 'SENT' && (
                          <form action="/api/esign" method="POST">
                            <input type="hidden" name="documentId" value={doc.id} />
                            <input type="hidden" name="action" value="complete" />
                            <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded font-semibold text-[11px] cursor-pointer">
                              ✓ Mark Signed
                            </button>
                          </form>
                        )}
                        <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="text-blue-600 font-semibold hover:underline">
                          Open File ↗
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {defaultTemplate && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="font-bold text-slate-900 text-sm">
                      {defaultTemplate.name} (v{defaultTemplate.version})
                    </h2>
                    <p className="text-[11px] text-slate-500">Live variable preview for {primaryTenant?.fullName}</p>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {leases.map((l) => (
                      <a
                        key={l.id}
                        href={`/documents?leaseId=${l.id}`}
                        className={`text-[11px] px-2.5 py-1 rounded-md border ${
                          l.id === selectedLease?.id
                            ? 'bg-blue-600 text-white border-blue-600 font-bold'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {l.unit.unitNumber}
                      </a>
                    ))}
                  </div>
                </div>

                {defaultTemplate.isLawyerReviewedNotice && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                    ⚖️ <strong>Legal Notice:</strong> Have this generated agreement reviewed by a qualified advocate before execution and stamp duty payment.
                  </div>
                )}

                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200 leading-relaxed">
                  {renderedAgreement}
                </pre>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

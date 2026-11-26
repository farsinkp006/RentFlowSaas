import { prisma } from '../../lib/db/prisma';
import { OwnerNavbar } from '../../components/layout/OwnerNavbar';
import { ALL_PERMISSIONS, resolvePermissions } from '../../lib/rbac/permissions';
import { formatIndianDate } from '../../lib/formatters';

export const dynamic = 'force-dynamic';

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ invited?: string; updated?: string }>;
}) {
  const query = await searchParams;
  const org = await prisma.organization.findFirst({ where: { slug: 'greenview-properties' } });
  if (!org) return <div className="p-8 text-sm">Organization not found.</div>;

  const [members, auditLogs] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId: org.id },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.auditLog.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
  ]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OwnerNavbar orgName={org.name} gstin={org.gstin} activePath="/staff" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff Roles, Permissions & Audit Log</h1>
          <p className="text-xs text-slate-500 mt-1">
            Invite managers or staff with granular RBAC controls and review organization audit trails.
          </p>
        </div>

        {(query.invited || query.updated) && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">
            ✓ {query.invited ? 'Staff member invited & added!' : 'Permissions matrix updated!'}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Invite Staff Form */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm h-fit">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Invite Team Member</h2>
            <form action="/api/staff" method="POST" className="space-y-3 text-xs">
              <input type="hidden" name="organizationId" value={org.id} />
              <input type="hidden" name="action" value="invite" />
              <input type="hidden" name="redirect_to" value="/staff" />

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
                <input type="text" name="name" placeholder="e.g. Kiran Nair" className="w-full border border-slate-300 rounded-lg px-3 py-2" required />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                <input type="tel" name="phone" placeholder="+919876500001" className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono" required />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Role</label>
                <select name="role" className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                  <option value="MANAGER">Manager (Full Ops, No Staff/Delete)</option>
                  <option value="STAFF">Collection Staff (Payments & Tickets Only)</option>
                </select>
              </div>

              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-lg cursor-pointer">
                + Invite Member
              </button>
            </form>
          </div>

          {/* Permission Matrix */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h2 className="font-bold text-slate-900 text-sm">Team & Permission Matrix ({members.length})</h2>
              </div>

              <div className="divide-y divide-slate-100">
                {members.map((m) => {
                  const effective = resolvePermissions(m.role, m.customPermissions as Record<string, boolean> | null);
                  const isLocked = m.role === 'OWNER';

                  return (
                    <form key={m.id} action="/api/staff" method="POST" className="p-4 space-y-3">
                      <input type="hidden" name="organizationId" value={org.id} />
                      <input type="hidden" name="action" value="update_permissions" />
                      <input type="hidden" name="memberId" value={m.id} />
                      <input type="hidden" name="redirect_to" value="/staff" />

                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-900 text-sm">{m.user.name}</span>
                          <span className="text-xs text-slate-500 ml-2 font-mono">{m.user.phone}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                            {m.role}
                          </span>
                          {!isLocked && (
                            <button type="submit" className="bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold px-3 py-1 rounded-lg cursor-pointer">
                              Save Matrix
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        {ALL_PERMISSIONS.map((perm) => (
                          <label
                            key={perm.key}
                            className={`flex items-center gap-1.5 p-2 rounded-lg border ${
                              effective[perm.key] ? 'bg-emerald-50/50 border-emerald-200 text-slate-800' : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                            title={perm.description}
                          >
                            <input
                              type="checkbox"
                              name={`perm_${perm.key}`}
                              defaultChecked={effective[perm.key]}
                              disabled={isLocked}
                            />
                            <span className="truncate font-medium">{perm.label}</span>
                          </label>
                        ))}
                      </div>
                    </form>
                  );
                })}
              </div>
            </div>

            {/* Activity Audit Log */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h2 className="font-bold text-slate-900 text-sm">Organization Audit Trail</h2>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {auditLogs.length === 0 ? (
                  <div className="p-6 text-center text-slate-400">
                    No audit entries logged yet. Perform any Phase 3 action (deduction, expense, staff invite) to inspect logs here.
                  </div>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="p-3 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-800">{log.action}</span>
                        <span className="mx-1.5 text-slate-400">•</span>
                        <span className="font-mono text-blue-700">{log.entityType}</span>
                        <span className="text-slate-500 ml-2">{log.reason || JSON.stringify(log.newValues)}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">{formatIndianDate(log.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

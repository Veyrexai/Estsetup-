import React, { useState } from 'react';
import { Shield, Trash2, X } from 'lucide-react';
import type { MemberRole, Organization, OrganizationMember } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';

interface TeamViewProps {
  organization: Organization;
  members: OrganizationMember[];
  openAddSignal: number;
  onAddMember: (payload: { displayName: string; email: string; role: MemberRole }) => Promise<void>;
  onUpdateMemberRole: (id: string, role: MemberRole, status?: OrganizationMember['status']) => Promise<void>;
  onRemoveMember: (id: string) => Promise<void>;
}

const ROLE_PERMISSIONS: Array<{ role: MemberRole; label: string; scope: string }> = [
  {
    role: 'owner',
    label: 'Owner',
    scope: 'Full control over billing, team RBAC, portfolio, financials, Website Bot, and audit logs.',
  },
  {
    role: 'admin',
    label: 'Admin',
    scope: 'Manage properties, leads, transactions, AI Business Manager, and Website Bot settings.',
  },
  {
    role: 'agent',
    label: 'Agent',
    scope: 'Manage assigned leads, viewings, and listing updates; cannot modify billing or remove members.',
  },
];

export const TeamView: React.FC<TeamViewProps> = ({
  organization,
  members,
  openAddSignal,
  onAddMember,
  onUpdateMemberRole,
  onRemoveMember,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('agent');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const lastSignalRef = React.useRef(openAddSignal);
  React.useEffect(() => {
    if (openAddSignal !== lastSignalRef.current) {
      lastSignalRef.current = openAddSignal;
      setModalOpen(true);
      setError('');
    }
  });

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim() || !email.trim()) {
      setError('Name and email address are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onAddMember({ displayName, email, role });
      setModalOpen(false);
      setDisplayName('');
      setEmail('');
      setRole('agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to invite member.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl animate-panel-in">
      <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-[#111318]">{organization.businessName}</h2>
          <p className="text-xs text-[#6E7785]">
            Organization ID: <span className="font-mono text-[#111318]">{organization.id}</span> · Multi-tenant isolated workspace
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#0F766E] font-medium">
          <Shield className="w-4 h-4" aria-hidden="true" />
          <span>Role-based access enforced</span>
        </div>
      </section>

      <section className="bg-white border border-[#E4E7EB] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785]">
              <th className="py-3 px-4">Member</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Added</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F3F5] text-sm">
            {members.map((m) => (
              <tr key={m.id} className="hover:bg-[#F8F9FA]">
                <td className="py-3.5 px-4">
                  <div className="font-medium text-[#111318]">{m.displayName}</div>
                  <div className="text-xs text-[#6E7785]">{m.email}</div>
                </td>
                <td className="py-3.5 px-4">
                  {m.role === 'owner' ? (
                    <span className="text-xs font-semibold text-[#111318]">Owner</span>
                  ) : (
                    <select
                      aria-label={`Role for ${m.displayName}`}
                      value={m.role}
                      onChange={(e) => onUpdateMemberRole(m.id, e.target.value as MemberRole)}
                      className="text-xs bg-white border border-[#D1D5DB] rounded-md px-2 py-1 cursor-pointer"
                    >
                      <option value="admin">Admin</option>
                      <option value="agent">Agent</option>
                    </select>
                  )}
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <span
                    className={
                      m.status === 'active'
                        ? 'text-[#0F766E] font-medium'
                        : m.status === 'suspended'
                          ? 'text-[#B91C1C] font-medium'
                          : 'text-[#B45309] font-medium'
                    }
                  >
                    {m.status === 'active' ? 'Active' : m.status === 'suspended' ? 'Suspended' : 'Invited'}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">{formatRelativeDate(m.createdAt)}</td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  {m.role !== 'owner' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMemberRole(m.id, m.role, m.status === 'suspended' ? 'active' : 'suspended')
                        }
                        className="text-xs text-[#4E5663] hover:text-[#111318] mr-3 cursor-pointer"
                      >
                        {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMember(m.id)}
                        aria-label={`Remove ${m.displayName}`}
                        className="p-1.5 text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {ROLE_PERMISSIONS.map((rp) => (
          <div key={rp.role} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-1.5">
            <h3 className="text-sm font-semibold text-[#111318]">{rp.label}</h3>
            <p className="text-xs text-[#6E7785] leading-relaxed">{rp.scope}</p>
          </div>
        ))}
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Invite team member"
        >
          <form
            onSubmit={handleInvite}
            className="w-full max-w-md bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4 shadow-2xl animate-panel-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#111318]">Invite team member</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close invite modal"
                className="p-1.5 text-[#6E7785] hover:text-[#111318] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg p-3">
                {error}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label htmlFor="mem-name" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Full name
                </label>
                <input
                  id="mem-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mem-email" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Email address
                </label>
                <input
                  id="mem-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mem-role" className="block text-xs font-medium text-[#4E5663] mb-1">
                  Role
                </label>
                <select
                  id="mem-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as MemberRole)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
                >
                  <option value="admin">Admin</option>
                  <option value="agent">Agent</option>
                </select>
              </div>
            </div>

            <p className="text-[11px] text-[#6E7785]">
              Note: Email invitation delivery requires configuring your transactional email provider. Invites are persisted in the organization directory.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F3F5]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Adding...' : 'Add member'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

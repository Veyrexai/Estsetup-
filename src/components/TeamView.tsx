import React, { useState } from 'react';
import { Shield, Trash2, UserPlus } from 'lucide-react';
import type { MemberRole, Organization, OrganizationMember } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  FieldLabel,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusTag,
} from './ui';

interface TeamViewProps {
  organization: Organization;
  members: OrganizationMember[];
  openAddSignal: number;
  onAddMember: (payload: { displayName: string; email: string; role: MemberRole }) => Promise<void>;
  onUpdateMemberRole: (
    id: string,
    role: MemberRole,
    status?: OrganizationMember['status']
  ) => Promise<void>;
  onRemoveMember: (id: string) => Promise<void>;
}

const ROLE_PERMISSIONS: Array<{ role: MemberRole; label: string; scope: string }> = [
  {
    role: 'owner',
    label: 'Owner',
    scope:
      'Full control over billing, team RBAC, portfolio, financials, Website Bot, and audit logs.',
  },
  {
    role: 'admin',
    label: 'Admin',
    scope:
      'Manage properties, leads, transactions, AI Business Manager, and Website Bot settings.',
  },
  {
    role: 'agent',
    label: 'Agent',
    scope:
      'Manage assigned leads, viewings, and listing updates; cannot modify billing or remove members.',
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
  const [confirmRemove, setConfirmRemove] = useState<OrganizationMember | null>(null);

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
      <PageHeader
        eyebrow="Organization"
        title="Team"
        description={`Role-based access control for ${organization.businessName} (${organization.id}).`}
        actions={
          <Button
            variant="primary"
            leadingIcon={<UserPlus className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => {
              setError('');
              setModalOpen(true);
            }}
          >
            Invite member
          </Button>
        }
      />

      <Card padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-[#111318]">{organization.businessName}</div>
          <p className="text-xs text-[#6E7785]">
            Organization ID: <span className="font-mono text-[#111318]">{organization.id}</span> ·
            Multi-tenant isolated workspace
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#0F766E] font-medium shrink-0">
          <Shield className="w-4 h-4" aria-hidden="true" />
          <span>Role-based access enforced</span>
        </div>
      </Card>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {members.map((m) => (
          <Card key={m.id} padding="md" className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#111318] truncate">
                  {m.displayName}
                </div>
                <div className="text-xs text-[#6E7785] truncate">{m.email}</div>
              </div>
              <StatusTag
                tone={
                  m.status === 'active'
                    ? 'success'
                    : m.status === 'suspended'
                      ? 'danger'
                      : 'warning'
                }
              >
                {m.status === 'active' ? 'Active' : m.status === 'suspended' ? 'Suspended' : 'Invited'}
              </StatusTag>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F3F5] text-xs">
              {m.role === 'owner' ? (
                <span className="font-semibold text-[#111318]">Owner</span>
              ) : (
                <Select
                  aria-label={`Role for ${m.displayName}`}
                  value={m.role}
                  onChange={(e) => onUpdateMemberRole(m.id, e.target.value as MemberRole)}
                  className="w-auto h-8 text-xs"
                >
                  <option value="admin">Admin</option>
                  <option value="agent">Agent</option>
                </Select>
              )}
              {m.role !== 'owner' && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onUpdateMemberRole(
                        m.id,
                        m.role,
                        m.status === 'suspended' ? 'active' : 'suspended'
                      )
                    }
                  >
                    {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(m)}
                    aria-label={`Remove ${m.displayName}`}
                    className="p-2 text-[#6E7785] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Desktop Table */}
      <Card padding="none" className="hidden md:block overflow-x-auto">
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
                    <Select
                      aria-label={`Role for ${m.displayName}`}
                      value={m.role}
                      onChange={(e) => onUpdateMemberRole(m.id, e.target.value as MemberRole)}
                      className="w-auto h-8 text-xs px-2 py-1"
                    >
                      <option value="admin">Admin</option>
                      <option value="agent">Agent</option>
                    </Select>
                  )}
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <StatusTag
                    tone={
                      m.status === 'active'
                        ? 'success'
                        : m.status === 'suspended'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {m.status === 'active'
                      ? 'Active'
                      : m.status === 'suspended'
                        ? 'Suspended'
                        : 'Invited'}
                  </StatusTag>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">
                  {formatRelativeDate(m.createdAt)}
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  {m.role !== 'owner' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMemberRole(
                            m.id,
                            m.role,
                            m.status === 'suspended' ? 'active' : 'suspended'
                          )
                        }
                        className="text-xs text-[#4E5663] hover:text-[#111318] mr-3 cursor-pointer"
                      >
                        {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(m)}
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
      </Card>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {ROLE_PERMISSIONS.map((rp) => (
          <Card key={rp.role} padding="md" className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#111318]">{rp.label}</h2>
            <p className="text-xs text-[#6E7785] leading-relaxed">{rp.scope}</p>
          </Card>
        ))}
      </section>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onCancel={() => setConfirmRemove(null)}
        onConfirm={async () => {
          if (!confirmRemove) return;
          const id = confirmRemove.id;
          setConfirmRemove(null);
          await onRemoveMember(id);
        }}
        title="Remove team member?"
        description={
          confirmRemove
            ? `Remove ${confirmRemove.displayName} (${confirmRemove.email}) from ${organization.businessName}? Their workspace access will be revoked immediately.`
            : ''
        }
        confirmLabel="Remove member"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Invite team member"
        subtitle="Add an administrator or real estate agent to this organization."
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="invite-member-form" variant="primary" disabled={saving}>
              {saving ? 'Adding...' : 'Add member'}
            </Button>
          </>
        }
      >
        <form id="invite-member-form" onSubmit={handleInvite} className="space-y-4">
          {error && <ErrorBanner message={error} />}

          <div>
            <FieldLabel htmlFor="mem-name">Full name</FieldLabel>
            <Input
              id="mem-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="mem-email">Email address</FieldLabel>
            <Input
              id="mem-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="mem-role">Role</FieldLabel>
            <Select
              id="mem-role"
              value={role}
              onChange={(e) => setRole(e.target.value as MemberRole)}
            >
              <option value="admin">Admin</option>
              <option value="agent">Agent</option>
            </Select>
          </div>

          <p className="text-[11px] text-[#6E7785] leading-relaxed">
            Email invitation delivery uses your configured transactional provider. Records save immediately to the organization directory.
          </p>
        </form>
      </Modal>
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { Crown, X, Check, Building2, Settings, Trash2 } from 'lucide-react';
import { organizationsApi } from '@/core/lib/auth/organizations';
import { billingApi } from '@/core/lib/billing/billing';
import { useAuth } from '@/core/components/context/AuthContext';
import { useModal } from '@/core/components/context/ModalContext';
import { PricingStatus, usePricingDisplay } from '@/core/components/context/PricingContext';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import type { Organization, OrganizationMember } from '@/types/models';

/** Badge styling for a member's invitation status. */
function memberStatusClass(status: string | undefined): string {
  if (status === 'active') return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
  if (status === 'revoked') return 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900';
  return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
}

export default function TeamWorkspaceManager() {
  const { user, refreshProfile } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const { t, prices, ready } = usePricingDisplay();
  const { EXTRA_SEAT_MONTHLY_PRICE, PRO_MONTHLY_PRICE } = prices;
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrg, setActiveOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create Org Modal / Form
  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);

  // Invite Member Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('estimator');
  const [inviting, setInviting] = useState(false);

  // Seat Management Modal / State
  const [seatModalOpen, setSeatModalOpen] = useState(false);
  const [targetAddSeats, setTargetAddSeats] = useState(0);
  const [updatingSeats, setUpdatingSeats] = useState(false);
  const [busyMemberAction, setBusyMemberAction] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const guard = useSingleFlight();
  const tier = user?.subscription_tier || 'free';
  let baseSeats = 1;
  if (tier === 'enterprise') baseSeats = 8;
  else if (tier === 'pro') baseSeats = 3;
  const currentAddSeats = user?.additional_seats || 0;

  const hasActiveTeamPlan = user?.subscription_status === 'active'
    && ['pro', 'enterprise', 'team'].includes(user?.subscription_tier ?? '');
  const canCreateOrganization =
    user?.role === 'admin' ||
    user?.role === 'payment_exempt' ||
    user?.has_unlimited_bypass === true ||
    hasActiveTeamPlan;

  const canManageSeats = canCreateOrganization;

  useEffect(() => {
    void loadOrganizations();
  }, []);

  /** Reload the workspace list and show `preferredOrgId` (falls back to the first workspace). */
  const loadOrganizations = async (preferredOrgId: string | null = null) => {
    try {
      setError('');
      const list = await organizationsApi.list();
      setOrganizations(list);
      if (list.length > 0) {
        const target = list.some((org: Organization) => org.id === preferredOrgId) ? preferredOrgId : list[0].id;
        await selectOrganization(target);
      } else {
        setActiveOrg(null);
        setMembers([]);
        setMyRole(null);
      }
    } catch (err) {
      setError((err as Error).message || t('core.teamWorkspaceManager.failedLoadWorkspaces'));
    }
  };

  const selectOrganization = async (orgId: string) => {
    try {
      const data = await organizationsApi.get(orgId);
      setActiveOrg(data.organization);
      setMembers(data.members || []);
      setMyRole(data.myRole || null);
    } catch (err) {
      setError((err as Error).message || t('core.teamWorkspaceManager.failedFetchDetails'));
    }
  };

  const handleCreateOrg = guard('create-org', async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;

    setCreatingOrg(true);
    setError('');
    setSuccessMsg('');

    try {
      const newOrg = await organizationsApi.create({ name: newOrgName.trim() });
      setNewOrgName('');
      setSuccessMsg(t('core.teamWorkspaceManager.createdOrgSuccess', { name: newOrg.name }));
      await loadOrganizations(newOrg.id);
    } catch (err) {
      setError((err as Error).message || t('core.teamWorkspaceManager.failedCreateWorkspace'));
    } finally {
      setCreatingOrg(false);
    }
  });

  const handleInviteMember = guard('invite-member', async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !inviteEmail.trim()) return;

    setInviting(true);
    setError('');
    setSuccessMsg('');

    try {
      await organizationsApi.inviteMember(activeOrg.id, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      setSuccessMsg(t('core.teamWorkspaceManager.inviteSentSuccess', { email: inviteEmail }));
      await selectOrganization(activeOrg.id);
    } catch (err) {
      setError((err as Error).message || t('core.teamWorkspaceManager.failedInviteMember'));
    } finally {
      setInviting(false);
    }
  });

  const handleResendInvite = guard<[string, string], void>((memberId) => `resend:${memberId}`, async (memberId, targetEmail) => {
    if (!activeOrg) return;
    setBusyMemberAction(`resend:${memberId}`);
    try {
      const res = await organizationsApi.resendInvite(activeOrg.id, memberId);
      await showAlert({
        title: t('core.teamWorkspaceManager.inviteResentTitle'),
        message: res.message || t('core.teamWorkspaceManager.inviteResentMessage', { email: targetEmail }),
        variant: 'success',
      });
      await selectOrganization(activeOrg.id);
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.resendFailedTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.resendFailedMessage'),
        variant: 'error',
      });
    } finally {
      setBusyMemberAction(null);
    }
  });

  const handleRevokeInvite = guard((memberId: string) => `revoke:${memberId}`, async (memberId: string) => {
    if (!activeOrg) return;
    const confirmed = await showConfirm({
      title: t('core.teamWorkspaceManager.revokeInviteTitle'),
      message: t('core.teamWorkspaceManager.revokeInviteMessage'),
      confirmText: t('core.teamWorkspaceManager.revokeInviteButton'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    setBusyMemberAction(`revoke:${memberId}`);
    try {
      await organizationsApi.revokeInvite(activeOrg.id, memberId);
      setSuccessMsg(t('core.teamWorkspaceManager.inviteRevoked'));
      await selectOrganization(activeOrg.id);
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.revokeErrorTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.revokeErrorMessage'),
        variant: 'error',
      });
    } finally {
      setBusyMemberAction(null);
    }
  });

  const handleCopyInviteLink = async (rawToken: string) => {
    if (!rawToken) return;
    const link = `${window.location.origin}/accept-invite?token=${rawToken}`;
    try {
      await navigator.clipboard.writeText(link);
      await showAlert({
        title: t('core.teamWorkspaceManager.linkCopiedTitle'),
        message: t('core.teamWorkspaceManager.linkCopiedMessage'),
        variant: 'success',
      });
    } catch (err) {
      console.warn('Could not copy the workspace link:', (err as Error).message);
      await showAlert({
        title: t('core.teamWorkspaceManager.copyFailedTitle'),
        message: link,
        variant: 'info',
      });
    }
  };

  const handleOpenSeatModal = () => {
    setTargetAddSeats(currentAddSeats);
    setSeatModalOpen(true);
  };

  const handleSaveSeats = guard('save-seats', async () => {
    setUpdatingSeats(true);
    try {
      const res = await billingApi.updateSeats(targetAddSeats, activeOrg?.id);
      if (refreshProfile) await refreshProfile();
      await showAlert({
        title: t('core.teamWorkspaceManager.seatsUpdatedTitle'),
        message: res.message || t('core.teamWorkspaceManager.seatsUpdatedMessage'),
        variant: 'success',
      });
      setSeatModalOpen(false);
      await loadOrganizations(activeOrg?.id);
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.seatsUpdateErrorTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.seatsUpdateErrorMessage'),
        variant: 'error',
      });
    } finally {
      setUpdatingSeats(false);
    }
  });

  const handleUpdateRole = guard<[string, string], void>((memberId) => `role:${memberId}`, async (memberId, role) => {
    if (!activeOrg) return;
    setBusyMemberAction(`role:${memberId}`);
    try {
      await organizationsApi.updateMemberRole(activeOrg.id, memberId, role);
      await selectOrganization(activeOrg.id);
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.updateRoleErrorTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.updateRoleErrorMessage'),
        variant: 'error',
      });
    } finally {
      setBusyMemberAction(null);
    }
  });

  const handleRemoveMember = guard((memberId: string) => `remove:${memberId}`, async (memberId: string) => {
    if (!activeOrg) return;
    const confirmed = await showConfirm({
      title: t('core.teamWorkspaceManager.removeMemberTitle'),
      message: t('core.teamWorkspaceManager.removeMemberMessage'),
      confirmText: t('core.teamWorkspaceManager.removeMemberButton'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    setBusyMemberAction(`remove:${memberId}`);
    try {
      await organizationsApi.removeMember(activeOrg.id, memberId);
      await selectOrganization(activeOrg.id);
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.removeErrorTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.removeErrorMessage'),
        variant: 'error',
      });
    } finally {
      setBusyMemberAction(null);
    }
  });

  const isOwnerOfActiveOrg = activeOrg?.owner_id === user?.id;
  const isManager = myRole === 'owner' || myRole === 'admin';
  // Mirrors the server rule: owners manage everyone; admins manage estimators and viewers only.
  const canManageMember = (member: OrganizationMember) => {
    if (member.role === 'owner') return false;
    if (myRole === 'owner') return true;
    return myRole === 'admin' && member.role !== 'admin';
  };
  const occupiedMembers = members.filter((m) => m.status === 'active' || m.status === 'pending');
  const roleLabels: Record<string, string> = {
    owner: t('core.teamWorkspaceManager.roleOwner'),
    admin: t('core.teamWorkspaceManager.roleAdmin'),
    estimator: t('core.teamWorkspaceManager.roleEstimator'),
    viewer: t('core.teamWorkspaceManager.roleViewer'),
  };
  const otherOccupiedMembers = members.filter(
    (m) => m.role !== 'owner' && m.user_id !== user?.id && (m.status === 'active' || m.status === 'pending')
  );
  const canDeleteActiveOrg = isOwnerOfActiveOrg && otherOccupiedMembers.length === 0;

  const handleLeaveOrg = guard('leave-org', async () => {
    if (!activeOrg) return;
    const orgName = activeOrg.name;
    const confirmed = await showConfirm({
      title: t('core.teamWorkspaceManager.leaveWorkspaceTitle'),
      message: t('core.teamWorkspaceManager.leaveWorkspaceMessage', { name: orgName }),
      confirmText: t('core.teamWorkspaceManager.leaveWorkspaceConfirmButton'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    setBusyAction('leave-org');
    try {
      await organizationsApi.leave(activeOrg.id);
      setSuccessMsg(t('core.teamWorkspaceManager.leftWorkspaceSuccess', { name: orgName }));
      setActiveOrg(null);
      setMembers([]);
      setMyRole(null);
      await loadOrganizations();
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.leaveErrorTitle'),
        message: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  });

  const handleDeleteOrg = guard('delete-org', async () => {
    if (!activeOrg) return;

    if (!canDeleteActiveOrg) {
      await showAlert({
        title: t('core.teamWorkspaceManager.deleteOrgErrorTitle'),
        message: t('core.teamWorkspaceManager.cannotDeleteOrgOccupied'),
        variant: 'error',
      });
      return;
    }

    const confirmed = await showConfirm({
      title: t('core.teamWorkspaceManager.deleteOrgTitle'),
      message: t('core.teamWorkspaceManager.deleteOrgMessage', { name: activeOrg.name }),
      confirmText: t('core.teamWorkspaceManager.deleteOrgConfirmButton'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    setBusyAction('delete-org');
    try {
      const orgName = activeOrg.name;
      await organizationsApi.delete(activeOrg.id);
      setSuccessMsg(t('core.teamWorkspaceManager.deleteOrgSuccess', { name: orgName }));
      setActiveOrg(null);
      setMembers([]);
      await loadOrganizations();
    } catch (err) {
      await showAlert({
        title: t('core.teamWorkspaceManager.deleteOrgErrorTitle'),
        message: (err as Error).message || t('core.teamWorkspaceManager.deleteOrgErrorMessage'),
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  });

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-6 text-slate-900 dark:text-slate-100">
      <PricingStatus />
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('core.teamWorkspaceManager.title')}</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('core.teamWorkspaceManager.collaborate')}
          </p>
        </div>

        {!canCreateOrganization && (
          <div className="text-xs bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 shrink-0" /> {t('core.teamWorkspaceManager.requiresEnterprise', { price: PRO_MONTHLY_PRICE })}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs rounded-xl flex items-center gap-1.5">
          <X className="w-3.5 h-3.5 shrink-0" /> {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs rounded-xl flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 shrink-0" /> {successMsg}
        </div>
      )}

      {/* Organizations Switcher / Creation */}
      <div className="flex flex-wrap gap-2 items-center">
        {organizations.map((org) => (
          <button
            key={org.id}
            type="button"
            onClick={() => selectOrganization(org.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeOrg?.id === org.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 inline mr-1 -mt-0.5" /> {org.name} ({org.active_member_count || 1}/{org.max_seats} Seats)
          </button>
        ))}

        {canCreateOrganization && (
          <form onSubmit={handleCreateOrg} className="flex items-center gap-2">
            <input
              type="text"
              aria-label={t('core.teamWorkspaceManager.newOrgNameLabel')}
              placeholder={t('core.teamWorkspaceManager.newOrgPlaceholder')}
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creatingOrg || !newOrgName.trim()}
              className="px-3 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white text-xs font-semibold rounded-xl disabled:opacity-50 transition cursor-pointer"
            >
              {creatingOrg ? t('core.teamWorkspaceManager.creating') : t('core.teamWorkspaceManager.createOrgButton')}
            </button>
          </form>
        )}
      </div>

      {/* Active Organization Members & Invites */}
      {activeOrg ? (
        <div className="space-y-4 pt-2">
          {/* Seat Capacity & Utilization Banner */}
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('core.teamWorkspaceManager.subscriptionSeats')}
                </span>
                <span className="text-xs bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold px-2 py-0.5 rounded">
                  {tier.toUpperCase()} {t('core.teamWorkspaceManager.tier')}
                </span>
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                {occupiedMembers.length} {t('core.teamWorkspaceManager.of')} {activeOrg.max_seats} {t('core.teamWorkspaceManager.seatsUsed')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('core.teamWorkspaceManager.seatsBreakdown', { baseSeats, currentAddSeats, price: EXTRA_SEAT_MONTHLY_PRICE })}
              </p>
            </div>

            {isOwnerOfActiveOrg && canManageSeats && (
              <button
                type="button"
                onClick={handleOpenSeatModal}
                disabled={!ready}
                className="px-4 py-2 bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <span className="flex items-center gap-1.5"><Settings className="w-3.5 h-3.5" /> {t('core.teamWorkspaceManager.manageSeatButton')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {t('core.teamWorkspaceManager.workspaceMembers')} ({occupiedMembers.length} / {activeOrg.max_seats} {t('core.teamWorkspaceManager.seatsUsed')})
            </h3>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-500">
                {t('core.teamWorkspaceManager.owner')}: {activeOrg.owner_email || t('core.teamWorkspaceManager.you')}
              </span>
              {myRole && (
                <span className="text-xs text-slate-500 dark:text-slate-500">
                  {t('core.teamWorkspaceManager.yourRole')}: <strong>{roleLabels[myRole] || myRole}</strong>
                </span>
              )}
              {myRole && myRole !== 'owner' && (
                <button
                  type="button"
                  onClick={handleLeaveOrg}
                  disabled={busyAction === 'leave-org'}
                  className="px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('core.teamWorkspaceManager.leaveWorkspaceButton')}
                </button>
              )}
              {canDeleteActiveOrg && (
                <button
                  type="button"
                  onClick={handleDeleteOrg}
                  disabled={busyAction === 'delete-org'}
                  className="px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {t('core.teamWorkspaceManager.deleteOrgButton')}
                </button>
              )}
            </div>
          </div>

          {/* Member List */}
          <div tabIndex={0} className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table aria-label={t('core.teamWorkspaceManager.membersLabel', 'Team members')} className="min-w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                <tr>
                  <th scope="col" className="py-2.5 px-3 text-left">{t('core.teamWorkspaceManager.member')}</th>
                  <th scope="col" className="py-2.5 px-3 text-left">{t('core.teamWorkspaceManager.role')}</th>
                  <th scope="col" className="py-2.5 px-3 text-left">{t('core.teamWorkspaceManager.status')}</th>
                  <th scope="col" className="py-2.5 px-3 text-right">{t('core.teamWorkspaceManager.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                      <div>{m.user_email || m.invited_email}</div>
                      {m.first_name && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-500">{m.first_name} {m.last_name}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {canManageMember(m) ? (
                        <select
                          value={m.role}
                          aria-label={t('core.teamWorkspaceManager.memberRoleLabel', { email: m.user_email || m.invited_email })}
                          onChange={(e) => handleUpdateRole(m.id, e.target.value)}
                          disabled={busyMemberAction === `role:${m.id}`}
                          className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {myRole === 'owner' && <option value="admin">{t('core.teamWorkspaceManager.roleAdmin')}</option>}
                          <option value="estimator">{t('core.teamWorkspaceManager.roleEstimator')}</option>
                          <option value="viewer">{t('core.teamWorkspaceManager.roleViewer')}</option>
                        </select>
                      ) : (
                        <span className={`px-2 py-0.5 font-bold rounded-md ${
                          m.role === 'owner'
                            ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}>
                          {roleLabels[m.role ?? ''] || m.role}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold text-[10px] uppercase ${memberStatusClass(m.status)}`}
                        >
                          {m.status}
                        </span>
                          {m.status === 'pending' && m.invite_token && canManageMember(m) && (
                          <button
                            type="button"
                            onClick={() => handleCopyInviteLink(m.invite_token!)}
                            className="text-[11px] text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium underline cursor-pointer"
                            title={t('core.teamWorkspaceManager.copyMagicLinkTitle')}
                          >
                            {t('core.teamWorkspaceManager.copyLink')}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {canManageMember(m) && (
                        <div className="flex items-center justify-end gap-2">
                          {m.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleResendInvite(m.id, m.user_email || m.invited_email || '')}
                                disabled={busyMemberAction === `resend:${m.id}`}
                                className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {t('core.teamWorkspaceManager.resend')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeInvite(m.id)}
                                disabled={busyMemberAction === `revoke:${m.id}`}
                                className="text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {t('core.teamWorkspaceManager.revoke')}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id)}
                            disabled={busyMemberAction === `remove:${m.id}`}
                            className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {t('core.teamWorkspaceManager.remove')}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Invite Form */}
          {isManager && occupiedMembers.length < (activeOrg.max_seats ?? 0) && (
            <form onSubmit={handleInviteMember} className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap gap-3 items-center">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="team-invite-email" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {t('core.teamWorkspaceManager.inviteEmailLabel')}
                </label>
                <input
                  id="team-invite-email"
                  type="email"
                  required
                  placeholder="estimator@contractor.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="w-32">
                <label htmlFor="team-invite-role" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {t('core.teamWorkspaceManager.roleLabel')}
                </label>
                <select
                  id="team-invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="estimator">{t('core.teamWorkspaceManager.roleEstimator')}</option>
                  {myRole === 'owner' && <option value="admin">{t('core.teamWorkspaceManager.roleAdmin')}</option>}
                  <option value="viewer">{t('core.teamWorkspaceManager.roleViewer')}</option>
                </select>
              </div>

              <div className="pt-4">
                <button
                  type="submit"
                  disabled={inviting || !inviteEmail.trim()}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl disabled:opacity-50 shadow-xs transition cursor-pointer"
                >
                  {inviting ? t('core.teamWorkspaceManager.inviting') : t('core.teamWorkspaceManager.sendInviteButton')}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="text-center py-6 text-slate-500 dark:text-slate-500 text-xs">
          {t('core.teamWorkspaceManager.noWorkspaces')}
        </div>
      )}

      {/* In-App Seat Manager Modal (US-037) */}
      {seatModalOpen && (
        <AccessibleDialog
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs animate-fade-in"
          aria-labelledby="team-seat-modal-title"
          onClose={() => setSeatModalOpen(false)}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 text-slate-800 dark:text-slate-100 relative">
            <button
              type="button"
              onClick={() => setSeatModalOpen(false)}
              aria-label={t('core.common.close', 'Close')}
              className="absolute top-4 right-4 inline-flex h-9 w-9 items-center justify-center text-slate-500 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <h2 id="team-seat-modal-title" className="text-lg font-bold text-slate-900 dark:text-white mb-1">{t('core.teamWorkspaceManager.seatModalTitle')}</h2>
            <p
              className="text-xs text-slate-500 dark:text-slate-400 mb-4"
              dangerouslySetInnerHTML={{ __html: t('core.teamWorkspaceManager.seatModalDescription', { price: EXTRA_SEAT_MONTHLY_PRICE }) }}
            />

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mb-4 space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-600 dark:text-slate-400">{t('core.teamWorkspaceManager.basePlanSeatsLabel', { tier: tier.toUpperCase() })}:</span>
                <span className="font-bold text-slate-900 dark:text-white">{baseSeats} {t('core.teamWorkspaceManager.seats')}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-600 dark:text-slate-400">{t('core.teamWorkspaceManager.additionalSeatsLabel', { price: EXTRA_SEAT_MONTHLY_PRICE })}:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetAddSeats(Math.max(0, targetAddSeats - 1))}
                    disabled={targetAddSeats <= 0}
                    aria-label={t('core.teamWorkspaceManager.decreaseSeats', 'Remove one seat')}
                    className="w-8 h-8 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer text-slate-900 dark:text-slate-100"
                  >
                    <span aria-hidden="true">-</span>
                  </button>
                  <span aria-live="polite" className="font-mono font-bold text-sm w-6 text-center text-slate-900 dark:text-white">{targetAddSeats}</span>
                  <button
                    type="button"
                    onClick={() => setTargetAddSeats(targetAddSeats + 1)}
                    aria-label={t('core.teamWorkspaceManager.increaseSeats', 'Add one seat')}
                    className="w-8 h-8 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer text-slate-900 dark:text-slate-100"
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                </div>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between items-center text-sm font-bold">
                <span className="text-blue-950 dark:text-blue-300">{t('core.teamWorkspaceManager.newTotalCapacityLabel')}:</span>
                <span className="text-blue-600 dark:text-blue-400 font-extrabold">{baseSeats + targetAddSeats} {t('core.teamWorkspaceManager.seats')}</span>
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setSeatModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                {t('core.teamWorkspaceManager.cancelButton')}
              </button>
              <button
                type="button"
                onClick={handleSaveSeats}
                disabled={!ready || updatingSeats}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {updatingSeats ? t('core.teamWorkspaceManager.savingSeats') : t('core.teamWorkspaceManager.saveUpdateBillingButton')}
              </button>
            </div>
          </div>
        </AccessibleDialog>
      )}
    </div>
  );
}

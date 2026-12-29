import { translate as ui, useLanguage } from '../i18n/locale';
import { categoryName } from '../utils/categories';
import { useToast } from '../context/ToastContext';
import { switchTab, trapTab, useModal } from '../components/keyboard';
import { obsolete } from '../services/readQueue';
import { useLiveRead, market } from '../services/live';
import { useCallback, useState, type FormEvent } from 'react';
import { Building2, Loader2, Package, ShieldAlert, Users } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  InlineAlert,
  PageHeader,
  Pagination,
  StatusBadge,
  fieldInputClass,
  type BadgeTone,
} from '../components';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminListings,
  fetchAdminStats,
  fetchAdminUsers,
  removeAdminListing,
  updateAdminUserStatus,
} from '../services/adminService';
import { extractErrorMessage } from '../services/api';
import type { ListingStatus, PageResponse, UserStatus } from '../types/api';
import type { PlatformStats } from '../types/admin';
import type { UserResponse } from '../types/auth';
import type { ListingResponse } from '../types/trade';
import { formatInr, formatQuantity } from '../utils/format';

type AdminTab = 'users' | 'listings';

const listingTone: Record<ListingStatus, BadgeTone> = {
  DRAFT: 'neutral',
  ACTIVE: 'success',
  PAUSED: 'warning',
  CLOSED: 'neutral',
  REMOVED: 'error',
};

export function AdminPage() {
  useLanguage();
  const notify = useToast();
  const { user: currentUser } = useAuth();
  const [tab, setTab] = useState<AdminTab>('users');

  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [usersPage, setUsersPage] = useState(0);
  const [usersData, setUsersData] = useState<PageResponse<UserResponse> | null>(null);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [listingsPage, setListingsPage] = useState(0);
  const [listingsData, setListingsData] = useState<PageResponse<ListingResponse> | null>(null);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [pendingUser, setPendingUser] = useState<{ user: UserResponse; nextStatus: UserStatus } | null>(null);
  const [removalTarget, setRemovalTarget] = useState<ListingResponse | null>(null);
  const removalDialog = useModal(Boolean(removalTarget));
  const [removalReason, setRemovalReason] = useState('');
  const [removalReasonError, setRemovalReasonError] = useState<string | null>(null);

  const loadStats = useCallback(async (signal?: AbortSignal) => {
    setStatsError(null);
    try {
      const data = await fetchAdminStats(signal);
      if (!obsolete(signal)) setStats(data);
    } catch (err) {
      if (obsolete(signal)) return;
      setStatsError(extractErrorMessage(err));
    }
  }, []);

  const loadUsers = useCallback(async (page: number, signal?: AbortSignal, background = false) => {
    if (!background) setUsersLoading(true);
    setUsersError(null);
    try {
      const data = await fetchAdminUsers(page, 15, signal);
      if (obsolete(signal)) return;
      if (!data.items.length && page > 0) { setUsersPage(Math.max(0, Math.ceil(data.totalElements / data.size) - 1)); return; }
      setPendingUser(current => current && data.items.some(u => u.id === current.user.id && u.status === current.user.status) ? current : null);
      setUsersData(data);
    } catch (err) {
      if (obsolete(signal)) return;
      setUsersError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setUsersLoading(false);
    }
  }, []);

  const loadListings = useCallback(async (page: number, signal?: AbortSignal, background = false) => {
    if (!background) setListingsLoading(true);
    setListingsError(null);
    try {
      const data = await fetchAdminListings(page, 15, signal);
      if (obsolete(signal)) return;
      if (!data.items.length && page > 0) { setListingsPage(Math.max(0, Math.ceil(data.totalElements / data.size) - 1)); return; }
      setRemovalTarget(current => current && data.items.some(item => item.id === current.id && item.revision === current.revision) ? current : null);
      setListingsData(data);
    } catch (err) {
      if (obsolete(signal)) return;
      setListingsError(extractErrorMessage(err));
    } finally {
      if (!obsolete(signal)) setListingsLoading(false);
    }
  }, []);

  const refreshStats = useLiveRead(null, h => !['OFFER_CHANGED', 'BUSINESS_CHANGED'].includes(h.type), loadStats);
  const refreshUsers = useLiveRead(usersPage, h => ['USER_CHANGED', 'BUSINESS_CHANGED'].includes(h.type),
    (signal, background) => loadUsers(usersPage, signal, background), tab === 'users');
  const refreshListings = useLiveRead(listingsPage, h => market(h) || h.type === 'DRAFT_CHANGED',
    (signal, background) => loadListings(listingsPage, signal, background), tab === 'listings');

  const confirmUserStatusChange = async () => {
    if (!pendingUser) return;
    setBusyId(pendingUser.user.id);
    setActionError(null);
    try {
      const updated = await updateAdminUserStatus(pendingUser.user.id, pendingUser.nextStatus);
      setUsersData((prev) =>
        prev
          ? { ...prev, items: prev.items.map((u) => (u.id === updated.id ? updated : u)) }
          : prev
      );
      notify(updated.status === 'ACTIVE' ? 'accountEnabled' : 'accountDisabled', updated.id);
      setPendingUser(null);
      void refreshStats();
    } catch (err) {
      setActionError(extractErrorMessage(err));
      setPendingUser(null);
    } finally {
      setBusyId(null);
    }
  };

  const submitRemoval = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!removalTarget) return;
    if (!removalReason.trim()) {
      setRemovalReasonError('Please enter a reason for removing this listing.');
      return;
    }
    setRemovalReasonError(null);
    setBusyId(removalTarget.id);
    setActionError(null);
    try {
      const updated = await removeAdminListing(removalTarget.id, removalReason.trim());
      setListingsData((prev) =>
        prev
          ? { ...prev, items: prev.items.map((l) => (l.id === updated.id ? updated : l)) }
          : prev
      );
      notify('listingRemoved', updated.id);
      setRemovalTarget(null);
      setRemovalReason('');
      void refreshStats();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ui("Administration")}
        description={ui("Manage user accounts, review listings, and monitor platform activity.")}
      />

      {actionError && <InlineAlert tone="error">{ui(actionError)}</InlineAlert>}
      {statsError && (
        <InlineAlert
          tone="error"
          title={ui("Could not load platform summary")}
          action={
            <Button variant="secondary" onClick={() => void refreshStats()}>
              {ui("Retry")}
            </Button>
          }
        >
          {ui(statsError)}
        </InlineAlert>
      )}

      {/* Platform counts (up to 4 cards) */}
      {stats && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <div className="flex items-center justify-between text-sm text-secondary">
              <span>{ui("Users")}</span>
              <Users className="h-4 w-4 text-emerald" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink">{stats.totalUsers}</p>
            <p className="mt-1 text-xs text-secondary">
              {stats.activeUsers} {ui("active ·")} {stats.disabledUsers} {ui("disabled")}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-sm text-secondary">
              <span>{ui("Businesses")}</span>
              <Building2 className="h-4 w-4 text-emerald" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink">{stats.totalBusinesses}</p>
            <p className="mt-1 text-xs text-secondary">
              {stats.activeRequirements} {ui("active requirements")}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-sm text-secondary">
              <span>{ui("Listings")}</span>
              <Package className="h-4 w-4 text-emerald" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink">{stats.totalListings}</p>
            <p className="mt-1 text-xs text-secondary">
              {stats.activeListings} {ui("active ·")} {stats.removedListings} {ui("removed")}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-sm text-secondary">
              <span>{ui("Deals")}</span>
              <ShieldAlert className="h-4 w-4 text-emerald" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-ink">{stats.confirmedDeals}</p>
            <p className="mt-1 text-xs text-secondary">
              {stats.completedDeals} {ui("completed")}
            </p>
          </Card>
        </div>
      )}

      {/* Tabs */}
      <div role="tablist" onKeyDown={switchTab} aria-label={ui("Administration sections")} className="flex flex-wrap gap-2">
        {(['users', 'listings'] as AdminTab[]).map((key) => {
          const selected = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected} tabIndex={selected?0:-1}
              onClick={() => setTab(key)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm font-medium capitalize transition-colors cursor-pointer ${
                selected
                  ? 'border-emerald/30 bg-mint text-forest'
                  : 'border-border-subtle bg-white text-secondary hover:bg-canvas hover:text-ink'
              }`}
            >
              {key}
            </button>
          );
        })}
      </div>

      {/* Users tab */}
      {tab === 'users' && (
        <Card className="space-y-4">
          {usersError && (
            <InlineAlert
              tone="error"
              action={
                <Button variant="secondary" onClick={() => void refreshUsers()}>
                  {ui("Retry")}
                </Button>
              }
            >
              {ui(usersError)}
            </InlineAlert>
          )}
          {usersLoading && (
            <div role="status" className="flex items-center gap-2 py-8 text-sm text-secondary">
              <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
              <span>{ui("Loading users…")}</span>
            </div>
          )}
          {!usersLoading && usersData && usersData.items.length === 0 && (
            <p className="py-6 text-sm text-secondary">{ui("No user accounts are present.")}</p>
          )}
          {!usersLoading && usersData && usersData.items.length > 0 && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-subtle text-xs font-semibold uppercase tracking-wide text-secondary">
                      <th className="py-3 pr-4">{ui("Name")}</th>
                      <th className="py-3 pr-4">{ui("Email")}</th>
                      <th className="py-3 pr-4">{ui("Business")}</th>
                      <th className="py-3 pr-4">{ui("Role")}</th>
                      <th className="py-3 pr-4">{ui("Status")}</th>
                      <th className="py-3 text-right">{ui("Action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {usersData.items.map((u) => {
                      const isSelf = currentUser?.id === u.id;
                      const nextStatus: UserStatus = u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
                      return (
                        <tr key={u.id}>
                          <td className="py-3 pr-4 font-medium text-ink">{u.name}</td>
                          <td className="py-3 pr-4 text-secondary">{u.email}</td>
                          <td className="py-3 pr-4 text-ink">{u.businessName}</td>
                          <td className="py-3 pr-4">
                            <StatusBadge label={u.role} tone={u.role === 'ADMIN' ? 'mint' : 'neutral'} />
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge
                              label={ui(u.status)}
                              tone={u.status === 'ACTIVE' ? 'success' : 'error'}
                            />
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              variant={u.status === 'ACTIVE' ? 'danger' : 'secondary'}
                              disabled={isSelf || busyId === u.id}
                              onClick={() => setPendingUser({ user: u, nextStatus })}
                            >
                              {u.status === 'ACTIVE' ? ui('Disable') : ui('Activate')}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={usersData.page}
                size={usersData.size}
                totalElements={usersData.totalElements}
                onPageChange={setUsersPage}
              />
            </>
          )}
        </Card>
      )}

      {/* Listings tab */}
      {tab === 'listings' && (
        <Card className="space-y-4">
          {listingsError && (
            <InlineAlert
              tone="error"
              action={
                <Button variant="secondary" onClick={() => void refreshListings()}>
                  {ui("Retry")}
                </Button>
              }
            >
              {ui(listingsError)}
            </InlineAlert>
          )}
          {listingsLoading && (
            <div role="status" className="flex items-center gap-2 py-8 text-sm text-secondary">
              <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden="true" />
              <span>{ui("Loading listings…")}</span>
            </div>
          )}
          {!listingsLoading && listingsData && listingsData.items.length === 0 && (
            <p className="py-6 text-sm text-secondary">{ui("No listings are present.")}</p>
          )}
          {!listingsLoading && listingsData && listingsData.items.length > 0 && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-subtle text-xs font-semibold uppercase tracking-wide text-secondary">
                      <th className="py-3 pr-4">{ui("Material")}</th>
                      <th className="py-3 pr-4">{ui("Business")}</th>
                      <th className="py-3 pr-4">{ui("Available")}</th>
                      <th className="py-3 pr-4">{ui("Price")}</th>
                      <th className="py-3 pr-4">{ui("Status")}</th>
                      <th className="py-3 text-right">{ui("Action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {listingsData.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 font-medium text-ink">
                          {item.material}
                          <p className="text-xs font-normal text-secondary">
                            {ui(categoryName(item.category))} {ui("· Grade")} {item.quality}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-ink">{item.businessName}</td>
                        <td className="py-3 pr-4 text-ink">
                          {formatQuantity(item.availableQuantity, item.unit)}
                        </td>
                        <td className="py-3 pr-4 font-medium text-forest">
                          {formatInr(item.pricePerUnit)} / {ui(item.unit)}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge label={ui(item.status)} tone={listingTone[item.status]} />
                        </td>
                        <td className="py-3 text-right">
                          {item.status !== 'REMOVED' && (
                            <Button
                              variant="danger"
                              disabled={busyId === item.id}
                              onClick={() => {
                                setRemovalTarget(item);
                                setRemovalReason('');
                                setRemovalReasonError(null);
                              }}
                            >
                              {ui("Remove")}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={listingsData.page}
                size={listingsData.size}
                totalElements={listingsData.totalElements}
                onPageChange={setListingsPage}
              />
            </>
          )}
        </Card>
      )}

      {/* Confirm account status change */}
      <ConfirmDialog
        open={Boolean(pendingUser)}
        title={pendingUser?.nextStatus === 'DISABLED' ? ui('Disable account') : ui('Activate account')}
        description={
          pendingUser?.nextStatus === 'DISABLED'
            ? ui("Disable ") + pendingUser.user.email + ui("? This user will no longer be able to sign in or make changes.")
            : ui("Reactivate ") + pendingUser?.user.email + ui("? This user will regain access to their account.")
        }
        confirmLabel={pendingUser?.nextStatus === 'DISABLED' ? ui('Disable account') : ui('Activate account')}
        destructive={pendingUser?.nextStatus === 'DISABLED'}
        isLoading={Boolean(pendingUser && busyId === pendingUser.user.id)}
        onConfirm={() => void confirmUserStatusChange()}
        onCancel={() => setPendingUser(null)}
      />

      {/* Remove listing dialog with required reason */}
      {removalTarget && (
        <dialog ref={removalDialog} aria-labelledby="remove-listing-title"
          onKeyDown={trapTab}
          onCancel={event=>{event.preventDefault(); if(busyId!==removalTarget.id)setRemovalTarget(null);}}
          onClick={event=>{if(event.target===event.currentTarget && busyId!==removalTarget.id)setRemovalTarget(null);}}
          className="m-auto max-h-[90dvh] w-[min(94vw,28rem)] overflow-y-auto rounded-xl bg-white text-ink shadow-xl backdrop:bg-ink/40">
          <div className="p-6 [overflow-wrap:anywhere]">
            <h2 id="remove-listing-title" className="text-lg font-semibold text-ink">
              {ui("Remove listing from discovery")}
            </h2>
            <p className="mt-2 text-sm text-secondary">
              {ui("Remove “")}{removalTarget.material}{ui("” from marketplace discovery. Existing offers and deal records will be preserved.")}
            </p>
            <form onSubmit={submitRemoval} noValidate className="mt-4 space-y-4">
              <FormField
                id="removal-reason"
                label={ui("Reason")}
                required
                error={removalReasonError ?? undefined}
              >
                <textarea
                  id="removal-reason"
                  rows={3}
                  value={removalReason}
                  onChange={(e) => setRemovalReason(e.target.value)}
                  placeholder={ui("Describe why this listing is being removed…")}
                  className={fieldInputClass}
                />
              </FormField>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  disabled={busyId === removalTarget.id}
                  onClick={() => setRemovalTarget(null)}
                >
                  {ui("Cancel")}
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  isLoading={busyId === removalTarget.id}
                >
                  {ui("Remove listing")}
                </Button>
              </div>
            </form>
          </div>
        </dialog>
      )}
    </div>
  );
}

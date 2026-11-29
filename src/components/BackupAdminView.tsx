import {useEffect, useRef, useState} from 'react';
import {
  Cloud,
  Download,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {BackupSnapshotMeta, CurrencyCode, UserRole, UserSummary} from '../types';
import {apiRequest, downloadAuthorizedBackup} from '../utils/api';
import {formatCurrency, formatDateTime} from '../utils/formatters';

interface BackupAdminViewProps {
  token: string;
  userRole: UserRole;
  currency: CurrencyCode;
  onDataRestored: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export default function BackupAdminView({
  token,
  userRole,
  currency,
  onDataRestored,
  onNotify,
}: BackupAdminViewProps) {
  const [backups, setBackups] = useState<BackupSnapshotMeta[]>([]);
  const [autoBackup, setAutoBackup] = useState(true);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBackupData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        backups: BackupSnapshotMeta[];
        autoBackup: boolean;
        currency: CurrencyCode;
      }>('/api/backups', {token});
      setBackups(res.backups);
      setAutoBackup(res.autoBackup);

      if (userRole === 'admin') {
        const usersRes = await apiRequest<{users: UserSummary[]}>('/api/admin/users', {token});
        setUsers(usersRes.users);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load backup vault.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBackupData();
  }, [token, userRole]);

  const handleCreateSnapshot = async () => {
    setCreating(true);
    try {
      await apiRequest('/api/backups', {
        method: 'POST',
        token,
        body: {note: note.trim() || 'Manual cloud vault snapshot'},
      });
      setNote('');
      await loadBackupData();
      onNotify('Verified snapshot backup created.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create backup.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRestoreSnapshot = async (backupId: string) => {
    setRestoringId(backupId);
    try {
      const res = await apiRequest<{itemCount: number; saleCount: number}>(
        `/api/backups/${backupId}/restore`,
        {
          method: 'POST',
          token,
        },
      );
      setConfirmRestoreId(null);
      await Promise.all([loadBackupData(), onDataRestored()]);
      onNotify(`Restored ${res.itemCount} items and ${res.saleCount} sales from snapshot.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const handleUploadImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiRequest<{itemCount: number; saleCount: number}>('/api/backups/import', {
        method: 'POST',
        token,
        body: parsed,
      });
      await Promise.all([loadBackupData(), onDataRestored()]);
      onNotify(`Imported verified backup (${res.itemCount} items, ${res.saleCount} sales).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid backup file.', 'error');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleToggleAutoBackup = async (next: boolean) => {
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        token,
        body: {autoBackup: next},
      });
      setAutoBackup(next);
      onNotify(next ? 'Automatic snapshot backups enabled.' : 'Automatic snapshot backups paused.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update setting.', 'error');
    }
  };

  const handleChangeCurrency = async (nextCurrency: CurrencyCode) => {
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        token,
        body: {currency: nextCurrency},
      });
      await onDataRestored();
      onNotify(`Display currency switched to ${nextCurrency}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update currency.', 'error');
    }
  };

  const handleRemoveUser = async (userId: string, username: string) => {
    try {
      await apiRequest(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        token,
      });
      await loadBackupData();
      onNotify(`Removed employee account "${username}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove user.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Backup Vault Banner & Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#0B1E40] text-white flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Secure Backup Vault</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Every snapshot is SHA-256 checksummed to prevent data loss or silent file tampering.
              </p>
            </div>
          </div>

          {userRole === 'admin' && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl cursor-pointer min-h-[42px]">
                <input
                  type="checkbox"
                  checked={autoBackup}
                  onChange={(e) => handleToggleAutoBackup(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span>Auto-Snapshot</span>
              </label>

              <select
                aria-label="Store currency"
                value={currency}
                onChange={(e) => handleChangeCurrency(e.target.value as CurrencyCode)}
                className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 min-h-[42px] cursor-pointer"
              >
                <option value="PHP">Currency: PHP (₱)</option>
                <option value="USD">Currency: USD ($)</option>
              </select>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleUploadImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-700" />
                <span>Import &amp; Restore</span>
              </button>
            </div>
          )}
        </div>

        {/* Create Snapshot Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={120}
            placeholder="Snapshot label (e.g. End-of-day inventory check)"
            className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
          />
          <button
            type="button"
            onClick={handleCreateSnapshot}
            disabled={creating}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B1E40] hover:bg-[#132E5E] disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{creating ? 'Creating Snapshot...' : 'Create Backup Snapshot'}</span>
          </button>
        </div>
      </div>

      {/* Snapshot History */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Saved Snapshots</h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {backups.length} verified restore point{backups.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading backup history...</div>
        ) : backups.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">No backup snapshots created yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Click &ldquo;Create Backup Snapshot&rdquo; above to archive your current inventory and sales ledger.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {backups.map((b) => (
              <div
                key={b.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{b.note}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {formatDateTime(b.createdAt)} · by {b.createdBy} · {b.itemCount} items ·{' '}
                    {b.saleCount} sales · {formatCurrency(b.totalInventoryValue, currency)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                    SHA-256: {b.checksum.slice(0, 20)}...
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthorizedBackup(b.id, token).catch((err) =>
                        onNotify(err instanceof Error ? err.message : 'Download failed.', 'error'),
                      )
                    }
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 min-h-[40px] whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-700" />
                    <span>Download</span>
                  </button>

                  {userRole === 'admin' &&
                    (confirmRestoreId === b.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={restoringId === b.id}
                          onClick={() => handleRestoreSnapshot(b.id)}
                          className="px-3 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl min-h-[40px] cursor-pointer"
                        >
                          {restoringId === b.id ? 'Restoring...' : 'Confirm Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl min-h-[40px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreId(b.id)}
                        className="px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-xl flex items-center gap-1.5 min-h-[40px] whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin-Only Team Accounts */}
      {userRole === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#0B1E40]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Registered Accounts (Administrator View)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage staff accounts registered via Username and Password.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {users.map((u) => (
              <div key={u.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{u.username}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {u.role === 'admin' ? 'Administrator' : 'Employee'} ·{' '}
                    {u.createdAt.startsWith('Configured') ? u.createdAt : `Joined ${formatDateTime(u.createdAt)}`}
                  </p>
                </div>

                {u.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveUser(u.id, u.username)}
                    aria-label={`Remove user ${u.username}`}
                    className="px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

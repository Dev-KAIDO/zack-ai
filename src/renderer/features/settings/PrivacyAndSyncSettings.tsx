/**
 * Privacy, Security Center, Optional Cloud Sync (Supabase) & Backup/Restore (§14).
 *
 * @module renderer/features/settings/PrivacyAndSyncSettings
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConflictResolutionStrategy,
  RuntimeProfileSnapshot,
  SyncConflict,
  SyncStatus,
  UpdaterStatus,
} from '../../../shared/types';
import {
  applyRemoteSyncRecords,
  collectLocalSyncSnapshots,
  exportLocalBackupPayload,
  restoreFromBackupBundle,
} from '../../db/database';
import { useAgentStore } from '../../stores/agent-store';
import { useChatStore } from '../../stores/chat-store';
import { useComputerStore } from '../../stores/computer-store';
import { useMemorySkillsStore } from '../../stores/memory-skills-store';
import { useVoiceStore } from '../../stores/voice-store';

export interface PrivacyAndSyncSettingsProps {
  section?: 'all' | 'privacy' | 'sync' | 'diagnostics';
}

export default function PrivacyAndSyncSettings({
  section = 'all',
}: PrivacyAndSyncSettingsProps) {
  const showPrivacy = section === 'all' || section === 'privacy';
  const showSync = section === 'all' || section === 'sync';
  const showDiagnostics = section === 'all' || section === 'diagnostics';
  const { t, i18n } = useTranslation();
  const { providers, loadConversations, loadPetSettings, refreshRoutingPolicy } = useChatStore();
  const { approvedRoots, auditLog, refreshAll: refreshAgent } = useAgentStore();
  const { session: screenSession, stopSession } = useComputerStore();
  const { memorySettings, refreshAll: refreshMemorySkills } = useMemorySkillsStore();
  const { initialize: refreshVoiceSettings } = useVoiceStore();

  const privacyPoints = t('settings.privacyPoints', { returnObjects: true }) as string[];

  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [profile, setProfile] = useState<RuntimeProfileSnapshot | null>(null);
  const [updater, setUpdater] = useState<UpdaterStatus | null>(null);
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [syncEnabled, setSyncEnabled] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshSyncState = async () => {
    const syncApi = window.electronAPI?.sync;
    const diagApi = window.electronAPI?.diagnostics;
    if (syncApi) {
      const [st, confs] = await Promise.all([syncApi.getStatus(), syncApi.listConflicts()]);
      setStatus(st);
      setConflicts(confs);
      setSupabaseUrl(st.supabaseUrl);
      setSyncEnabled(st.enabled);
    }
    if (diagApi) {
      const [prof, upd] = await Promise.all([diagApi.getProfile(), diagApi.getUpdaterStatus()]);
      setProfile(prof);
      setUpdater(upd);
    }
  };

  useEffect(() => {
    void refreshSyncState();
    void refreshAgent();
  }, [refreshAgent]);

  const locale = i18n.language === 'en' ? 'en-US' : 'ar-SA';
  const configuredCloudCount = providers.filter((p) => !p.isLocal && p.isConfigured).length;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const next = await window.electronAPI.sync.configure({
        supabaseUrl,
        anonKey: anonKey.trim() || undefined,
        enabled: syncEnabled,
      });
      setStatus(next);
      setAnonKey('');
      setFeedback({ ok: true, text: t('sync.configSaved') });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await window.electronAPI.sync.signIn(email, password);
      setStatus(next);
      setPassword('');
      setFeedback({ ok: true, text: t('sync.signedInOk') });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await window.electronAPI.sync.signUp(email, password);
      setStatus(res.status);
      setPassword('');
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await window.electronAPI.sync.signOut();
      setStatus(next);
      setFeedback({ ok: true, text: t('sync.signedOutOk') });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const localSnaps = await collectLocalSyncSnapshots();
      const res = await window.electronAPI.sync.syncNow(localSnaps);
      if (res.appliedRemote.length > 0) {
        await applyRemoteSyncRecords(res.appliedRemote);
        await loadConversations();
      }
      await refreshSyncState();
      if (res.error) {
        setFeedback({ ok: false, text: res.error });
      } else {
        setFeedback({
          ok: true,
          text: t('sync.syncCompletedMsg', {
            pushed: res.pushed,
            pulled: res.pulled,
            conflicts: res.conflicts.length,
          }),
        });
      }
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveConflict = async (
    conflictId: string,
    strategy: ConflictResolutionStrategy
  ) => {
    setBusy(true);
    try {
      const res = await window.electronAPI.sync.resolveConflict(conflictId, strategy);
      if (res.resolvedRecord) {
        await applyRemoteSyncRecords([res.resolvedRecord]);
        await loadConversations();
      }
      await refreshSyncState();
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const clientData = await exportLocalBackupPayload();
      const { savedPath } = await window.electronAPI.sync.exportBackup(clientData);
      if (savedPath) {
        setFeedback({ ok: true, text: t('sync.exportSuccess', { path: savedPath }) });
      }
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const bundle = await window.electronAPI.sync.pickAndParseBackup();
      if (!bundle) return;
      await restoreFromBackupBundle(bundle);
      await Promise.all([
        loadConversations(),
        loadPetSettings(),
        refreshRoutingPolicy(),
        refreshMemorySkills(),
        refreshVoiceSettings(),
      ]);
      setFeedback({
        ok: true,
        text: t('sync.importSuccess', {
          chats: bundle.conversations.length,
          memories: bundle.memories.length,
        }),
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : t('sync.actionError') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="companion-settings">
      {feedback && (
        <div
          className={`settings-feedback ${
            feedback.ok ? 'settings-feedback-ok' : 'settings-feedback-err'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" className="chat-error-dismiss" onClick={() => setFeedback(null)}>
            ✕
          </button>
        </div>
      )}

      {/* 1. Privacy & Security Overview (§14.5) */}
      {showPrivacy && (
        <div className="settings-info-card">
          <h3>{t('settings.privacyTitle')}</h3>
          <div className="memory-chips">
            <span className="cap-badge">
              {t('sync.cloudProvidersCount', { count: configuredCloudCount })}
            </span>
            <span className="cap-badge">
              {t('sync.approvedFoldersCount', { count: approvedRoots.length })}
            </span>
            <span className="cap-badge">
              {t('sync.excludedConvsCount', { count: memorySettings.excludedConversationIds.length })}
            </span>
            <span className="cap-badge">
              {t('sync.auditEventsCount', { count: auditLog.length })}
            </span>
            <span
              className={`api-key-status ${
                status?.safeStorageAvailable ? 'api-key-status-ok' : 'api-key-status-missing'
              }`}
            >
              {status?.safeStorageAvailable ? t('sync.safeStorageOk') : t('sync.safeStorageWarn')}
            </span>
          </div>

          {screenSession.active && (
            <div className="settings-feedback settings-feedback-err">
              <span>{t('sync.screenActiveWarn', { name: screenSession.sourceName })}</span>
              <button type="button" className="btn-danger" onClick={() => void stopSession()}>
                {t('computer.stopBtn')}
              </button>
            </div>
          )}

          <ul>
            {Array.isArray(privacyPoints) &&
              privacyPoints.map((point, idx) => <li key={idx}>{point}</li>)}
          </ul>
        </div>
      )}

      {/* 2. Backup, Export & Restore (§14.5 & Phase 9) */}
      {showSync && (
      <>
      <div className="api-key-card">
        <div>
          <h4>{t('sync.backupTitle')}</h4>
          <p className="api-key-desc">{t('sync.backupDesc')}</p>
        </div>
        <div className="api-key-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => void handleExportBackup()}
          >
            {t('sync.exportBtn')}
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => void handleImportBackup()}
          >
            {t('sync.importBtn')}
          </button>
        </div>
      </div>

      {/* 3. Optional Supabase Cloud Sync & Account */}
      <div className="api-key-card">
        <div className="api-key-card-header">
          <div>
            <div className="api-key-title-row">
              <h4>{t('sync.cloudTitle')}</h4>
              <span
                className={`api-key-status ${
                  status?.signedIn ? 'api-key-status-ok' : 'api-key-status-missing'
                }`}
              >
                {status?.signedIn
                  ? t('sync.signedInBadge', { email: status.userEmail ?? '' })
                  : t('sync.localOnlyBadge')}
              </span>
            </div>
            <p className="api-key-desc">{t('sync.cloudDesc')}</p>
          </div>
        </div>

        <form className="companion-settings" onSubmit={(e) => void handleSaveConfig(e)}>
          <input
            type="url"
            className="api-key-input"
            dir="ltr"
            value={supabaseUrl}
            onChange={(e) => setSupabaseUrl(e.target.value)}
            placeholder="https://your-project.supabase.co"
          />
          <input
            type="password"
            className="api-key-input"
            dir="ltr"
            value={anonKey}
            onChange={(e) => setAnonKey(e.target.value)}
            placeholder={
              status?.configured ? t('sync.anonPlaceholderSaved') : t('sync.anonPlaceholderNew')
            }
          />
          <label className="toggle-row">
            <span>{t('sync.enableSyncToggle')}</span>
            <input
              type="checkbox"
              checked={syncEnabled}
              onChange={(e) => setSyncEnabled(e.target.checked)}
            />
          </label>
          <div className="api-key-actions">
            <button type="submit" className="btn-secondary" disabled={busy}>
              {t('sync.saveConfigBtn')}
            </button>
          </div>
        </form>

        {status?.configured && !status.signedIn && (
          <div className="skill-approval-box">
            <h4>{t('sync.accountAuthTitle')}</h4>
            <div className="api-key-input-row">
              <input
                type="email"
                className="api-key-input"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('sync.emailPlaceholder')}
              />
              <input
                type="password"
                className="api-key-input"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('sync.passwordPlaceholder')}
              />
            </div>
            <div className="api-key-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={busy || !email.trim() || !password}
                onClick={() => void handleSignIn()}
              >
                {t('sync.signInBtn')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={busy || !email.trim() || password.length < 6}
                onClick={() => void handleSignUp()}
              >
                {t('sync.signUpBtn')}
              </button>
            </div>
          </div>
        )}

        {status && (
          <div className="memory-chips">
            <span className="cap-badge">
              {t('sync.pendingQueueLabel', { count: status.pendingCount })}
            </span>
            <span className="cap-badge">
              {t('sync.tombstonesLabel', { count: status.tombstoneCount })}
            </span>
            <span className="cap-badge">
              {t('sync.conflictsLabel', { count: status.conflictCount })}
            </span>
            {status.lastSyncedAt && (
              <span className="cap-badge">
                {t('sync.lastSyncLabel')}: {new Date(status.lastSyncedAt).toLocaleString(locale)}
              </span>
            )}
          </div>
        )}

        {status?.signedIn && (
          <div className="api-key-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => void handleSyncNow()}
            >
              {t('sync.syncNowBtn')}
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busy}
              onClick={() => void handleSignOut()}
            >
              {t('sync.signOutBtn')}
            </button>
          </div>
        )}
      </div>

      {/* 4. Conflict Resolution Panel (§14.3) */}
      {conflicts.length > 0 && (
        <div className="api-key-card">
          <h4>{t('sync.conflictPanelTitle')}</h4>
          <p className="api-key-desc">{t('sync.conflictPanelDesc')}</p>
          <div className="tasks-list">
            {conflicts.map((c) => (
              <div key={c.id} className="skill-approval-box">
                <div className="task-title-row">
                  <strong>
                    {c.entityType} · {c.entityId.slice(0, 8)}
                  </strong>
                  <span className="task-status-badge">{c.reason}</span>
                </div>
                <p className="api-key-desc">
                  Local (v{c.local.version}) · {new Date(c.local.updatedAt).toLocaleString(locale)}
                  {c.local.deletedAt ? ' [DELETED]' : ''}
                </p>
                <p className="api-key-desc">
                  Remote (v{c.remote.version}) ·{' '}
                  {new Date(c.remote.updatedAt).toLocaleString(locale)}
                  {c.remote.deletedAt ? ' [DELETED]' : ''}
                </p>
                <div className="api-key-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void handleResolveConflict(c.id, 'keep_local')}
                  >
                    {t('sync.keepLocalBtn')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => void handleResolveConflict(c.id, 'keep_remote')}
                  >
                    {t('sync.keepRemoteBtn')}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => void handleResolveConflict(c.id, 'preserve_both')}
                  >
                    {t('sync.preserveBothBtn')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </>
      )}

      {/* 5. Runtime Profiling, Updates & Redacted Crash Reports (§17 Phase 10) */}
      {showDiagnostics && (
      <div className="api-key-card">
        <div className="task-card-header">
          <div>
            <h4>{t('sync.diagnosticsTitle')}</h4>
            <p className="api-key-desc">{t('sync.diagnosticsDesc')}</p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => void refreshSyncState()}
          >
            {t('sync.refreshProfileBtn')}
          </button>
        </div>

        {profile && (
          <>
            <div className="memory-chips">
              <span className="cap-badge">v{profile.appVersion}</span>
              <span className="cap-badge">Electron {profile.electronVersion}</span>
              <span className="cap-badge">
                {t('sync.startupMetric', { ms: profile.startupMs })}
              </span>
              <span className="cap-badge">
                {t('sync.memoryMetric', { rss: profile.memoryRssMb, heap: profile.heapUsedMb })}
              </span>
              <span className="cap-badge">
                {t('sync.displaysMetric', { count: profile.displays.length })}
              </span>
            </div>

            <label className="toggle-row">
              <span>{t('sync.crashReportingToggle')}</span>
              <input
                type="checkbox"
                checked={profile.crashReportingEnabled}
                onChange={(e) => {
                  void window.electronAPI.diagnostics
                    .setCrashReportingEnabled(e.target.checked)
                    .then(() => refreshSyncState());
                }}
              />
            </label>

            <div className="api-key-actions">
              <span className="api-key-desc">
                {t('sync.crashCountLabel', { count: profile.crashReportCount })}
              </span>
              {profile.crashReportCount > 0 && (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    void window.electronAPI.diagnostics
                      .clearCrashReports()
                      .then(() => refreshSyncState());
                  }}
                >
                  {t('sync.clearCrashesBtn')}
                </button>
              )}
            </div>
          </>
        )}

        {updater && (
          <div className="skill-approval-box">
            <div className="task-title-row">
              <strong>{t('sync.updaterTitle')}</strong>
              <span className="task-status-badge">{updater.state}</span>
            </div>
            <p className="api-key-desc">{updater.message}</p>
            <div className="api-key-actions">
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void window.electronAPI.diagnostics
                    .checkForUpdates()
                    .then((next) => setUpdater(next))
                    .finally(() => setBusy(false));
                }}
              >
                {t('sync.checkUpdatesBtn')}
              </button>
              {updater.state === 'available' && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void window.electronAPI.diagnostics
                      .downloadUpdate()
                      .then((next) => setUpdater(next))
                      .finally(() => setBusy(false));
                  }}
                >
                  {t('sync.downloadUpdateBtn')}
                </button>
              )}
              {updater.state === 'downloaded' && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void window.electronAPI.diagnostics.quitAndInstallUpdate()}
                >
                  {t('sync.installUpdateBtn')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

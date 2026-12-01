/**
 * Skills Manager View — Inspect built-in/custom skills, verify permissions & SHA-256
 * hashes, toggle activation, and review custom manifests before approval (§8).
 *
 * @module renderer/features/skills/SkillsView
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillInstallInput } from '../../../shared/types';
import { useMemorySkillsStore } from '../../stores/memory-skills-store';

const EXAMPLE_CUSTOM_MANIFEST = JSON.stringify(
  {
    id: 'notes-helper',
    version: '1.0.0',
    name: 'Markdown Notes Helper',
    nameAr: 'مساعد ملاحظات ماركداون',
    description: 'Reads approved note folders and drafts structured summaries.',
    descriptionAr: 'يقرأ مجلدات الملاحظات المعتمدة وينشئ ملخصات منظمة.',
    instructions: 'Only read Markdown notes from approved directories and summarize key bullets.',
    supportedTaskTypes: ['notes', 'docs'],
    requiredTools: ['list_directory', 'read_file'],
    requiredScopes: ['files:read'],
    source: 'local',
    expectedHash: '1b5b8c3155f820311a80e0a91bd1178d61bafb7a9a312daf63e2a0c43d651358',
  },
  null,
  2
);

export default function SkillsView() {
  const { t, i18n } = useTranslation();
  const {
    skills,
    feedback,
    refreshSkills,
    toggleSkill,
    installSkill,
    uninstallSkill,
    clearFeedback,
  } = useMemorySkillsStore();

  const [showInstaller, setShowInstaller] = useState(false);
  const [manifestJson, setManifestJson] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<SkillInstallInput | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    void refreshSkills();
  }, [refreshSkills]);

  const isEn = i18n.language === 'en';

  const handleInspectManifest = () => {
    setParseError(null);
    clearFeedback();
    try {
      const parsed = JSON.parse(manifestJson) as Partial<SkillInstallInput>;
      if (!parsed.id || !parsed.name || !parsed.description || !parsed.instructions) {
        setParseError(t('skills.invalidJsonError'));
        return;
      }
      setPendingApproval({
        id: parsed.id,
        version: parsed.version || '1.0.0',
        name: parsed.name,
        nameAr: parsed.nameAr,
        description: parsed.description,
        descriptionAr: parsed.descriptionAr,
        instructions: parsed.instructions,
        supportedTaskTypes: Array.isArray(parsed.supportedTaskTypes) ? parsed.supportedTaskTypes : [],
        requiredTools: Array.isArray(parsed.requiredTools) ? parsed.requiredTools : [],
        requiredScopes: Array.isArray(parsed.requiredScopes) ? parsed.requiredScopes : [],
        inputSchema: parsed.inputSchema,
        outputSchema: parsed.outputSchema,
        source: parsed.source === 'third_party' ? 'third_party' : 'local',
        expectedHash: parsed.expectedHash,
      });
    } catch {
      setParseError(t('skills.invalidJsonError'));
    }
  };

  const handleConfirmInstall = async () => {
    if (!pendingApproval) return;
    const ok = await installSkill(pendingApproval, true);
    if (ok) {
      setPendingApproval(null);
      setManifestJson('');
      setShowInstaller(false);
    }
  };

  return (
    <div className="tasks-view">
      <div className="task-card-header">
        <div>
          <h2>{t('skills.title')}</h2>
          <p className="api-key-desc">{t('skills.subtitle')}</p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setShowInstaller(!showInstaller);
            setPendingApproval(null);
            setParseError(null);
          }}
        >
          {showInstaller ? t('skills.hideInstallerBtn') : t('skills.installCustomBtn')}
        </button>
      </div>

      {feedback && (
        <div
          className={`settings-feedback ${
            feedback.ok ? 'settings-feedback-ok' : 'settings-feedback-err'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" className="chat-error-dismiss" onClick={clearFeedback}>
            ✕
          </button>
        </div>
      )}

      {showInstaller && (
        <div className="api-key-card">
          <div className="task-card-header">
            <h4>{t('skills.installCustomBtn')}</h4>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setManifestJson(EXAMPLE_CUSTOM_MANIFEST)}
            >
              {t('skills.loadExampleBtn')}
            </button>
          </div>
          <textarea
            className="memory-textarea skill-json-area"
            rows={7}
            value={manifestJson}
            onChange={(e) => {
              setManifestJson(e.target.value);
              setPendingApproval(null);
            }}
            placeholder={t('skills.manifestPlaceholder')}
          />
          {parseError && <div className="settings-feedback settings-feedback-err">{parseError}</div>}

          {!pendingApproval ? (
            <div className="api-key-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!manifestJson.trim()}
                onClick={handleInspectManifest}
              >
                {t('skills.inspectManifestBtn')}
              </button>
            </div>
          ) : (
            <div className="skill-approval-box">
              <h4>{t('skills.approvalTitle')}</h4>
              <p className="api-key-desc">{t('skills.approvalNote')}</p>
              <div className="memory-chips">
                <span className="task-status-badge">
                  {pendingApproval.id} (v{pendingApproval.version})
                </span>
                <span className="cap-badge">
                  {pendingApproval.source === 'third_party'
                    ? t('skills.thirdPartyBadge')
                    : t('skills.localBadge')}
                </span>
              </div>
              <p className="api-key-desc">
                <strong>{t('skills.requestedToolsLabel')}</strong>:{' '}
                {(pendingApproval.requiredTools ?? []).join(', ') || t('skills.noToolsRequired')}
              </p>
              <p className="api-key-desc">
                <strong>{t('skills.requestedScopesLabel')}</strong>:{' '}
                {(pendingApproval.requiredScopes ?? []).join(', ') || 'none'}
              </p>
              {pendingApproval.expectedHash && (
                <p className="api-key-desc">
                  <strong>{t('skills.hashLabel')}</strong>: <code>{pendingApproval.expectedHash}</code>
                </p>
              )}
              <div className="api-key-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleConfirmInstall()}
                >
                  {t('skills.approveInstallBtn')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPendingApproval(null)}
                >
                  {t('skills.cancelBtn')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="settings-content">
        <div className="characters-grid">
          {skills.map((skill) => {
            const isExpanded = expandedId === skill.id;
            const sourceLabel =
              skill.source === 'builtin'
                ? t('skills.builtinBadge')
                : skill.source === 'third_party'
                  ? t('skills.thirdPartyBadge')
                  : t('skills.localBadge');

            return (
              <div
                key={skill.id}
                className={`character-card ${skill.enabled ? 'character-card-active' : ''}`}
              >
                <div className="character-card-body">
                  <div className="api-key-title-row">
                    <h4>{isEn ? skill.name : skill.nameAr}</h4>
                    <span className="cap-badge">v{skill.version}</span>
                  </div>

                  <div className="memory-chips">
                    <span className="task-status-badge">{sourceLabel}</span>
                    <span
                      className={`api-key-status ${
                        skill.validationStatus === 'verified'
                          ? 'api-key-status-ok'
                          : 'api-key-status-missing'
                      }`}
                    >
                      {skill.validationStatus === 'verified'
                        ? t('skills.verifiedBadge')
                        : t('skills.unverifiedBadge')}
                    </span>
                  </div>

                  <p className="api-key-desc">{isEn ? skill.description : skill.descriptionAr}</p>

                  {isExpanded && (
                    <div className="skill-details-box">
                      <p className="api-key-desc">
                        <strong>{t('skills.requestedToolsLabel')}:</strong>{' '}
                        {skill.requiredTools.join(', ') || t('skills.noToolsRequired')}
                      </p>
                      <p className="api-key-desc">
                        <strong>{t('skills.requestedScopesLabel')}:</strong>{' '}
                        {skill.requiredScopes.join(', ') || 'none'}
                      </p>
                      <p className="api-key-desc">
                        <strong>{t('skills.hashLabel')}:</strong>{' '}
                        <code>{skill.integrityHash.slice(0, 16)}...</code>
                      </p>
                      <pre className="knowledge-snippet">{skill.instructions}</pre>
                    </div>
                  )}
                </div>

                <div className="api-key-actions">
                  <button
                    type="button"
                    className={skill.enabled ? 'btn-primary' : 'btn-secondary'}
                    disabled={!skill.enabled && skill.validationStatus !== 'verified'}
                    title={
                      !skill.enabled && skill.validationStatus !== 'verified'
                        ? t('skills.quarantinedHint')
                        : undefined
                    }
                    onClick={() => void toggleSkill(skill.id, !skill.enabled)}
                  >
                    {skill.enabled
                      ? t('skills.enabledLabel')
                      : skill.validationStatus !== 'verified'
                        ? t('skills.quarantinedLabel')
                        : t('skills.disabledLabel')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setExpandedId(isExpanded ? null : skill.id)}
                  >
                    {isExpanded ? t('skills.hideDetailsBtn') : t('skills.inspectBtn')}
                  </button>
                  {skill.source !== 'builtin' && (
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => void uninstallSkill(skill.id)}
                    >
                      {t('skills.uninstallBtn')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

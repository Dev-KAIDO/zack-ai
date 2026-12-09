/**
 * Settings View — 9-group configuration architecture (§10):
 *  1. AI Providers & Models (+ Routing & Local AI)
 *  2. Voice & Language
 *  3. Companion & Characters
 *  4. Memory & Knowledge
 *  5. Skills & Extensions
 *  6. Privacy & Permissions
 *  7. Appearance & Performance
 *  8. Storage, Sync & Backup
 *  9. About, Diagnostics & Updates
 *
 * @module renderer/features/settings/SettingsView
 */

import React, { useEffect, useState } from 'react';
import {
  Brain,
  Cpu,
  Database,
  Info,
  MessageSquare,
  Mic,
  Orbit,
  Palette,
  Puzzle,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { QualityTier } from '../../../shared/types';
import { setAppLanguage, type SupportedLanguage } from '../../i18n';
import { useChatStore } from '../../stores/chat-store';
import { Select } from '../../components/ui';
import MemoryView from '../memory/MemoryView';
import SkillsView from '../skills/SkillsView';
import ApiKeySettings from './ApiKeySettings';
import CompanionSettings from './CompanionSettings';
import PrivacyAndSyncSettings from './PrivacyAndSyncSettings';
import RoutingAndLocalSettings from './RoutingAndLocalSettings';
import VoiceSettings from './VoiceSettings';

export type SettingsTab =
  | 'providers'
  | 'voice'
  | 'companion'
  | 'memory'
  | 'skills'
  | 'privacy'
  | 'appearance'
  | 'sync'
  | 'about';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  onOpenCast?: () => void;
  onBackToChat?: () => void;
}

export default function SettingsView({
  initialTab = 'providers',
  onOpenCast,
  onBackToChat,
}: SettingsViewProps) {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const { petSettings, updatePetSettings } = useChatStore();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const activeLang: SupportedLanguage = i18n.language === 'en' ? 'en' : 'ar';

  const navItems: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'providers', label: t('settings.tabs.providers'), icon: <Cpu size={16} /> },
    { id: 'voice', label: t('settings.tabs.voice'), icon: <Mic size={16} /> },
    { id: 'companion', label: t('settings.tabs.companion'), icon: <Orbit size={16} /> },
    { id: 'memory', label: t('settings.tabs.memory'), icon: <Brain size={16} /> },
    { id: 'skills', label: t('settings.tabs.skills'), icon: <Puzzle size={16} /> },
    { id: 'privacy', label: t('settings.tabs.privacy'), icon: <ShieldCheck size={16} /> },
    { id: 'appearance', label: t('settings.tabs.appearance'), icon: <Palette size={16} /> },
    { id: 'sync', label: t('settings.tabs.sync'), icon: <Database size={16} /> },
    { id: 'about', label: t('settings.tabs.about'), icon: <Info size={16} /> },
  ];

  return (
    <div className="settings-view">
      <div className="settings-header">
        <h2>{t('settings.title')}</h2>
        {onBackToChat && (
          <button
            type="button"
            className="btn-secondary nav-back-btn"
            onClick={onBackToChat}
          >
            <MessageSquare size={15} aria-hidden="true" />
            <span>{t('settings.backToChat')}</span>
          </button>
        )}
      </div>

      <div className="settings-shell">
        <nav className="settings-tabs-rail" aria-label={t('settings.title')}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-tab-item ${activeTab === item.id ? 'settings-tab-item-active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {activeTab === 'providers' && (
            <div className="settings-stack">
              <ApiKeySettings />
              <RoutingAndLocalSettings />
            </div>
          )}

          {activeTab === 'voice' && (
            <div className="settings-stack">
              <div className="settings-info-card">
                <h3>{t('settings.languageTitle')}</h3>
                <p className="api-key-desc">{t('settings.languageDesc')}</p>
                <div className="language-picker">
                  <button
                    type="button"
                    className={`lang-btn ${activeLang === 'ar' ? 'lang-btn-active' : ''}`}
                    onClick={() => void setAppLanguage('ar')}
                  >
                    {t('settings.langArabic')}
                  </button>
                  <button
                    type="button"
                    className={`lang-btn ${activeLang === 'en' ? 'lang-btn-active' : ''}`}
                    onClick={() => void setAppLanguage('en')}
                  >
                    {t('settings.langEnglish')}
                  </button>
                </div>
              </div>
              <VoiceSettings />
            </div>
          )}

          {activeTab === 'companion' && (
            <CompanionSettings showLanguagePicker={false} onOpenCast={onOpenCast} />
          )}

          {activeTab === 'memory' && <MemoryView />}

          {activeTab === 'skills' && <SkillsView />}

          {activeTab === 'privacy' && <PrivacyAndSyncSettings section="privacy" />}

          {activeTab === 'appearance' && (
            <div className="settings-stack">
              <div className="settings-info-card">
                <h3>{t('settings.appearance.themeTitle')}</h3>
                <p className="api-key-desc">{t('settings.appearance.themeDesc')}</p>
                <div className="toggle-list">
                  <label className="toggle-row">
                    <span>{t('settings.appearance.reducedMotionLabel')}</span>
                    <input
                      type="checkbox"
                      checked={petSettings.reducedMotion}
                      onChange={(e) => void updatePetSettings({ reducedMotion: e.target.checked })}
                    />
                  </label>
                </div>

                <div className="setting-select-row">
                  <label htmlFor="webgl-quality-select" className="setting-select-label">
                    {t('settings.appearance.qualityLabel')}
                  </label>
                  <Select
                    id="webgl-quality-select"
                    ariaLabel={t('settings.appearance.qualityLabel')}
                    className="chat-mode-select"
                    value={petSettings.qualityTier ?? 'auto'}
                    onChange={(val) =>
                      void updatePetSettings({ qualityTier: val as QualityTier })
                    }
                    minMenuWidth={180}
                    options={[
                      { value: 'auto', label: t('settings.appearance.qualityAuto') },
                      { value: 'high', label: t('settings.appearance.qualityHigh') },
                      { value: 'balanced', label: t('settings.appearance.qualityBalanced') },
                      { value: 'low', label: t('settings.appearance.qualityLow') },
                    ]}
                  />
                </div>
                <p className="api-key-desc">{t('settings.appearance.qualityHint')}</p>
              </div>
            </div>
          )}

          {activeTab === 'sync' && <PrivacyAndSyncSettings section="sync" />}

          {activeTab === 'about' && (
            <div className="settings-stack">
              <div className="settings-info-card">
                <div className="task-card-header">
                  <div>
                    <h3>{t('settings.about.title')}</h3>
                    <p className="api-key-desc">{t('settings.about.desc')}</p>
                    <p className="api-key-desc">{t('settings.about.assetAttribution')}</p>
                  </div>
                  {onOpenCast && (
                    <button type="button" className="btn-secondary" onClick={onOpenCast}>
                      {t('settings.about.companionAction')}
                    </button>
                  )}
                </div>
              </div>
              <PrivacyAndSyncSettings section="diagnostics" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

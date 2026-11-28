/**
 * Settings View — Tabbed configuration center.
 *
 * @module renderer/features/settings/SettingsView
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ApiKeySettings from './ApiKeySettings';
import CompanionSettings from './CompanionSettings';
import RoutingAndLocalSettings from './RoutingAndLocalSettings';
import VoiceSettings from './VoiceSettings';

type SettingsTab = 'api' | 'routing' | 'companion' | 'voice' | 'privacy';

export default function SettingsView() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<SettingsTab>('api');
  const privacyPoints = t('settings.privacyPoints', { returnObjects: true }) as string[];

  return (
    <div className="settings-view">
      <div className="settings-header">
        <h2>{t('settings.title')}</h2>
      </div>

      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab ${activeTab === 'api' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('api')}
        >
          {t('settings.tabs.api')}
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'routing' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('routing')}
        >
          {t('settings.tabs.routing')}
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'companion' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('companion')}
        >
          {t('settings.tabs.companion')}
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'voice' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('voice')}
        >
          {t('settings.tabs.voice')}
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'privacy' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('privacy')}
        >
          {t('settings.tabs.privacy')}
        </button>
      </div>

      <div className="settings-content">
        {activeTab === 'api' && <ApiKeySettings />}
        {activeTab === 'routing' && <RoutingAndLocalSettings />}
        {activeTab === 'companion' && <CompanionSettings />}
        {activeTab === 'voice' && <VoiceSettings />}
        {activeTab === 'privacy' && (
          <div className="settings-info-card">
            <h3>{t('settings.privacyTitle')}</h3>
            <ul>
              {Array.isArray(privacyPoints) &&
                privacyPoints.map((point, idx) => <li key={idx}>{point}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

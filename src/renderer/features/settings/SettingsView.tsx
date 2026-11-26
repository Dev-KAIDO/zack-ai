/**
 * Settings View — Tabbed configuration center.
 *
 * @module renderer/features/settings/SettingsView
 */

import React, { useState } from 'react';
import ApiKeySettings from './ApiKeySettings';

type SettingsTab = 'api' | 'privacy' | 'appearance';

export default function SettingsView() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('api');

  return (
    <div className="settings-view">
      <div className="settings-header">
        <h2>⚙️ الإعدادات</h2>
      </div>

      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab ${activeTab === 'api' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('api')}
        >
          🔑 مفاتيح API والنماذج
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'privacy' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('privacy')}
        >
          🔒 الخصوصية والأمان
        </button>
        <button
          type="button"
          className={`settings-tab ${activeTab === 'appearance' ? 'settings-tab-active' : ''}`}
          onClick={() => setActiveTab('appearance')}
        >
          🪐 الشخصية والمظهر
        </button>
      </div>

      <div className="settings-content">
        {activeTab === 'api' && <ApiKeySettings />}

        {activeTab === 'privacy' && (
          <div className="settings-info-card">
            <h3>🔒 حدود الخصوصية والأمان الحالية</h3>
            <ul>
              <li>تُشفّر مفاتيح API عبر Windows DPAPI (`safeStorage`) ولا تغادر العملية الرئيسية.</li>
              <li>تُحفظ المحادثات محلياً على جهازك فقط عبر IndexedDB / Dexie بدون مزامنة سحابية تلقائية.</li>
              <li>مراقبة الشاشة والمايكروفون والتحكم بالكمبيوتر معطّلة افتراضياً ولم تُفعّل في هذه المرحلة بعد.</li>
            </ul>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="settings-info-card">
            <h3>🪐 شخصية Zack والمظهر</h3>
            <p>
              اللغة الأساسية الحالية: العربية (RTL) مع دعم الإنجليزية تلقائياً في المحادثات.
              ستُضاف خيارات تبديل شخصيات المجموعة الشمسية (الشمس، القمر، الأرض، المريخ) والتحكم بالصوت
              والهدوء في المراحل القادمة حسب الخطة.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

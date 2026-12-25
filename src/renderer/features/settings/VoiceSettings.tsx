/**
 * Voice Settings — Configure STT (Cloud vs Offline), TTS providers,
 * character voice profiles, mic/speaker devices, speed, volume, and barge-in.
 *
 * @module renderer/features/settings/VoiceSettings
 */

import React, { useEffect } from 'react';
import { Volume2, Square, Info, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CHARACTER_CATALOG,
  normalizeCharacterId,
  type CharacterId,
} from '../../../shared/characters/catalog';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';
import { Combobox, Select } from '../../components/ui';

export default function VoiceSettings() {
  const { t, i18n } = useTranslation();
  const {
    settings,
    sttProviders,
    ttsProviders,
    voices,
    inputDevices,
    outputDevices,
    isSpeaking,
    missingLocaleNotice,
    diagnostics,
    error,
    refreshProvidersAndDevices,
    updateSettings,
    speakText,
    stopSpeaking,
    clearError,
  } = useVoiceStore();

  useEffect(() => {
    void refreshProvidersAndDevices();
  }, [refreshProvidersAndDevices]);

  const isEn = i18n.language === 'en';
  const openAiProvider = ttsProviders.find((p) => p.id === 'openai-tts');
  const cloudTtsReady = Boolean(settings.cloudTtsOptIn) && Boolean(openAiProvider?.isAvailable);
  const usableVoices = voices.filter(
    (v) => v.providerId !== 'openai-tts' || cloudTtsReady
  );
  const arVoices = usableVoices.filter((v) => v.locale.toLowerCase().startsWith('ar'));
  const enVoices = usableVoices.filter((v) => v.locale.toLowerCase().startsWith('en'));
  const showMissingArNotice =
    missingLocaleNotice === 'ar' || (usableVoices.length > 0 && !cloudTtsReady && arVoices.length === 0);
  const selectedTtsProvider = ttsProviders.find((p) => p.id === settings.ttsProviderId);
  const showCloudOptInWarning =
    settings.ttsProviderId === 'openai-tts' && !settings.cloudTtsOptIn;
  const showCloudMissingKeyWarning =
    settings.ttsProviderId === 'openai-tts' &&
    Boolean(settings.cloudTtsOptIn) &&
    selectedTtsProvider != null &&
    !selectedTtsProvider.isAvailable;

  const handleCharacterVoiceChange = (
    charId: CharacterId,
    field: 'voiceIdAr' | 'voiceIdEn',
    value: string
  ) => {
    const currentMap = settings.characterVoices ?? {};
    const prevEntry = currentMap[charId] ?? {};
    void updateSettings({
      characterVoices: {
        ...currentMap,
        [charId]: {
          ...prevEntry,
          [field]: value,
        },
      },
    });
  };

  const handleTestVoice = () => {
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    const lang = i18n.language === 'en' ? 'en' : 'ar';
    const sample = lang === 'en' ? t('voice.testSampleEn') : t('voice.testSampleAr');
    const activeChar = normalizeCharacterId(useChatStore.getState().petSettings.activeCharacterId);
    void speakText(sample, lang, activeChar);
  };

  return (
    <div className="companion-settings">
      <div className="settings-info-card">
        <div className="approval-header">
          <div>
            <h3>{t('voice.title')}</h3>
            <p className="api-key-desc">{t('voice.subtitle')}</p>
          </div>
          <button
            type="button"
            className="btn-secondary nav-back-btn"
            onClick={() => void refreshProvidersAndDevices()}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{t('voice.refreshDevices')}</span>
          </button>
        </div>

        {error && (
          <div className="chat-error">
            <span>⚠️ {error}</span>
            <button type="button" className="chat-error-dismiss" onClick={clearError}>
              {t('chat.dismissError')}
            </button>
          </div>
        )}

        {/* STT Provider */}
        <div className="voice-field">
          <span className="voice-label">{t('voice.sttLabel')}</span>
          <Select
            className="chat-model-select"
            ariaLabel={t('voice.sttLabel')}
            value={settings.sttProviderId}
            onChange={(val) => void updateSettings({ sttProviderId: val })}
            options={sttProviders.map((p) => ({
              value: p.id,
              label: `${p.name} — ${p.isCloud ? t('voice.cloudBadge') : t('voice.localBadge')}`,
            }))}
          />
          <p className="api-key-desc">{t('voice.sttCloudRequirementNotice')}</p>
        </div>

        {/* TTS Provider & Voice */}
        <div className="voice-field">
          <span className="voice-label">{t('voice.ttsLabel')}</span>
          <Select
            className="chat-model-select"
            ariaLabel={t('voice.ttsLabel')}
            value={settings.ttsProviderId}
            onChange={(val) => void updateSettings({ ttsProviderId: val })}
            options={[
              { value: 'auto', label: t('voice.autoProviderOption') },
              ...ttsProviders.map((p) => ({
                value: p.id,
                label: `${p.name} — ${p.isCloud ? t('voice.cloudBadge') : t('voice.localBadge')}`,
              })),
            ]}
          />
          {showCloudOptInWarning && (
            <div className="settings-feedback" role="note">
              <Info size={14} aria-hidden="true" /> {t('voice.ttsCloudOptInWarning')}
            </div>
          )}
          {showCloudMissingKeyWarning && (
            <div className="settings-feedback" role="note">
              <Info size={14} aria-hidden="true" /> {t('voice.ttsCloudMissingKeyWarning')}
            </div>
          )}
        </div>

        <div className="voice-field">
          <span className="voice-label">{t('voice.voiceProfileLabel')}</span>
          <Combobox
            className="chat-model-select"
            ariaLabel={t('voice.voiceProfileLabel')}
            value={settings.voiceId}
            onChange={(val) => void updateSettings({ voiceId: val })}
            searchPlaceholder={t('chat.modelSearchPlaceholder')}
            options={[
              { value: '', label: t('voice.autoVoiceOption') },
              ...usableVoices.map((v) => ({
                value: v.id,
                label: `${v.name} (${v.locale})`,
              })),
            ]}
          />
        </div>

        {/* Audio Devices */}
        <div className="voice-field">
          <span className="voice-label">{t('voice.inputDeviceLabel')}</span>
          <Select
            className="chat-model-select"
            ariaLabel={t('voice.inputDeviceLabel')}
            value={settings.inputDeviceId}
            onChange={(val) => void updateSettings({ inputDeviceId: val })}
            options={[
              { value: 'default', label: t('voice.defaultDevice') },
              ...inputDevices.map((d) => ({
                value: d.deviceId,
                label: d.label,
              })),
            ]}
          />
        </div>

        <div className="voice-field">
          <span className="voice-label">{t('voice.outputDeviceLabel')}</span>
          <Select
            className="chat-model-select"
            ariaLabel={t('voice.outputDeviceLabel')}
            value={settings.outputDeviceId}
            onChange={(val) => void updateSettings({ outputDeviceId: val })}
            options={[
              { value: 'default', label: t('voice.defaultDevice') },
              ...outputDevices.map((d) => ({
                value: d.deviceId,
                label: d.label,
              })),
            ]}
          />
        </div>

        {/* Speed & Volume Sliders */}
        <div className="voice-sliders">
          <label className="voice-slider-row">
            <span>
              {t('voice.speedLabel')} {settings.speed.toFixed(1)}x
            </span>
            <input
              type="range"
              min="0.7"
              max="1.5"
              step="0.1"
              value={settings.speed}
              onChange={(e) => void updateSettings({ speed: Number(e.target.value) })}
            />
          </label>

          <label className="voice-slider-row">
            <span>
              {t('voice.volumeLabel')} {Math.round(settings.volume * 100)}%
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.volume}
              onChange={(e) => void updateSettings({ volume: Number(e.target.value) })}
            />
          </label>
        </div>

        {/* Behavior Toggles */}
        <div className="toggle-list">
          <label className="toggle-row">
            <span>{t('voice.autoSpeakLabel')}</span>
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => void updateSettings({ autoSpeak: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('voice.pushToTalkLabel')}</span>
            <input
              type="checkbox"
              checked={settings.pushToTalk}
              onChange={(e) => void updateSettings({ pushToTalk: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('voice.bargeInLabel')}</span>
            <input
              type="checkbox"
              checked={settings.bargeIn}
              onChange={(e) => void updateSettings({ bargeIn: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('voice.noiseSuppressionLabel')}</span>
            <input
              type="checkbox"
              checked={settings.noiseSuppression}
              onChange={(e) => void updateSettings({ noiseSuppression: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>{t('voice.cloudTtsOptInLabel')}</span>
            <input
              type="checkbox"
              checked={Boolean(settings.cloudTtsOptIn)}
              onChange={(e) => void updateSettings({ cloudTtsOptIn: e.target.checked })}
            />
          </label>
        </div>

        <p className="api-key-desc">
          <strong>{t('voice.cloudTtsOptInTitle')}:</strong> {t('voice.cloudTtsOptInDesc')}
        </p>

        {settings.outputDeviceId !== 'default' && (
          <p className="api-key-desc">{t('voice.browserDeviceLimitationNote')}</p>
        )}

        <div className="api-key-actions">
          <button type="button" className="btn-primary" onClick={handleTestVoice}>
            {isSpeaking ? (
              <>
                <Square size={14} aria-hidden="true" /> {t('voice.stopSpeakingBtn')}
              </>
            ) : (
              <>
                <Volume2 size={14} aria-hidden="true" /> {t('voice.testVoiceBtn')}
              </>
            )}
          </button>
          <span className="cap-badge">
            {t('voice.testTargetBadge', {
              device:
                outputDevices.find((d) => d.deviceId === settings.outputDeviceId)?.label ??
                t('voice.defaultDevice'),
            })}
          </span>
        </div>
      </div>

      {showMissingArNotice && (
        <div className="settings-feedback" role="note">
          <Info size={14} aria-hidden="true" /> {t('voice.missingArabicSapiNotice')}
        </div>
      )}

      {/* Per-Character AR/EN Voice Overrides */}
      <div className="settings-info-card">
        <h3>{t('voice.characterVoicesTitle')}</h3>
        <p className="api-key-desc">{t('voice.characterVoicesDesc')}</p>

        <div className="char-voice-list">
          {CHARACTER_CATALOG.map((char) => {
            const override = settings.characterVoices?.[char.id] ?? {};
            const charLabel = isEn ? char.localizedName.en : char.localizedName.ar;
            return (
              <div key={char.id} className="char-voice-row">
                <div className="char-voice-head">
                  <strong>{charLabel}</strong>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    onClick={() => {
                      if (isSpeaking) {
                        stopSpeaking();
                      } else {
                        const sample = isEn ? char.greetingEn : char.greetingAr;
                        void speakText(sample, isEn ? 'en' : 'ar', char.id);
                      }
                    }}
                  >
                    <Volume2 size={12} aria-hidden="true" />{' '}
                    {isSpeaking ? t('voice.stopSpeakingBtn') : t('voice.previewCharVoiceBtn')}
                  </button>
                </div>

                <div className="char-voice-selects">
                  <div className="voice-field">
                    <span className="voice-label">{t('voice.arabicVoiceLabel')}</span>
                    <Combobox
                      className="chat-model-select"
                      ariaLabel={`${charLabel} - ${t('voice.arabicVoiceLabel')}`}
                      value={override.voiceIdAr ?? ''}
                      onChange={(val) =>
                        handleCharacterVoiceChange(char.id, 'voiceIdAr', val)
                      }
                      searchPlaceholder={t('chat.modelSearchPlaceholder')}
                      options={[
                        { value: '', label: t('voice.autoVoiceOption') },
                        ...(arVoices.length > 0 ? arVoices : usableVoices).map((v) => ({
                          value: v.id,
                          label: `${v.name} (${v.locale})`,
                        })),
                      ]}
                    />
                  </div>

                  <div className="voice-field">
                    <span className="voice-label">{t('voice.englishVoiceLabel')}</span>
                    <Combobox
                      className="chat-model-select"
                      ariaLabel={`${charLabel} - ${t('voice.englishVoiceLabel')}`}
                      value={override.voiceIdEn ?? ''}
                      onChange={(val) =>
                        handleCharacterVoiceChange(char.id, 'voiceIdEn', val)
                      }
                      searchPlaceholder={t('chat.modelSearchPlaceholder')}
                      options={[
                        { value: '', label: t('voice.autoVoiceOption') },
                        ...(enVoices.length > 0 ? enVoices : usableVoices).map((v) => ({
                          value: v.id,
                          label: `${v.name} (${v.locale})`,
                        })),
                      ]}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Voice Pipeline Diagnostics (STT & TTS Stages) */}
      <div className="settings-info-card">
        <h3>{t('voice.diagnosticsTitle')}</h3>
        {diagnostics.length === 0 ? (
          <p className="api-key-desc">{t('voice.diagnosticsEmpty')}</p>
        ) : (
          <div className="tasks-list">
            {[...diagnostics].reverse().slice(0, 10).map((d, idx) => (
              <div key={`${d.timestamp}-${d.stage}-${idx}`} className="audit-row">
                <span className="cap-badge">{d.stage}</span>
                {d.providerId && <span className="cap-badge">{d.providerId}</span>}
                {d.locale && <span className="cap-badge">{d.locale}</span>}
                {typeof d.byteLength === 'number' && d.byteLength > 0 && (
                  <span className="cap-badge">{d.byteLength} B</span>
                )}
                {typeof d.durationMs === 'number' && (
                  <span className="cap-badge">{d.durationMs} ms</span>
                )}
                <span className="api-key-desc">
                  {d.error ?? d.warning ?? d.resolvedVoiceId ?? d.diagnosticReason ?? ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

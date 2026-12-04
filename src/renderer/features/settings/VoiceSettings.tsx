/**
 * Voice Settings — Configure STT (Cloud vs Offline), TTS providers,
 * character voice profiles, mic/speaker devices, speed, volume, and barge-in.
 *
 * @module renderer/features/settings/VoiceSettings
 */

import React, { useEffect } from 'react';
import { Volume2, Square, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CHARACTER_CATALOG,
  normalizeCharacterId,
  type CharacterId,
} from '../../../shared/characters/catalog';
import { useChatStore } from '../../stores/chat-store';
import { useVoiceStore } from '../../stores/voice-store';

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
  const arVoices = voices.filter((v) => v.locale.toLowerCase().startsWith('ar'));
  const enVoices = voices.filter((v) => v.locale.toLowerCase().startsWith('en'));
  const showMissingArNotice =
    missingLocaleNotice === 'ar' || (voices.length > 0 && arVoices.length === 0);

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
            className="btn-secondary"
            onClick={() => void refreshProvidersAndDevices()}
          >
            {t('voice.refreshDevices')}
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
          <label className="voice-label">{t('voice.sttLabel')}</label>
          <select
            className="chat-model-select"
            value={settings.sttProviderId}
            onChange={(e) => void updateSettings({ sttProviderId: e.target.value })}
          >
            {sttProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.isCloud ? t('voice.cloudBadge') : t('voice.localBadge')}
              </option>
            ))}
          </select>
          <p className="api-key-desc">{t('voice.sttCloudRequirementNotice')}</p>
        </div>

        {/* TTS Provider & Voice */}
        <div className="voice-field">
          <label className="voice-label">{t('voice.ttsLabel')}</label>
          <select
            className="chat-model-select"
            value={settings.ttsProviderId}
            onChange={(e) => void updateSettings({ ttsProviderId: e.target.value })}
          >
            <option value="auto">{t('voice.autoProviderOption')}</option>
            {ttsProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.isCloud ? t('voice.cloudBadge') : t('voice.localBadge')}
              </option>
            ))}
          </select>
        </div>

        <div className="voice-field">
          <label className="voice-label">{t('voice.voiceProfileLabel')}</label>
          <select
            className="chat-model-select"
            value={settings.voiceId}
            onChange={(e) => void updateSettings({ voiceId: e.target.value })}
          >
            <option value="">{t('voice.autoVoiceOption')}</option>
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.locale})
              </option>
            ))}
          </select>
        </div>

        {/* Audio Devices */}
        <div className="voice-field">
          <label className="voice-label">{t('voice.inputDeviceLabel')}</label>
          <select
            className="chat-model-select"
            value={settings.inputDeviceId}
            onChange={(e) => void updateSettings({ inputDeviceId: e.target.value })}
          >
            <option value="default">{t('voice.defaultDevice')}</option>
            {inputDevices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="voice-field">
          <label className="voice-label">{t('voice.outputDeviceLabel')}</label>
          <select
            className="chat-model-select"
            value={settings.outputDeviceId}
            onChange={(e) => void updateSettings({ outputDeviceId: e.target.value })}
          >
            <option value="default">{t('voice.defaultDevice')}</option>
            {outputDevices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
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
        </div>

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
                  <label className="voice-field">
                    <span className="voice-label">{t('voice.arabicVoiceLabel')}</span>
                    <select
                      className="chat-model-select"
                      value={override.voiceIdAr ?? ''}
                      onChange={(e) =>
                        handleCharacterVoiceChange(char.id, 'voiceIdAr', e.target.value)
                      }
                    >
                      <option value="">{t('voice.autoVoiceOption')}</option>
                      {(arVoices.length > 0 ? arVoices : voices).map((v) => (
                        <option key={`${char.id}-ar-${v.id}`} value={v.id}>
                          {v.name} ({v.locale})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="voice-field">
                    <span className="voice-label">{t('voice.englishVoiceLabel')}</span>
                    <select
                      className="chat-model-select"
                      value={override.voiceIdEn ?? ''}
                      onChange={(e) =>
                        handleCharacterVoiceChange(char.id, 'voiceIdEn', e.target.value)
                      }
                    >
                      <option value="">{t('voice.autoVoiceOption')}</option>
                      {(enVoices.length > 0 ? enVoices : voices).map((v) => (
                        <option key={`${char.id}-en-${v.id}`} value={v.id}>
                          {v.name} ({v.locale})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

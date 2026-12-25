/**
 * Provider-Scoped Accessible Model Picker (AUD-002, §6, §11).
 *
 * Replaces cross-provider raw `<select>` dropdowns with a keyboard-navigable
 * deep-space popover displaying:
 *  - Auto Smart Routing default
 *  - Strictly configured providers, each grouped separately with ONLY its models
 *  - Friendly display names, context size, and real capabilities (raw ID tucked in details)
 *
 * @module renderer/components/chat/ModelPicker
 */

import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Cpu, Search, Settings, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ProviderInfo, RoutingMode } from '../../../shared/types';
import { OverlayPortal } from '../ui';

interface ModelPickerProps {
  providers: ProviderInfo[];
  routingMode: RoutingMode;
  selectedProviderId: string;
  selectedModelId: string;
  disabled?: boolean;
  onSelectAuto: () => void;
  onSelectModel: (providerId: string, modelId: string) => void;
  onOpenProvidersSettings: () => void;
}

export default function ModelPicker({
  providers,
  routingMode,
  selectedProviderId,
  selectedModelId,
  disabled,
  onSelectAuto,
  onSelectModel,
  onOpenProvidersSettings,
}: ModelPickerProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showTechIds, setShowTechIds] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isEn = i18n.language === 'en';
  const configuredProviders = useMemo(
    () => providers.filter((p) => p.isConfigured && p.models.length > 0),
    [providers]
  );

  const totalModels = configuredProviders.reduce((acc, p) => acc + p.models.length, 0);

  const activeSummary = useMemo(() => {
    if (routingMode === 'auto') {
      return t('chat.autoRouteOption');
    }
    const prov = configuredProviders.find((p) => p.id === selectedProviderId);
    const mod = prov?.models.find((m) => m.id === selectedModelId);
    if (prov && mod) {
      return `${isEn ? prov.name : prov.nameAr} · ${mod.name}`;
    }
    return t('chat.autoRouteOption');
  }, [routingMode, configuredProviders, selectedProviderId, selectedModelId, isEn, t]);

  const query = search.trim().toLowerCase();

  return (
    <div className="model-picker-wrap">
      <button
        ref={triggerRef}
        id="model-select"
        type="button"
        className="model-picker-trigger"
        disabled={disabled}
        aria-label={`${t('chat.modelLabel')} ${activeSummary}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!open) setSearch('');
          setOpen((o) => !o);
        }}
      >
        <Cpu size={14} aria-hidden="true" />
        <span className="model-picker-trigger-label">{activeSummary}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`ui-select-chevron ${open ? 'ui-chevron-open' : ''}`}
        />
      </button>

      <OverlayPortal
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        role="listbox"
        ariaLabel={t('chat.modelLabel')}
        align="start"
        preferredWidth={360}
        minWidth={268}
        maxWidth={400}
        preferredMaxHeight={400}
        gap={8}
        initialFocusRef={totalModels > 6 ? searchInputRef : undefined}
        className="model-picker-popover"
      >
          {totalModels > 6 && (
            <div className="model-picker-search-wrap">
              <Search size={13} className="sidebar-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                className="sidebar-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('chat.modelSearchPlaceholder')}
              />
            </div>
          )}

          <button
            type="button"
            role="option"
            aria-selected={routingMode === 'auto'}
            className={`model-picker-item ${routingMode === 'auto' ? 'model-picker-item-active' : ''}`}
            onClick={() => {
              onSelectAuto();
              setOpen(false);
            }}
          >
            <div className="model-picker-item-main">
              <Sparkles size={14} aria-hidden="true" />
              <div>
                <strong>{t('chat.autoRouteOption')}</strong>
                <div className="model-picker-sub">{t('chat.autoRouteDesc')}</div>
              </div>
            </div>
            {routingMode === 'auto' && <Check size={14} aria-hidden="true" />}
          </button>

          {configuredProviders.length === 0 ? (
            <div className="model-picker-empty">
              <p>{t('chat.noConfiguredProvidersPicker')}</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setOpen(false);
                  onOpenProvidersSettings();
                }}
              >
                <Settings size={13} aria-hidden="true" />
                <span>{t('chat.openApiSettings')}</span>
              </button>
            </div>
          ) : (
            <div className="model-picker-groups">
              {configuredProviders.map((prov) => {
                const provName = isEn ? prov.name : prov.nameAr;
                const matchingModels = prov.models.filter(
                  (m) =>
                    !query ||
                    m.name.toLowerCase().includes(query) ||
                    m.id.toLowerCase().includes(query) ||
                    provName.toLowerCase().includes(query)
                );
                if (matchingModels.length === 0) return null;

                return (
                  <div key={prov.id} className="model-picker-group">
                    <div className="model-picker-group-label">{provName}</div>
                    {matchingModels.map((m) => {
                      const isSelected =
                        routingMode === 'manual' &&
                        selectedProviderId === prov.id &&
                        selectedModelId === m.id;
                      return (
                        <button
                          key={`${prov.id}::${m.id}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          className={`model-picker-item ${isSelected ? 'model-picker-item-active' : ''}`}
                          onClick={() => {
                            onSelectModel(prov.id, m.id);
                            setOpen(false);
                          }}
                        >
                          <div className="model-picker-item-col">
                            <div className="model-picker-item-head">
                              <strong>{m.name}</strong>
                              <span className="cap-badge" dir="ltr">
                                {Math.round(m.contextWindow / 1000)}K
                              </span>
                            </div>
                            <div className="model-caps">
                              {m.capabilities.isLocal && <span className="cap-badge">Local</span>}
                              {m.capabilities.vision && <span className="cap-badge">Vision</span>}
                              {m.capabilities.functionCalling && (
                                <span className="cap-badge">Tools</span>
                              )}
                              {m.capabilities.reasoningTier === 'high' && (
                                <span className="cap-badge">High Reasoning</span>
                              )}
                            </div>
                            {showTechIds && (
                              <code className="model-tech-code" dir="ltr">
                                {m.id}
                              </code>
                            )}
                          </div>
                          {isSelected && <Check size={14} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {configuredProviders.length > 0 && (
            <div className="model-picker-footer">
              <button
                type="button"
                className="chat-error-dismiss"
                onClick={() => setShowTechIds((v) => !v)}
              >
                {showTechIds ? t('apiKeys.hideTechIds') : t('apiKeys.showTechIds')}
              </button>
            </div>
          )}
      </OverlayPortal>
    </div>
  );
}

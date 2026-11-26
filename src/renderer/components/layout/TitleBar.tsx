/**
 * Custom Title Bar — Frameless window controls
 *
 * Provides: drag area, minimize, maximize/restore, close buttons
 * Uses Electron IPC via contextBridge
 */

import React, { useState, useEffect } from 'react';

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    // Check initial state
    window.electronAPI?.window.isMaximized().then(setIsMaximized);

    // Listen for changes
    const cleanup = window.electronAPI?.window.onMaximizeChange?.(setIsMaximized);
    return () => cleanup?.();
  }, []);

  return (
    <div className="title-bar">
      {/* Drag region */}
      <div className="title-bar-drag">
        <span className="title-bar-logo">🪐</span>
        <span className="title-bar-text">Zack AI</span>
      </div>

      {/* Window controls */}
      <div className="title-bar-controls">
        <button
          className="title-btn title-btn-minimize"
          onClick={() => window.electronAPI?.window.minimize()}
          aria-label="Minimize"
        >
          <svg width="12" height="12" viewBox="0 0 12 12">
            <rect x="1" y="5.5" width="10" height="1" fill="currentColor" />
          </svg>
        </button>

        <button
          className="title-btn title-btn-maximize"
          onClick={() => window.electronAPI?.window.maximize()}
          aria-label={isMaximized ? 'Restore' : 'Maximize'}
        >
          {isMaximized ? (
            <svg width="12" height="12" viewBox="0 0 12 12">
              <rect x="2" y="0" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
              <rect x="0" y="2" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 12 12">
              <rect x="1" y="1" width="10" height="10" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          )}
        </button>

        <button
          className="title-btn title-btn-close"
          onClick={() => window.electronAPI?.window.close()}
          aria-label="Close"
        >
          <svg width="12" height="12" viewBox="0 0 12 12">
            <line x1="1" y1="1" x2="11" y2="11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="11" y1="1" x2="1" y2="11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}


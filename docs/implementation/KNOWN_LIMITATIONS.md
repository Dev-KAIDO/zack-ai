# Zack AI — Known Limitations & Environment Notes

- **Baseline Snapshot:** `a11a7354fb6a20530c5e0f39662f15bf456d2ff4` (`0.1.0`)
- **Last Verified:** `2026-12-19` (Post-Phase 8 Release Verification)

---

## 1. Host Environment & Packaging Notes
1. **`npm 11.20.0` `allow-scripts` Postinstall Restriction:** Clean `npm ci` runs on environments where `allow-scripts` is unset skip lifecycle install scripts (`electron@35.7.5`, `esbuild@0.25.12`). On such systems, verify/extract the cached Electron binary or approve install scripts before running Electron tests/builds.
2. **Inherited `ELECTRON_RUN_AS_NODE=1` Shell Variable:** Parent IDE/runner terminals on Windows set `ELECTRON_RUN_AS_NODE=1`. Direct test or app launches from those shells must unset `ELECTRON_RUN_AS_NODE` (`tests/e2e/electron-startup.e2e.test.ts` clears it automatically).
3. **Unsigned Windows NSIS Executable (`signAndEditExecutable=false`):** `release\Zack AI Setup 0.1.0.exe` compiles cleanly with `warningsAsErrors: true` (`nsis`), but is unsigned because no Authenticode code-signing certificate is configured in the local build environment. Windows SmartScreen warnings apply until signed with a publisher certificate for public distribution.
4. **Host Windows Speech Packs (`ar-*` Absent on Test Machine):** This Windows 10 host (`10.0.19045`) installs only `en-US` local SAPI (`Microsoft David Desktop`, `Microsoft Zira Desktop`) and Chromium speech voices (`David`, `Mark`, `Zira`). Offline Arabic TTS is unavailable unless Windows Arabic speech packs are installed, which Zack AI now discloses immediately in **Settings -> Voice & Language** without masking via un-consented cloud voices.
5. **Single Physical Display & Simulated Scaling Matrix:** Live verification ran on a Windows 10 host with one physical display (`1536×864` at `1.25×` native scaling), augmented by live Chromium scaling runs at `1.0` (`100%`), `1.25` (`125%`), and `1.5` (`150%`). Multi-monitor negative coordinates are verified in unit tests (`tests/unit/pet-bounds.test.ts`); physical second-monitor hot-unplug and Windows 11 physical hardware were not attached during verification.

---

## 2. Intentional Product & Security Boundaries
1. **Legacy Binary Office Formats (`.doc`, `.xls`, `.ppt`):** Intentionally rejected with contextual validation stage & conversion guidance (`src/shared/files/capability-registry.ts`); raw legacy binary blobs are never passed to text parsers.
2. **Live Cloud LLM / Gemini STT / Public Web Queries:** Offline automated checks mock external network calls or run against isolated local servers; live cloud model replies, Gemini audio STT transcription, and public HTTPS search require user API keys, physical microphone permission, and active internet access.
3. **Windows UI Automation Partial Coverage:** Custom-rendered third-party apps (games, canvas-based tools) may expose incomplete UIA element trees; Zack AI reports unavailable nodes transparently and relies on visual inspection frames with explicit confirmation before actions.
4. **Chrome Web Speech Custom Output Device Routing:** Browser Web Speech API (`speechSynthesis`) plays through the Windows default audio output device rather than custom `setSinkId` speakers; this hardware API constraint is shown inline in `VoiceSettings.tsx` (`browserDeviceLimitationNote`).

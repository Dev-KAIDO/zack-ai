# Changelog

All notable changes to **Zack AI** are documented in this file.

## [0.1.0-evolution] — Phases 0–8 Verified Desktop Companion Evolution (`2026-12-19`)

- **Phases 1–2 — Transparent Companion Overlay, DPI Stability & Autonomous Patrol (`main-window.ts`, `tray.ts`, `pet-window.ts`, `pet-handlers.ts`, `overlay-motion.ts`, `pet/main.ts`, `CompanionSettings.tsx`):**
  - Preserved close-to-tray hide on window close vs explicit Tray Exit shutdown, zero-alpha DWM corners over white wallpapers, and integer DPI-safe positioning eliminating `340×360` <-> `338×358` size oscillation on Windows scaling.
  - Added anti-repetition safe quadrant memory, natural idle dwell cadences, manual drag priority cooldown (`25s`), hover pause, and `workArea`-clamped boundary guards (`pet-bounds.test.ts` `9/9`).
- **Phase 3 — Instant Pre-Warmed 3D Textures, Orbital Separation & Expressive 3D Eyes (`eye-system.ts`, `body-builder.ts`, `OrbitalShowroomEngine.ts`, `orbital-math.ts`, `OrbitalShowroom.tsx`, `texture-manifest.ts`):**
  - Added texture pre-warming (`prewarmCelestialTextures`), pulled rear orbits inward (`0.42`) with `elevationY: 0.82` elevation to prevent solar/sub-moon limb occlusion, expanded `.orbital-showroom-stage` height cleanly, and sculpted curved organic 3D irises across all 6 celestial companions (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`).
- **Phase 4 — Deep-Space Milky Way Backdrop, Smoked Glass UI & Overlay Hygiene (`tokens.css`, `ui-primitives.css`, `globals.css`, `Tooltip.tsx`, `App.tsx`, `ChatView.tsx`):**
  - Refined calm diagonal Milky Way starfield (`prefers-reduced-motion` compliant), four glass elevation tiers (`base`/`elevated`/`floating`/`modal`), keyboard-nav-gated `Tooltip` dismissal eliminating sticky tooltips, `OverlayPortal` viewport/RTL flipping, and full Chat scroll + draft restoration across Settings navigation (`ui-overlay-positioning.test.ts` `5/5`).
- **Phase 5 — Computer Assistance Inside Chat (`computer-use/`, `computer-handlers.ts`, `computer-store.ts`, `ChatScreenBar.tsx`, `ScreenAssistPickerModal.tsx`, `ChatView.tsx`):**
  - Excluded Zack's own `BrowserWindow`s (`getOwnWindowSourceIds()`) from screen pickers, redacted UIA password fields (`automationId` check + Electron/WinForms UIA traversal), added `classifyComputerActionRisk` + Zack window action blocking, added TTL/stop screenshot buffer clearing, and integrated `Inspect once` / `Start temporary observation` + inline countdown/pause/stop controls directly inside Chat (`computer-use-safety.test.ts` `8/8`).
- **Phase 6 — Unified Files & PDF Study Integration (`capability-registry.ts`, `document-parser.ts`, `docs-handlers.ts`, `document-store.ts`, `ChatAttachmentsBar.tsx`, `StudyView.tsx`):**
  - Removed standalone empty-state `المذاكرة وPDF` clutter in favor of one unified File/Attachment workflow with contextual post-drop actions, DOCX table cell spacing, UTF-8 BOM stripping, stage-tagged parser diagnostics, Supported Formats `<Dialog>`, and `pdfjs-dist/legacy/build` migration fixing Chromium 134 `Uint8Array.prototype.toHex` crashes (`file-capabilities-and-parsers.test.ts` `6/6`).
- **Phase 7 — Assistant Capabilities, Web Prompt-Injection Defense & Voice Reliability (`web-research-tool.ts`, `chat-store.ts`, `voice-store.ts`, `audio-engine.ts`, `VoiceSettings.tsx`):**
  - Wrapped `web_search` / `web_fetch_page` and prompt web injections in `<untrusted_web_results>` / `<untrusted_web_page>` delimiters with breakout escaping, preserved partial streamed replies with speaker attribution on `cancelStream()`, added async synthesis cancellation tokens (`activeSpeakGeneration`) preventing `stopSpeaking`/`bargeIn` races, cleaned up `MediaRecorder` tracks on error, reported explicit Chromium speech-idle errors instead of silent resets, hooked `devicechange`/`voiceschanged` device refresh, separated unavailable cloud OpenAI voices from missing-local-Arabic notices, and surfaced inline opt-in warnings (`voice-service.test.ts` `12/12`, `assistant-capabilities-e2e.test.ts` `7/7`).
- **Phase 8 — Regression Matrix, Compact Height Adaptation & Windows NSIS Packaging (`globals.css`, `release/`, `docs/implementation/`):**
  - Fixed `@media (max-height: 690px)` vertical hero fitting on compact `1024×640` and `150% DPI` screens (`docOverflow: false` across `100%`, `125%`, `150%`), validated persistence across cold restarts, audited `103/103` IPC sender guards and sandboxed `BrowserWindow`s, built `release/win-unpacked/Zack AI.exe` and `release/Zack AI Setup 0.1.0.exe` (`electron-builder`), and published full Phase 0–8 verification docs.

## [Unreleased] — Visual Immersion, Camera Calibration, Organic Eyes, DPI Motion & Audio CSP Pass (2026-12-06)

- **Layered Deep-Space Backdrop & Frosted Glass System (`tokens.css`, `globals.css`, `ui-primitives.css`, `App.tsx`):** Added an app-wide multi-layer deep-space nebula, twinkling starfield, and gentle shooting-star backdrop paired with translucent smoky silver/charcoal glass panels, cool top-left to warm copper specular highlights, clean scrollbar margins, and `reducedMotion` suppression.
- **Borderless Chat Hero & Resilient Navigation (`CelestialViewport.tsx`, `ChatView.tsx`, `SettingsView.tsx`, `Sidebar.tsx`, `CharactersView.tsx`, `chat-store.ts`):** Added `presentationMode="hero"` (`transparentBackground` + borderless CSS) so welcome planets, rings, and coronas float directly in space; added persistent `Chat` sidebar navigation and `Back to Chat` header actions preserving active conversation, `composerDraft`, and open contextual drawers (`study`, `tasks`, `computer`); fixed provider-specific API key placeholders (`AIza...`, `sk-...`, `sk-ant-...`) with clean RTL/LTR bidi display (`ApiKeySettings.tsx`, `en.ts`, `ar.ts`).
- **Stage-Responsive Orbital Showroom & Instant Pre-Texture Shading (`orbital-math.ts`, `OrbitalShowroomEngine.ts`, `OrbitalShowroom.tsx`, `body-builder.ts`):** Added `computeOrbitalCameraFraming` scaling camera depth dynamically to viewport aspect ratios (`1280×720` to `1920×1080`) without clipping giant planets or Saturn's rings, upgraded multi-ring brass/starlight orbital guides & ticks, added restrained corner HUD observatory telemetry pills (`OBSERVATORY · BAY 01`, axial tilt & classification), restricted dock focus strictly to clicks/keyboard activation (removing `onMouseEnter` and `onFocus` jumps), capped showroom texture decode at `1K`, and eliminated pre-texture milky white shell artifacts (`primaryColor` fallback & `opacity: 0` unmasked cloud layer until alpha texture arrives).
- **Organic Pigment-Integrated Celestial Eyes & Single-Context Compare (`eye-system.ts`, `catalog.ts`, `CelestialComparisonEngine.ts`, `CelestialComparisonGrid.tsx`):** Shrunk orbital eye radii ~40% (`0.068 * eyeScale`), removed protruding bezel torus rings, flattened curvature protrusion, calibrated body-harmonized sclera palettes across all 6 companions (`sun`, `moon`, `earth`, `mars`, `saturn`, `neptune`), and replaced 6 concurrent compare `WebGLRenderer`s with a single-context `CelestialComparisonEngine` eliminating multi-context GPU eviction.
- **Windows DPI-Tolerant Pet Glide & Preview Control (`pet-handlers.ts`, `CompanionSettings.tsx`, `ipc-channels.ts`, `main-preload.ts`):** Added `movePetWindowSafely` using `setPosition` within `±4px` fractional Windows DPI rounding tolerance and deduplicating unchanged integer coordinates, plus an interactive `Preview movement` (`اختبار الحركة`) action in `CompanionSettings`.
- **Voice CSP Media Fix & Honest Audio Telemetry (`src/renderer/index.html`, `audio-engine.ts`, `VoiceSettings.tsx`, `en.ts`, `ar.ts`):** Added `media-src 'self' blob:;` to strict renderer CSP unblocking offline `WindowsSapiTTSProvider` WAV playback and optional OpenAI audio blobs, displayed the active output device badge alongside the test button, guarded WAV playback against duplicate error/done settlement, surfaced honest diagnostics/UI notice when zero Arabic OS speech voices are installed, and added a fast idle guard on unresponsive system speech synthesizers.

## [Unreleased] — Companion Evolution Phases 1–6: 6-Companion Solar Cast, 3D Eyes, Overlay Precision, Message Toolbar & Deep-Space Frosted Glass UI

### Phase 5: Global Deep-Space Night-Sky & Frosted Glass UI (`tokens.css`, `globals.css`)
- **Milky Way Night-Sky & Subtle Starfield:** Updated `tokens.css` (`color-scheme: dark`, WCAG AA muted contrast, frosted glass primitives `--glass-edge`, `--glass-sheen`, `--glass-pill-active`) and `globals.css` with a quiet diagonal galactic nebula and CSP-safe SVG pinpoint starlight layer honoring `reducedMotion`.
- **Frosted Pill Navigation, Smoked Popovers & Clean Scrollbars:** Upgraded active sidebar/settings tabs to pill highlights, gave `ModelPicker` & composer tool popovers smoked translucent glass backdrops (`backdrop-filter: blur(18px)`), unified thin dark scrollbars across all panels/code/tables, and eliminated leftover neon-blue dashboard tints across all views.

### Phase 4: Message Toolbar, XSS-Safe Markdown & STT/TTS Hardening (`MarkdownRenderer.tsx`, `ChatView.tsx`, `chat-store.ts`, `voice-store.ts`, `audio-engine.ts`, `tts-windows.ts`)
- **Working Message Actions & History Integrity:** Added `Copy` with confirmation feedback, `Regenerate`, inline `Edit & Resend` (backed by deterministic `updateMessageContent` / `deleteMessagesByIds` Dexie transactions without duplicate assistant responses), and live streaming `Stop` with preserved per-message `characterId`/`providerId`/`modelName` attribution.
- **Zero-HTML-Injection Markdown Renderer:** Implemented block & inline parsing (headings, lists, blockquotes, horizontal rules, tables with scroll overflow, strictly `http/https/mailto`-allowlisted links, RTL/LTR `dir="auto"`, and `dir="ltr"` fenced code blocks with copy button).
- **STT Push-to-Talk & 6-Companion TTS:** Prevented sticky mic hardware during rapid PTT release (`pendingCancelRecording` + `setPointerCapture`), added track disconnection detection and localized mic error mapping (`resolveMicErrorMessage`), kept transcripts editable in the composer before sending, disclosed Gemini Cloud STT internet requirement in `VoiceSettings`, and wired XML-escaped Windows SAPI SSML pitch/rate control across all 6 characters.

### Phase 3: Desktop Companion Overlay Window Framing, Sizing, Bounded Motion & Smart Bubbles (`overlay-motion.ts`, `pet-window.ts`, `pet-handlers.ts`, `src/pet/`, `CompanionSettings.tsx`)
- **Transparent Frame & Corona Fix:** Replaced invalid `RGB > Alpha` `AdditiveBlending` in `shaders.ts` atmosphere/corona shaders with premultiplied-alpha-safe `CustomBlending`, called explicit `setClearColor(0x000000, 0)` on transparent `CelestialSceneEngine` renders, expanded `cameraDistanceFactor` headroom, and set Windows `#00000000` / `thickFrame: false` / `roundedCorners: false`.
- **Size Presets, Safe Patrol & Edge-Aware Bubbles:** Added `petSize` (`small`, `medium`, `large`) with visual center preservation, bounded corner/edge patrol waypoints yielding immediately (`25s` manual cooldown) to drag/clicks and honoring `focus`/`quiet`/`hidden`/`reducedMotion`, and screen/eye-safe top/bottom bubble positioning with configurable delay and auto-extended reading duration.

### Phase 2: 6-Companion Solar Catalog & Integrated 3D Orbital Eyes (`catalog.ts`, `eye-system.ts`, `body-builder.ts`, `shaders.ts`, `OrbitalShowroomEngine.ts`)
- **Expanded Cast to 6 Bodies:** Added local CC BY 4.0 `2K`/`1K`/`512` WebP textures for **Saturn** (including `ring_1k.webp` radial Cassini-division transparency) and **Neptune** alongside `sun`, `moon`, `earth`, and `mars` (`docs/assets/ASSET_SOURCES.md`).
- **Sculpted 3D Eyes & Celestial Refinements:** Built contoured 3D orbital eyes (`eye-system.ts`) anchored to `tiltGroup` with natural blinking, pointer gaze tracking, and mood-specific eyelid expressions; tuned `sun` scale (`0.94`) & photospheric granulation contrast so eyes read clearly; added explicitly labeled stylized Phobos/Deimos orbital accents on `mars`.

### Phase 1: Per-Message Speaker Attribution, Voice Precedence & Visible Attachment Errors (`chat-store.ts`, `service.ts`, `document-store.ts`, `docs-handlers.ts`)
- Persisted captured `characterId`/`providerId`/`modelId`/`modelName` per assistant turn across mid-stream switches with deterministic legacy fallback, formalized 5-step TTS provider precedence + non-private ring diagnostics, surfaced `waitForBrowserVoices` enumeration and attachment IPC/validation errors in visible banners, and expanded regression tests (`26` suites / `112` tests).

## [Unreleased] — Phase 8: Branded NSIS Installer, Arabic RTL Localization & Release Quality

### Branded Windows Installer & Localization (`AUD-021`, `docs/decisions/004-windows-installer.md`)
- **Space-Themed NSIS Artwork & Multi-Res Icons (`build/`):** Generated uncompressed 24-bit `BI_RGB` installer bitmaps (`installerSidebar.bmp` & `uninstallerSidebar.bmp` 164×314, `installerHeader.bmp` & mirrored `installerHeaderRtl.bmp` 150×57) and updated multi-resolution `build/icon.ico` (`16–256px`) + `build/icon.png` (`512×512`) derived from bundled Solar System Scope CC BY 4.0 textures (`docs/assets/ASSET_SOURCES.md`).
- **Bilingual Arabic RTL / English LTR Setup (`package.json`, `build/installer.nsh`):** Enabled `installerLanguages: ["en", "ar"]`, `displayLanguageSelector: true`, `unicode: true`, and `multiLanguageInstaller: true` with `electronDist: "node_modules/electron/dist"`. Authored UTF-8 BOM `build/installer.nsh` mapping `MUI_HEADERIMAGE_BITMAP_RTL` / `MUI_HEADERIMAGE_UNBITMAP_RTL` and deterministic `ZackInstallModeShow` / `un.ZackInstallModeShow` NSIS page callbacks for LCID `1025` (resolving upstream `assistedMessages.yml` missing Arabic translations without triggering compiler warning `6030`).
- **Safe User-Data Preservation on Uninstall:** Explicitly enforced `deleteAppDataOnUninstall: false` and added an interactive `customUnInstall` `MessageBox` (`MB_DEFBUTTON2`, defaulting to **No**) in English and Arabic so local chats, preferences, and encrypted keys in `%APPDATA%` remain preserved during upgrades, silent uninstalls, and standard uninstalls unless explicitly requested.
- **Verification & Release Hygiene (`tests/unit/installer-and-release.test.ts`, `tests/e2e/electron-startup.e2e.test.ts`, `README.md`, `README.ar.md`):** Added release asset/BOM/config verification unit tests, compiled `release/Zack AI Setup 0.1.0.exe` (114.5 MB) with `warningsAsErrors: true` (`--config.win.signAndEditExecutable=false`), stabilized cold parallel startup E2E timeout headroom (`25s`), and updated bilingual documentation to reflect Three.js 3D companions, Option A catalog alignment, and current suite coverage.

## [Unreleased] — Phase 7: Iterative Agent Replan Loop, Bounded Command Runner & Semantic Computer-Use Verification

### Iterative Agent & Bounded Command Security (`AUD-003`, `AUD-004`)
- **Iterative Observe/Verify/Replan Loop (`src/main/agent/orchestrator.ts`):** Added bounded recovery replanning (`replanSteps`, up to `MAX_REPLAN_ATTEMPTS = 2` within `maxSteps`), logging `agent_replan` audit events cleanly while never bypassing security denials or user approval rejections.
- **Policy-Gated Bounded Command Runner (`src/main/tools/workspace-command-tool.ts`, `permission-policy.ts`, `TasksView.tsx`):** Added `run_workspace_command` disabled by default (`commandExecutionEnabled = false`), requiring explicit opt-in toggle + interactive `high`-risk confirmation, strict allowlist (`npm`, `npx`, read-only `git`, `node --version`, `pytest`, `python`, `cargo`, `dotnet`), `shell: false`, `path-guard` approved `cwd`, stripped secrets env, `32 KB` output limit, and `[2s, 30s]` timeout with abort termination.

### Controlled Observation HUD & Pre/Post UIA Semantic Verification (`AUD-005`, `AUD-006`)
- **Semantic Verification Engine (`src/main/computer-use/semantic-verifier.ts`, `service.ts`):** Verifies post-action foreground window focus and pre/post UI Automation control deltas, preventing false positives when the wrong window is focused or UI controls stay unchanged and reporting structured fallback when UIA is unavailable.
- **Controlled Interval Observation (`session-manager.ts`, `ComputerAssistView.tsx`, `App.tsx`):** Added bounded `intervalSeconds` observation modes (`Manual`, `15s`, `30s`, `60s`), window-preferred warnings for full-screen sources, live capture counters in the persistent Stop/Pause HUD banner, and semantic check details under `actionResult`.

## [Unreleased] — Phase 6: Character Emotion, Localized Prompts, Voice & Desktop 3D Unification

### Personality Prompts, Voice & Speech Telemetry (`AUD-010`, `AUD-011`, `AUD-012`)
- **Localized Character Prompts (`src/shared/characters/catalog.ts`, `chat-store.ts`, `StudyView.tsx`):** `buildCharacterSystemPrompt` now selects Arabic or English personality instructions based on active UI language while preserving conversation history across companion switches.
- **Per-Character TTS Voice Wiring & Fallback (`service.ts`, `tts-windows.ts`, `voice-handlers.ts`, `VoiceSettings.tsx`, `voice-store.ts`):** Connected character rate/pitch defaults and per-character AR/EN voice overrides across synthesis and Orbital Showroom previews, plus an explicit notice when Windows SAPI lacks Arabic voices (`browser-speech` OneCore fallback).
- **Speech Luminescence Telemetry (`speech-telemetry.ts`, `audio-engine.ts`, `ChatView.tsx`):** Maps viseme timing or explicitly labeled approximate RMS/speech-boundary envelopes (`'rms-envelope-approx'`, `'speech-boundary-approx'`) directly onto 3D atmosphere & corona luminescence.

### Separated Behavior Layers & Unified `petWindow` (`§8`, `AUD-013`)
- **Behavior Layer (`src/shared/celestial/behavior-engine.ts`):** Clean separation between `CompanionEmotion`, `CelestialAnimationState`, and policy-gated `evaluateCompanionBehavior` honoring `Focus`, `Quiet`, `Hidden`, `Muted`, and Quiet Hours rules.
- **Desktop Companion 3D Unification (`src/pet/main.ts`, `src/pet/index.html`, `package.json`):** Migrated the transparent always-on-top desktop overlay window onto the shared Three.js `CelestialSceneEngine` (with 2D fallback, click-through transparency outside the globe hit circle, drag clamping, Obsidian/Brass speech bubble) and retired/uninstalled `pixi.js` cleanly.

## [Unreleased] — Phase 5: Orbital Character Showroom Carousel

### 3D Orbital Carousel, Kinematics & Accessibility (`§4`)
- **Shared 3D Body Builder & Orbital Kinematics (`body-builder.ts`, `orbital-math.ts`):** Extracted unified mesh/shader/texture construction so `CelestialSceneEngine` and `OrbitalShowroomEngine` share PBR materials with zero duplication, plus circular shortest-path slot wrapping and elliptical perspective scaling.
- **Multi-Body 3D Carousel Engine (`src/shared/celestial/OrbitalShowroomEngine.ts`):** Renders the focused companion prominently in foreground depth while siblings orbit calmly behind/beside it along a curved orbital track, supporting 3D raycast click picking, horizontal drag snapping, context-loss recovery, and WebGL fallback.
- **Accessible Orbital Showroom UI (`OrbitalShowroom.tsx`, `CharactersView.tsx`):** Replaced static companion grid cards with a curved interactive carousel, Stationary HUD controls, hover/focus dock tabs, emotion & voice previews, horizontal trackpad / `Shift+Wheel` rotation (without hijacking vertical scroll), ARIA live status announcements, and a full 2D perspective arc fallback.

## [Unreleased] — Phase 4: True 3D Celestial Scene Engine & Licensed Asset Pipeline

### 3D Engine, Custom Shaders & Option A Brand Migration (`AUD-013`, `AUD-014`)
- **Option A Brand Migration (`src/shared/characters/catalog.ts`, `preferences-store.ts`):** Zack AI is the overarching companion brand carried by **Sun**, **Moon**, **Earth** (primary default), and **Mars**; legacy `'zack'` preferences migrate cleanly to `'earth'`, and each celestial body uses a decoupled data-driven `CelestialCharacterDefinition` schema (ready for future Solar System additions such as Neptune or ringed planets with zero UI/engine rewrites).
- **Licensed CC-BY-4.0 Asset Pipeline (`src/renderer/assets/celestial/`, `docs/assets/ASSET_SOURCES.md`):** Bundled local `2K` / `1K` / `512px` equirectangular WebP surface maps for Sun, Moon, Earth (including cloud alpha layer, city night map, calibrated PBR roughness & continental normal map), and Mars from Solar System Scope (NASA-derived data, CC BY 4.0) with recorded SHA-256 checksums.
- **Reusable Three.js Kernel (`src/shared/celestial/`):** Added framework-agnostic `CelestialSceneEngine`, deep-space `DeepSpaceStarfield`, GLSL shaders (Fresnel atmospheric limb scattering + aurora rim, animated solar photosphere convection granulation & coronal halo), quality tier resolver (`Auto / High / Balanced / Low`), WebGL context-loss recovery, lifecycle pause, and clean `dispose()`.
- **Accessible 3D Companion Viewports & Fallbacks (`CelestialViewport.tsx`, `ChatView.tsx`, `CharactersView.tsx`, `SettingsView.tsx`):** Integrated real 3D spheres into the chat welcome hero, collapsible active companion header strip, and companion inspection stage with automatic 2D textured spherical fallback if WebGL is unavailable, plus live Quality Tier settings under Appearance & Performance.

## [Unreleased] — Phase 3: Provider-First Settings, Capability Accuracy & Model Routing

### Provider Capabilities & Model Routing (`AUD-001`)
- **Centralized Capability Catalog (`src/main/providers/capability-catalog.ts`):** Eliminated blanket `true` capability assumptions in Gemini (`parseGeminiListedModels`), Ollama (`inferOllamaModelInfo`), OpenAI, and Anthropic adapters.
- **Discovery & Live Probing (`gemini-adapter.ts`, `openai-adapter.ts`, `anthropic-adapter.ts`, `ollama-adapter.ts`):** Added `/models` catalog intersection for OpenAI/Anthropic during `configure()` and `refreshModels()`, plus `/api/show` probing for Ollama real capabilities & context lengths.
- **Capability Guards & Plain-Language Explanations (`router.ts`):** Added `RoutingDecision.modelName`, plain-language selection explanations, and capability mismatch protection when manual models lack required vision/tool support.

### Provider-Scoped Model Pickers (`AUD-002`)
- **Custom Provider-Scoped Picker (`src/renderer/components/chat/ModelPicker.tsx`, `ChatView.tsx`):** Replaced flat cross-provider `<select>` with a searchable, keyboard-accessible popover showing ONLY configured providers in distinct sections, friendly model names, and expandable technical IDs.
- **Provider-First Settings (`ApiKeySettings.tsx`, `RoutingAndLocalSettings.tsx`):** Conceals model catalogs behind unconfigured provider cards until configured, scopes per-task dropdowns to `<optgroup>` configured providers only, and uses `<details>` for raw model IDs.

## [Unreleased] — Phase 2: Unified Chat Composer, File Capabilities & PDF/Knowledge RAG

### Composer, Attachments & Vision Pipeline
- **File Capability Registry (`src/shared/files/capability-registry.ts`):** Honest size-bounded classification across PDF (50 MB), PNG/JPG/WEBP images (10 MB), Office OOXML `.docx`/`.pptx`/`.xlsx` (15 MB), and UTF-8 text/code files (2 MB), with clear localized limitations for legacy binary or unsupported files.
- **Bounded Main-Process Document Parser (`src/main/files/document-parser.ts`, `src/main/ipc/docs-handlers.ts`, `main-preload.ts`):** Added zero-dependency decompression-bounded OOXML ZIP/XML extractor, NUL-byte binary rejection, and `docs:pickFiles` / `docs:parseFile` IPC handlers supporting OS dialogs, drag & drop, and clipboard image paste.
- **Vision Attachment Routing & Consent (`src/main/ipc/ai-handlers.ts`, `ChatView.tsx`):** Enabled validated base64 `images` passthrough across Gemini/OpenAI/Anthropic/Ollama adapters with explicit user consent prompt before sending attached images.
- **Per-Conversation Document Persistence (`database.ts` Dexie v4, `document-store.ts`):** Added `attachedDocs` table syncing attachments cleanly across conversation switches and deletion.

### PDF Study RAG, OCR Fallback & Citations (`AUD-007`, `AUD-008`, `AUD-009`)
- **Multi-Page Retrieval (`src/shared/documents/pdf-retrieval.ts`, `StudyView.tsx`):** Replaced single-page ~5k truncation with full-document chunking & IDF/phrase retrieval (`Whole Document` vs `Current Page` scope), plus Flashcards & Definitions study modes.
- **Scanned Page Detection & Vision OCR (`AUD-008`):** Flags empty-text pages (`< 25` chars) and provides user-triggered Vision OCR extraction (`canvas` -> PNG via configured vision model) or honest offline/unavailable fallback notice.
- **Citation Grounding (`AUD-009`):** Validates returned page citations against extracted page bounds & text tokens, rendering clickable verified page jump pills and warning badges for unverified references.

### Knowledge Base Hybrid RAG & Opt-In Memory Curation (`AUD-015`, `AUD-016`, `AUD-017`)
- **Hybrid BM25/IDF Knowledge Index (`src/main/knowledge/service.ts`):** Added overlapping chunking (`40` lines / `8` overlap), binary NUL-byte skipping, expanded safe code/config extensions, and BM25/IDF + phrase + filename scoring while remaining isolated from Personal Memory.
- **End-to-End Chat & Agent Integration (`chat-store.ts`, `orchestrator.ts`, `src/main/index.ts`):** Wired opt-in Local Knowledge RAG into Chat replies (with clickable source provenance pills) and `AgentOrchestrator` planning (`relevantKnowledgeText`).
- **Opt-In Memory Suggestions (`src/shared/memory/candidate-extractor.ts`, `ChatView.tsx`):** Extracts preference/project candidates after chat turns (skipping secrets & excluded chats) into user-approved Save/Edit/Dismiss cards without silent persistence.

## [Unreleased] — Phase 1: Information Architecture & P0 Security/CI Gates

### Security & Trust (`P0`)
- **`AUD-018` Fail-Closed Skill Integrity (`src/main/skills/service.ts`, `src/renderer/features/skills/SkillsView.tsx`):**
  - Rejects `third_party` skills missing a valid 64-char SHA-256 `expectedHash` with audit log denial (`skill_integrity_missing`).
  - Quarantines `local` custom manifests lacking `expectedHash` (`validationStatus: 'unverified'`, `enabled: false`, `approvedByUser: false`).
  - Re-verifies stored `integrityHash` and `'verified'` status on both `SkillsService.toggle(id, true)` and `getEnabledSkill(id)` plus startup migration quarantine (`ensureBuiltinsSeeded`), catching post-install tampering.
  - Added genuine SHA-256 example manifest digest and quarantined toggle guard in `SkillsView`.
- **`AUD-019` Honest Privacy & Cloud Data Disclosures (`src/renderer/i18n/locales/en.ts`, `ar.ts`, `ChatView.tsx`):**
  - Removed stale Phase-1 copy claiming microphone capture, screen monitoring, and computer assistance were disabled.
  - Added clear 4-tier privacy boundaries contrasting Main-only OS `safeStorage` secrets, unencrypted local IndexedDB persistence, cloud provider prompt/attachment/screen payload transmission, and opt-in permissions.
  - Added dismissible first-use Cloud AI disclosure banner (`zack.cloudDisclosureAck.v1`) in `ChatView`.
- **`AUD-020` Build-Before-E2E CI Enforcement (`.github/workflows/ci.yml`, `tests/e2e/electron-startup.e2e.test.ts`):**
  - Reordered CI workflow to execute `npm run build` before `npm test`.
  - Updated E2E harness so `CI=true` / `REQUIRE_E2E=1` on Windows fails loudly instead of silently skipping when `dist-electron/main/index.js` is absent.

### Information Architecture & Design System (`Phase 1 Track 1B`)
- **Deep-Space Obsidian & Celestial Brass Tokens:** Created `src/renderer/styles/tokens.css`, refined contrast and surface hierarchy in `src/renderer/styles/globals.css`, enforced `focus-visible` rings, and wired `[data-reduced-motion]` + `prefers-reduced-motion` support.
- **Icon Consistency:** Installed `lucide-react` and replaced emoji icons in `TitleBar`, `Sidebar`, `ChatView`, `App` capture/mic banners, and `SettingsView`.
- **Conversation-First Sidebar (`Sidebar.tsx`, `App.tsx`):** Consolidated permanent navigation to New Conversation, Conversation Search + History, Companion Cast shortcut, and Settings.
- **Contextual Chat Drawers:** Exposed PDF & Study (`StudyView`), Agent Tasks (`TasksView`), and Screen Assistance (`ComputerAssistView`) as contextual side-by-side drawers triggered directly from `ChatView` with live pending-approval and active-capture indicators.
- **9-Group Settings Architecture (`SettingsView.tsx`, `PrivacyAndSyncSettings.tsx`, `CompanionSettings.tsx`):** Reorganized Settings into 9 groups: Providers & Models (+ Routing), Voice & Language, Companion & Characters, Memory & Knowledge, Skills & Extensions, Privacy & Permissions, Appearance & Performance, Storage/Sync & Backup, and About/Diagnostics & Updates.

## [0.1.0-phase0] — Phase 0: Repository Audit & Design Contract
- Established executed baseline on commit `940eaaf`.
- Created `docs/audit/REMEDIATION_REGISTER.md`, `docs/product/PRODUCT_VISION.md`, and `docs/product/REDESIGN_DECISIONS.md`.

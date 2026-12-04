# Zack AI — Product Vision, Design System & Component Inventory

**Phase:** 0 (Design Contract)  
**Target Platform:** Windows Desktop (`Electron 35` + `React 19` + `Vite 6` + `Three.js` 3D Celestial Stage)  

---

## 1. Product Identity & Core Principles

Zack AI is a **living solar-system Windows desktop AI companion** centered on one unified, deeply capable conversation workspace. Rather than presenting a generic electric-blue multi-tab dashboard paired with a cartoon 2D pet, **the active 3D celestial body itself is the companion**.

### Core Product Principles
1. **Astronomical Reality First (with Integrated Companion Expression):** Every companion body reads immediately as a recognizable, physically inspired celestial object (star, planet, moon) paired with sculpted 3D orbital eyes integrated naturally into each body's lighting and curvature—never flat comic sticker faces or Unicode emojis (`AUD-013`, updated in Evolution Phase 2).
2. **Atmosphere, Eyes & Physics Express Mood:** Personality and emotional cues manifest smoothly through sculpted gaze/blink/eyelid aperture together with celestial light, corona/prominence energy, terminator angle, cloud swirl, rim glow, and subtle motion (`AUD-012`, `AUD-013`, Evolution Phase 2).
3. **One Conversation-First Workspace:** Chat is the hub. Tasks, PDF study, multi-format file analysis, and guided Screen Assistance live inside contextual drawers/tools triggered from the unified composer (`§5`).
4. **Explicit User Control & Honest Trust Boundaries:** Microphone, screen observation, long-term memory extraction, local knowledge indexing, bounded command execution, and cloud provider calls require visible status, clear disclosures, and instant stop controls (`AUD-019`).
5. **Cloud Capability + Local Resilience:** Cloud providers deliver full multimodal reasoning; offline local UI and indexed data always work, while offline AI inference activates *only* when a local runtime (e.g., Ollama) is configured and healthy.

---

## 2. Critical Brand vs. Celestial Cast Mapping Gate (`AUD-014`)

Current code in `src/shared/characters/catalog.ts` defines five entries (`zack`, `sun`, `moon`, `earth`, `mars`), where `zack` is coded as `category: 'companion_planet'` (blue ringed sphere with craters and cartoon face in `src/pet/characters/zack-rig.ts`).

**Architectural Gate Before Phase 4 Texture Production:**
- **Option A (Recommended per Brief §3):** Treat **Zack AI** as the *companion intelligence brand*, embodied by whichever **real Solar System body** the user selects (e.g., launching on **Earth** or **Moon** or **Sun** by default, plus **Mars**, and future **Neptune / Saturn / Venus / Mercury**). No fictional ringed blue planet textures are invented. Existing persisted `activeCharacterId: 'zack'` cleanly migrates to the chosen default real celestial body with an inline release notice.
- **Option B (Requires Explicit User Sign-Off):** Preserve `zack` as a distinct stylized/original exoplanet identity alongside the real solar bodies.

Until confirmed, catalog schemas remain strictly data-driven (`CelestialCharacterDefinition`) and Phase 4 texture acquisition proceeds first on verified real Solar System assets (**Sun, Moon, Earth, Mars**).

---

## 3. Target Celestial Cast & Emotion Architecture (6 Solar Companions + Integrated 3D Eyes)

Emotion, Animation, and Behavior run as **decoupled systems** (`§3`, `§8`):
- **Emotion Vocabulary:** `idle`, `curious`, `thinking`, `speaking`, `happy`, `concerned`, `focused`, `sleepy`, `celebrating`, `listening`, `error`.
- **Animation Vocabulary:** `idle_orbit`, `axial_rotate`, `pulse_speech`, `react_surge`, `celebrate_flare`, `low_power_dormant`.
- **Behavior Modes:** `normal`, `focus` (quiet visual restraint), `quiet` (no proactive sound/interruptions), `hidden` (detached overlay closed; chat companion stage minimized/docked), with full-screen & presentation suppression.

| Celestial Body | Physical Identity | Non-Cartoon Mood & Speech Expressions |
|---|---|---|
| **Sun** (`star`) | Granulated photosphere, limb darkening, layered volumetric corona shell, solar prominence arcs | Warmth & color-temperature shifts, prominence pulse cadence, controlled corona flare on `celebrating`/`speaking`, calm ember dim during `sleepy` |
| **Moon** (`moon`) | Full 3D sphere (never crescent icon) with mare basins, highlands craters, rough regolith normal map, crisp terminator line | Terminator grazing angle shift (`curious`/`thinking`), silver-ice rim backlight during `listening`/`speaking`, subtle orbital regolith glint |
| **Earth** (`planet`) | Continental topography, bathymetric oceans (specular sheen), translucent rotating cloud deck, Rayleigh azure limb | Atmospheric scatter intensity, gentle aurora polar shimmer on `happy`/`celebrating`, slow calm cloud drift in `focused` |
| **Mars** (`planet`) | Iron-oxide basalt & canyon albedo/normal maps, polar frost caps, dusty amber horizon haze, plus optional *stylized companion orbital accent* (Phobos/Deimos arc, clearly distinct from natural rings) | Subtle dust haze glow, warm ochre rim elevation during `speaking`, restrained deep-rust pulse on `concerned`/`error` |
| **Saturn** (`planet`) | Banded golden gas giant (`saturn`) with concentric translucent ring plane (`ring_1k.webp`, Cassini division) | Soft amber rim sheen, serene orbital glide, subtle ring light bounce on `speaking`/`celebrating` |
| **Neptune** (`planet`) | Deep methane-azure ice giant (`neptune`) with equatorial cloud bands & cyan-cobalt atmospheric limb | Crisp azure auroral rim pulse, attentive gaze tracking in `curious`/`thinking` |
| *Further bodies (`venus`, `jupiter`, ...)* | Added strictly via catalog entry + `docs/assets/ASSET_SOURCES.md` texture set + shader parameter preset | Zero character-selector carousel or scene engine rewrites required (`§3`, `§4`) |

---

## 4. Deep-Space Visual Direction & Design Tokens

Replaces the current generic electric-blue wash in `src/renderer/styles/globals.css` (`#0a0a1a`, `#4f8cff`, heavy translucent glass) with a restrained, high-contrast **Deep-Space Obsidian & Celestial Brass** visual system (`§2`, `§11`):

| Token Role | Current (`globals.css` L22-56) | Target Token Value | Design Rule |
|---|---|---|---|
| **Base Void** | `--bg-deep: #0a0a1a` | `--bg-void: #05060a` | Primary canvas & sidebar backdrop; matte obsidian-black to let starlight & planets read naturally |
| **Secondary Abyss** | `--bg-panel: rgba(15,15,40,0.85)` | `--bg-panel: #0b0d15` | Solid/subtle low-glare reading surfaces for chat & settings; reserve `backdrop-filter` for floating drawers/menus only |
| **Elevated Surface** | `--bg-glass: rgba(20,20,60,0.6)` | `--bg-elevated: rgba(16, 19, 30, 0.88)` | Contextual panels, attachments, code blocks, approval cards |
| **Interactive Hover / Active** | `rgba(79,140,255,0.1/0.2)` | `--bg-hover: rgba(226, 232, 244, 0.06)` / `--bg-active: rgba(216, 166, 87, 0.14)` | Crisp subtle elevation without neon blue flooding |
| **Primary Brand Accent** | `--primary: #4f8cff` | `--accent-stellar: #d8a657` *(paired with active celestial tint `--accent-body`)* | Restrained warm stellar gold + spectral body accent (Solar Amber `#e07a38`, Lunar Silver `#cbd5e1`, Earth Azure `#4d88c4`, Mars Rust `#c85a3a`) |
| **Text Hierarchy** | `#f0f0f5` / `#8888aa` / `#555577` | `--text-primary: #f4f1ea` / `--text-secondary: #9aa6be` / `--text-muted: #68758f` | Warm starlight white + cool silver meeting WCAG AA contrast (`>= 4.5:1` for prose) |
| **Semantic Status** | `--danger: #ff4757`, `#ffd700` | `--status-ok: #4caf7d`, `--status-warn: #e2a43b`, `--status-danger: #d9534f` | Clear permission, capture, error, and approval indicators |
| **Hairline Borders** | `rgba(79,140,255,0.15)` + `shadow-glow` | `--border-subtle: rgba(226, 232, 245, 0.09)` / `--border-focus: rgba(216, 166, 87, 0.55)` | Remove ambient blue card glow; use thin crisp separation |
| **Radii & Spacing** | `8 / 12 / 16 / 24px` | `--radius-sm: 6px`, `--radius-md: 10px`, `--radius-lg: 14px` | Architectural precision over pill/bubble excess |
| **Typography & Icons** | Mixed Unicode emoji + `Cairo` / `Inter` | Unified `lucide-react` vector icons + `Cairo` (AR) / `Inter` (EN), base `>= 14px` | Zero emoji as primary navigation icons; accessible 2px focus rings; RTL/LTR parity |

**RTL vs. LTR Spatial Rules (`§11`):**
- `dir="rtl"` (Arabic) and `dir="ltr"` (English) mirror app shell, sidebar dock, drawer slide direction, directional chevrons, and composer buttons.
- **Never mirror** 3D planetary axial spin direction, terminator lighting physics, orbital mechanics, telemetry timestamps/metrics, raw model IDs, or API key fields (`dir="ltr"`).

---

## 5. Information Architecture & UI Component Inventory

### 5.1 Primary Workspace Navigation (`Sidebar` + `TitleBar` + `App`)
Brief §5 requires simplifying the permanent left/right navigation bar down from **8 destinations** to **Conversation-first essentials** while relocating management/contextual features without deleting any capability.

### 5.2 Existing UI Component Inventory & Target Destination Map

| Current Component / File | Current Lines & Role | Current Visual / Functional Issue | Target Role & Phase |
|---|---|---|---|
| `src/renderer/App.tsx` | 143L root shell + 8-view switch + global mic/screen capture HUD | Hosts 7 standalone non-chat views; banners use emoji (`⏸️`, `🔴`, `🎙️`) | **Keep & Evolve (Phase 1+):** Conversation canvas + right/left **Contextual Workspace Drawer** + persistent accessible Voice/Capture HUD bar using `lucide-react` |
| `src/renderer/components/layout/TitleBar.tsx` | 69L frameless title bar (`🪐` + min/max/close) | Generic emoji mark; no companion pill or command shortcut | **Refactor in Place (Phase 1/4):** Vector celestial emblem, optional compact Companion status/summon toggle, accessible window controls |
| `src/renderer/components/layout/Sidebar.tsx` | 209L sidebar with 8 permanent view buttons + conversation history | Overcrowded with `tasks`, `computer`, `study`, `characters`, `memory`, `skills`; no conversation search | **Simplify (Phase 1):** Keep ONLY New Chat, Conversation Search + History list, Active Companion Showroom quick-trigger, and Settings entry (`§5`) |
| `src/renderer/components/chat/ChatView.tsx` | 443L main chat + `#model-select` + PTT/mic bar | Mixes all providers in one raw `<select>`; lacks file attach, drag/drop, image paste, tool/mode menu, or inline contextual drawer triggers (`AUD-002`) | **Evolve into Unified Hub (Phase 1–3):** Rich unified composer (files/drag-drop/paste/voice/tools), provider-scoped Auto/Manual model selector, structured grounded citations, side-drawer host |
| `src/renderer/features/documents/StudyView.tsx` | 520L PDF.js viewer + zoom/search/notes/bookmarks + Explain/Summary/MCQ/TTS | Isolated in top-level nav; truncates AI prompt to ~5k chars page / ~2k selection (`AUD-007`), no OCR (`AUD-008`), unverified citations (`AUD-009`) | **Refactor to Contextual Drawer (Phase 1–2):** Side-by-side **Document Study Drawer** opened from chat PDF attachment cards; preserves notes/bookmarks/search while adding chunk RAG + verified citations + OCR path |
| `src/renderer/features/tasks/TasksView.tsx` | 376L agent runner, approvals, approved roots, rollback journal, audit log | Isolated top-level page forces leaving conversation | **Refactor to Contextual Drawer / Timeline (Phase 1, 7):** Triggered from composer Tool Menu (`Run Agent Task`) & active task badge; live approval/step timeline opens beside chat |
| `src/renderer/features/computer-use/ComputerAssistView.tsx` | 393L source picker, session controls, capture preview, UIA tree, action approval | Isolated top-level page forces leaving chat during screen help | **Refactor to Contextual Drawer (Phase 1, 7):** Triggered from composer Tool Menu (`Screen Assist`); shows live shared target, UIA semantics, and explicit action approval beside chat |
| `src/renderer/features/characters/CharactersView.tsx` | 121L grid of CSS radial-gradient orbs with emojis (`char.emoji`) + voice preview | Flat 2D CSS circles + cartoon/emoji feel (`AUD-013`) | **Replace in Place (Phase 5):** Full **3D Orbital Showroom Modal/View** with curved orbital ring, keyboard/drag/wheel navigation, live idle preview, voice preview button, and 2D accessible fallback |
| `src/renderer/features/memory/MemoryView.tsx` | 601L tabs (`preferences`, `project`, `episodic`, `privacy`, `knowledge`) | Top-level nav clutter; knowledge search detached from chat (`AUD-015`–`AUD-017`) | **Move into Settings Tab 4 (`Memory & Knowledge`) (Phase 1):** Preserves all CRUD/search/exclusions cleanly inside Settings + adds inline chat memory-suggestion approval chips |
| `src/renderer/features/skills/SkillsView.tsx` | 301L skills catalog + raw JSON paste custom installer | Top-level nav clutter; allows installing unverified skills without hash (`AUD-018`) | **Move into Settings Tab 5 (`Skills & Extensions`) (Phase 1, P0):** Hardened fail-closed integrity flow (`AUD-018`) inside Settings |
| `src/renderer/features/settings/SettingsView.tsx` + 5 subviews | 74L container (`api`, `routing`, `companion`, `voice`, `privacy`) | 5 cramped tabs mixing distinct concerns + all-provider flat list in `RoutingAndLocalSettings` | **Reorganize into 9 Settings Groups (Phase 1, 3):** `1. AI Providers & Models`, `2. Voice & Language`, `3. Companion & Characters`, `4. Memory & Knowledge`, `5. Skills & Extensions`, `6. Privacy & Permissions`, `7. Appearance & Performance`, `8. Storage, Sync & Backup`, `9. About, Diagnostics & Updates` (`§10`) |
| `src/renderer/styles/globals.css` | 1,786L CSS monolith | Flat electric-blue dashboard styling, repeated button/card glow styles | **Split & Retheme Incrementally (Phase 1–4):** Token layer (`tokens.css`) + clean component styles + reduced-motion rules |
| `src/pet/main.ts` & `src/pet/characters/zack-rig.ts` | PixiJS 2D/2.5D overlay mascot (`drawEyeOpen`, `drawMouthShape`, blush cheeks) | Programmatic cartoon vectors | **Preserve temporarily through Phase 3;** decide transition/unification cleanly under `REDESIGN_DECISIONS.md` (`Phase 4–6`) |
| `src/renderer/stores/*` (5 Zustand stores) & `src/renderer/db/database.ts` | `chat-store`, `agent-store`, `computer-store`, `memory-skills-store`, `voice-store`, Dexie v3 | Missing attachment state store + UI drawer/route store | **Preserve + Extend cleanly:** Add contextual `drawer` state & attachment lifecycle store (`Phase 1–2`) |

# ADR-004: Windows Installer Architecture (NSIS vs. MSIX / Custom Bootstrapper)

**Date:** 2026-11-29  
**Status:** Accepted  
**Deciders:** Zack AI Engineering  
**Audit Reference:** `AUD-021`, `Zack_AI_Antigravity_Complete_Implementation_Spec_v2.md` §12, §15

---

## Context

Zack AI targets Windows 10 and Windows 11 with full **Arabic (RTL)** and **English (LTR)** support. `electron-builder` defaults to a minimal NSIS configuration lacking space-themed branding, RTL-mirrored header imagery, and localized Install Mode wizard copy. Additionally, uninstallation must never silently wipe local user data (`%APPDATA%\zack-ai`: IndexedDB conversations, preferences, and DPAPI-encrypted provider API keys).

Per Brief §12, engineering choices must stay strictly honest about NSIS capabilities and compare MSIX or custom installers objectively without pretending NSIS supports a bespoke HTML/CSS wizard UI.

---

## Options Considered

| Option | Strengths | Limitations / Risks | Verdict |
|---|---|---|---|
| **1. `electron-builder` Assisted NSIS (MUI2 + custom `.nsh`)** | Native Win32 size (~120–150 MB compressed single `.exe`), flexible per-user or per-machine (`allUsers`) installation without Microsoft Store certificates, built-in `Arabic.nsh` (LCID `1025`) RTL dialog mirroring, programmatic uninstaller control for AppData preservation. | Standard Win32 MUI2 controls do not support dark webview styling cleanly (Windows UxTheme draws native checkbox/radio text in black), fixed `164×314` / `150×57` 24-bit uncompressed BMP constraints, and `electron-builder`'s `assistedMessages.yml` omits Arabic translations (falling back to English unless overridden). | **Selected** |
| **2. MSIX Package** | Modern WinUI installer UI, sandboxed virtualized `%APPDATA%` cleanup on uninstall. | Requires trusted EV/code-signing certificate just to sideload smoothly for end users without PowerShell trust prompts; adds friction for unsigned open-source desktop builds and restricts flexible global hotkeys / overlay hooks unless declared cleanly. | Rejected for v0.1 |
| **3. Custom WebView2 / Electron Bootstrapper + Embedded MSI** | Arbitrary full-screen dark obsidian/brass WebGL wizard UI. | Doubles bootstrap footprint, introduces Edge WebView2 runtime prerequisite checks, increases attack surface before first launch, and adds installer-specific maintenance code for minimal UX gain over a 4-step MUI2 setup. | Rejected (over-engineered) |

---

## Decision Details (`package.json` & `build/installer.nsh`)

1. **Honest MUI2 Capabilities & Branded Assets:**
   - Standard Win32 inner dialog surfaces remain crisp light (`MUI_BGCOLOR` default `#FFFFFF`) so native Windows radios, directory pickers, high-contrast modes, and checkboxes always maintain guaranteed WCAG legibility.
   - Deep-Space Obsidian (`#05060a`), Celestial Brass (`#d8a657`), and shaded Solar System planetary artwork live cleanly inside exact 24-bit uncompressed `BI_RGB` bitmaps:
     - `build/installerSidebar.bmp` (`164×314`) & `build/uninstallerSidebar.bmp` (`164×314`) with `MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH "AspectFitHeight"` for clean HiDPI aspect preservation.
     - `build/installerHeader.bmp` (`150×57`) for LTR and mirrored `build/installerHeaderRtl.bmp` (`150×57`) mapped via `MUI_HEADERIMAGE_BITMAP_RTL` / `MUI_HEADERIMAGE_UNBITMAP_RTL` so the badge graphic sits on the outer edge in Arabic RTL dialogs cleanly.
     - Multi-resolution `build/icon.ico` (`16, 24, 32, 48, 64, 128, 256` px) and `build/icon.png` (`512×512`) unifying taskbar, Start Menu, desktop shortcut, tray icon, and installer executable icons.

2. **Bilingual Arabic RTL (`1025`) & English LTR (`1033`) Verification & Fix:**
   - `electron-builder` configures `installerLanguages: ["en", "ar"]`, `displayLanguageSelector: true`, `unicode: true`, and `multiLanguageInstaller: true`.
   - Inspection of `app-builder-lib/templates/nsis/assistedMessages.yml` revealed all 17 assisted install-mode strings lacked Arabic (`ar`) entries, silently emitting English under LCID `1025`. Moreover, `electron-builder`'s `AsyncTaskManager` writes `0-messages.nsh` asynchronously in parallel with custom `.nsh` loading, causing static `LangString` overrides inside `installer.nsh` to race and trigger NSIS compiler `warning 6030` under `warningsAsErrors: true`.
   - `build/installer.nsh` saves with a **mandatory UTF-8 BOM (`0xEF 0xBB 0xBF`)** so `makensis.exe` decodes Arabic text instead of Windows ACP (`cp1252`), defines `!macro customWelcomePage` (adding a branded welcome step on install) and `!macro customUnWelcomePage`, and attaches deterministic `ZackInstallModeShow` / `un.ZackInstallModeShow` NSIS page callbacks (`MUI_HEADER_TEXT`, `WM_SETTEXT`, dynamic click descriptions, and UAC shield state updates whenever `$LANGUAGE == 1025`), compiling cleanly under `warningsAsErrors: true` with zero compiler warnings.

3. **Strict User-Data Preservation on Uninstall:**
   - `deleteAppDataOnUninstall` is explicitly set to `false`.
   - Silent uninstalls and in-place upgrades (`${isUpdated}`) always preserve `%APPDATA%\zack-ai` / `%APPDATA%\Zack AI` (unless `--delete-app-data` is explicitly passed on the CLI).
   - Interactive uninstall prompts once via `MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(removeAppDataPrompt)"` in both Arabic and English with **No** (`MB_DEFBUTTON2`) as the highlighted default, requiring explicit user confirmation to delete local chats, memories, settings, or API keys.

---

## Verification Scope & Limitations

- **Verified Automatically:** `electronDist: "node_modules/electron/dist"` local packaging, `electron-builder --win` NSIS `.exe` compilation via `makensis.exe` (`--config.win.signAndEditExecutable=false`) with `warningsAsErrors: true` (0 warnings across uninstaller + installer passes, outputting `release/Zack AI Setup 0.1.0.exe` at 114,511,851 bytes), UTF-8 BOM decoding, exact 24-bit `BI_RGB` BMP headers/dimensions, and `electron-startup.e2e.test.ts` unpacked Electron startup.
- **Host Privilege Caveat for `rcedit` (`npm run package`):** Default `electron-builder` resource editing (`rcedit` inside `winCodeSign-2.6.0.7z`) invokes `7za.exe` on an archive containing macOS `darwin/10.12/lib/*.dylib` symlinks; on non-elevated Windows accounts without `SeCreateSymbolicLinkPrivilege` / Windows Developer Mode, `7za.exe` exits with code 2 unless Windows Developer Mode is active or `-c.win.signAndEditExecutable=false` is passed cleanly for unsigned local verification.
- **Manual Interactive GUI Check Recommended:** Launching `release/Zack AI Setup 0.1.0.exe` interactively to confirm UAC elevation flows, language selector dialog (`English` / `العربية`), RTL mirroring on Windows 11, and uninstall `Yes/No` AppData preservation in a desktop user session.

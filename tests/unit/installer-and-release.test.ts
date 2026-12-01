import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(__dirname, '..', '..');

function readBmpHeader(relativePath: string): {
  magic: string;
  width: number;
  height: number;
  bitsPerPixel: number;
  compression: number;
} {
  const buf = fs.readFileSync(path.join(ROOT_DIR, relativePath));
  return {
    magic: buf.subarray(0, 2).toString('ascii'),
    width: buf.readInt32LE(18),
    height: Math.abs(buf.readInt32LE(22)),
    bitsPerPixel: buf.readUInt16LE(28),
    compression: buf.readUInt32LE(30),
  };
}

function readIcoSizes(relativePath: string): Array<{ width: number; height: number }> {
  const buf = fs.readFileSync(path.join(ROOT_DIR, relativePath));
  const reserved = buf.readUInt16LE(0);
  const type = buf.readUInt16LE(2);
  const count = buf.readUInt16LE(4);
  if (reserved !== 0 || type !== 1) {
    throw new Error(`Invalid ICO header for ${relativePath}`);
  }
  const sizes: Array<{ width: number; height: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const offset = 6 + i * 16;
    const rawW = buf.readUInt8(offset);
    const rawH = buf.readUInt8(offset + 1);
    sizes.push({
      width: rawW === 0 ? 256 : rawW,
      height: rawH === 0 ? 256 : rawH,
    });
  }
  return sizes;
}

describe('Windows NSIS installer branding, bilingual RTL & release quality (AUD-021)', () => {
  it('configures assisted bilingual NSIS packaging with safe defaults in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      build?: {
        appId?: string;
        productName?: string;
        nsis?: Record<string, unknown>;
      };
    };

    expect(pkg.dependencies?.['pixi.js']).toBeUndefined();
    expect(pkg.devDependencies?.['pixi.js']).toBeUndefined();
    expect(pkg.dependencies?.three).toBeDefined();

    const nsis = pkg.build?.nsis ?? {};
    expect(nsis.oneClick).toBe(false);
    expect(nsis.allowToChangeInstallationDirectory).toBe(true);
    expect(nsis.deleteAppDataOnUninstall).toBe(false);
    expect(nsis.unicode).toBe(true);
    expect(nsis.multiLanguageInstaller).toBe(true);
    expect(nsis.displayLanguageSelector).toBe(true);
    expect(nsis.warningsAsErrors).toBe(true);
    expect(nsis.installerLanguages).toEqual(expect.arrayContaining(['en', 'ar']));
    expect(nsis.installerSidebar).toBe('build/installerSidebar.bmp');
    expect(nsis.uninstallerSidebar).toBe('build/uninstallerSidebar.bmp');
    expect(nsis.installerHeader).toBe('build/installerHeader.bmp');
    expect(nsis.include).toBe('build/installer.nsh');
  });

  it('ships uncompressed 24-bit BI_RGB BMP installer/uninstaller artwork with exact MUI2 dimensions', () => {
    const expectedBmps = [
      { file: 'build/installerSidebar.bmp', width: 164, height: 314 },
      { file: 'build/uninstallerSidebar.bmp', width: 164, height: 314 },
      { file: 'build/installerHeader.bmp', width: 150, height: 57 },
      { file: 'build/installerHeaderRtl.bmp', width: 150, height: 57 },
    ];

    for (const item of expectedBmps) {
      const header = readBmpHeader(item.file);
      expect(header.magic).toBe('BM');
      expect(header.width).toBe(item.width);
      expect(header.height).toBe(item.height);
      expect(header.bitsPerPixel).toBe(24);
      expect(header.compression).toBe(0);
    }
  });

  it('ships valid PNG and multi-resolution Windows ICO application icons', () => {
    const pngBuf = fs.readFileSync(path.join(ROOT_DIR, 'build/icon.png'));
    expect(pngBuf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(pngBuf.readUInt32BE(16)).toBe(512);
    expect(pngBuf.readUInt32BE(20)).toBe(512);

    const icoSizes = readIcoSizes('build/icon.ico').map((s) => `${s.width}x${s.height}`);
    expect(icoSizes).toEqual(expect.arrayContaining(['16x16', '32x32', '48x48', '256x256']));
  });

  it('ships UTF-8 BOM NSIS script with Arabic RTL overrides and opt-in user-data removal on uninstall', () => {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'build/installer.nsh'));
    // Mandatory UTF-8 BOM so Windows makensis decodes Arabic literals as UTF-8 instead of ACP
    expect(raw[0]).toBe(0xef);
    expect(raw[1]).toBe(0xbb);
    expect(raw[2]).toBe(0xbf);

    const nsh = raw.subarray(3).toString('utf8');
    expect(nsh).toContain('MUI_HEADERIMAGE_BITMAP_RTL');
    expect(nsh).toContain('installerHeaderRtl.bmp');
    expect(nsh).toContain('MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH "AspectFitHeight"');
    expect(nsh).toContain('!macro customWelcomePage');
    expect(nsh).toContain('!macro customUnWelcomePage');
    expect(nsh).toContain('ZackInstallModeShow');
    expect(nsh).toContain('un.ZackInstallModeShow');
    expect(nsh).toContain('${if} $LANGUAGE == 1025');
    expect(nsh).toMatch(/MUI_HEADER_TEXT\s+"خيارات التثبيت"/);
    expect(nsh).toMatch(/MUI_HEADER_TEXT\s+"خيارات إزالة التثبيت"/);
    expect(nsh).toContain('للمستخدم الحالي فقط');
    expect(nsh).toContain('لجميع مستخدمي هذا الكمبيوتر');

    // User data deletion must never occur silently or during upgrade; interactive dialog defaults to No (MB_DEFBUTTON2)
    expect(nsh).toContain('!ifdef BUILD_UNINSTALLER');
    expect(nsh).toContain('!macro customUnInstall');
    expect(nsh).toContain('${ifNot} ${Silent}');
    expect(nsh).toContain('${ifNot} ${isUpdated}');
    expect(nsh).toContain('MB_DEFBUTTON2');
    expect(nsh).toContain('LangString removeAppDataPrompt 1033');
    expect(nsh).toContain('LangString removeAppDataPrompt 1025');
  });

  it('documents NSIS tradeoffs, asset provenance, and changelog cleanly', () => {
    const adr = fs.readFileSync(path.join(ROOT_DIR, 'docs/decisions/004-windows-installer.md'), 'utf8');
    expect(adr).toContain('MSIX');
    expect(adr).toContain('assistedMessages.yml');
    expect(adr).toContain('deleteAppDataOnUninstall');

    const assetSources = fs.readFileSync(path.join(ROOT_DIR, 'docs/assets/ASSET_SOURCES.md'), 'utf8');
    expect(assetSources).toContain('CC BY 4.0');
    expect(assetSources).toContain('build/installerSidebar.bmp');
    expect(assetSources).toContain('build/installerHeaderRtl.bmp');
  });
});

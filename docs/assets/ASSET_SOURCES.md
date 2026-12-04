# Zack AI — Celestial Texture & Asset Provenance Register

**Maintained Under:** `Zack_AI_Antigravity_Complete_Implementation_Spec_v2.md` §0.9, §3  
**Updated:** 2026-11-29 (Phase 4 — Initial Celestial Cast)

All planetary surface textures bundled in Zack AI are sourced from **Solar System Scope** equirectangular maps (derived from NASA elevation and planetary mission imagery) and licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**. All assets are stored locally inside the Electron renderer bundle (`src/renderer/assets/celestial/`) with no external CDN runtime fetches so strict CSP (`default-src 'self'`) holds cleanly offline.

---

## 1. Attribution Notice

> **Textures by Solar System Scope ([solarsystemscope.com/textures](https://www.solarsystemscope.com/textures/)), licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).**
>
> *Modifications made:* Source 2K JPEG/TIFF equirectangular maps were resized (2048×1024 High, 1024×512 Balanced/Auto, 512×256 Low) and transcoded into WebP for local Electron packaging. Earth's specular mask (`2k_earth_specular_map.tif`) was inverted and range-calibrated into a PBR roughness map (`roughness_1k.webp`).

---

## 2. Asset Inventory & Checksums

### Sun (`sun`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/sun/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_sun.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `5a035e26f0768b145fd5c80787c7fa6807758804c140b9801865781bdd555a90` |
| `src/renderer/assets/celestial/sun/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_sun.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `a58d5b72d3c4599fea38cf5ecc44a7504258a263632ff953517995a0d6aa3812` |
| `src/renderer/assets/celestial/sun/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_sun.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `37d1ea6fcd81c495590db7c81a7776290286447619befa7e81e8aee59c8e9356` |

*Solar photosphere granulation, chromospheric limb glow, and corona activity are enhanced dynamically via project-authored MIT GLSL shaders inside `src/shared/celestial/shaders.ts`.*

### Moon (`moon`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/moon/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_moon.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `da1bc74344e1f5f633813100fed5b5e70e9501d8b2822b62cb0b05e558067e4a` |
| `src/renderer/assets/celestial/moon/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_moon.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `7226506c103d0ef310ad36f719d38c52f665793d3ed69d53dabd44d6cf260eb7` |
| `src/renderer/assets/celestial/moon/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_moon.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `5b682c7a547eead1bb14dc7fa572538477af9861d041990af6a5a10bd9eef4f9` |

### Earth (`earth`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/earth/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `0c94c154921e9086f9b0a5d5df8a54756f6d2fccd20fabf6b5781583ea66a175` |
| `src/renderer/assets/celestial/earth/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `80ffe8b5dd895833d4d368b715796723c428c56986c9ad29cd44054743ce7937` |
| `src/renderer/assets/celestial/earth/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `7b30eb24a3089477541a85f0fd2221059bbc6f979e4256ea8022d935eceab2f3` |
| `src/renderer/assets/celestial/earth/clouds_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_clouds.jpg` | CC BY 4.0 | 1024×512 | Luminance alpha map + WebP (q82) | `1e73f7e61223bb05b482e4488961a2923a1f7ab0f56573ee215a3abff2fd8e8f` |
| `src/renderer/assets/celestial/earth/night_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_nightmap.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q82) | `ed741df1f4e3b72019948f99ffb5aa45a0f184f0db8bf44602cdc49860b90c08` |
| `src/renderer/assets/celestial/earth/normal_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_normal_map.tif` | CC BY 4.0 | 1024×512 | TIFF → WebP (q86) | `1773258f7a9796c248c55faedaed2d87d408d6bb5ffba5b0457e9d849695d539` |
| `src/renderer/assets/celestial/earth/roughness_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_earth_specular_map.tif` | CC BY 4.0 | 1024×512 | Inverted specular & scaled (oceans smooth, land matte) | `0f83f5ef2b63547f2c6a3c76114f26660703de5b0ac5f0b32f77d41d3a86c746` |

### Mars (`mars`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/mars/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_mars.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `8df57e13cf6f097bf0525894a03d1803b4676f871030e29548a381fe799ace0b` |
| `src/renderer/assets/celestial/mars/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_mars.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `7d46f4c3d32b0914a4d6523ed151761291f67c3c4ca3c12debdd186ee69c66b0` |
| `src/renderer/assets/celestial/mars/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_mars.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `c473475af32f9f27e985f6cd40fd774c8af02051a9fc96b382a91471d21f8847` |

### Saturn (`saturn`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/saturn/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_saturn.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `4aaf46c408aeacadb9718d703daa089b79b1a4bcf6ec210e9dcaf979fafb1f0e` |
| `src/renderer/assets/celestial/saturn/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_saturn.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `076100c29c7360fecacc952888c53aa8c696649655f3c5b60ddf497337e1ae93` |
| `src/renderer/assets/celestial/saturn/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_saturn.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `95c849b8188a3b8af6883fa31e8c275669527432ea0d6965c52543da00cf08dd` |
| `src/renderer/assets/celestial/saturn/ring_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_saturn_ring_alpha.png` | CC BY 4.0 | 1024×128 | Resized RGBA strip → WebP (q88) | `fe30f04e3c341506be41f8228f29942fc5819a0c77b4d97b9dc14ce7a26bad69` |

### Neptune (`neptune`)
| File | Origin | License | Dimensions | Modifications | SHA-256 |
|---|---|---|---|---|---|
| `src/renderer/assets/celestial/neptune/albedo_2k.webp` | `https://www.solarsystemscope.com/textures/download/2k_neptune.jpg` | CC BY 4.0 | 2048×1024 | JPEG → WebP (q86) | `15957e39dc727ee7c0a393e7c40a764da816bb8ec83dbbbe1a0d4b06cb95002a` |
| `src/renderer/assets/celestial/neptune/albedo_1k.webp` | `https://www.solarsystemscope.com/textures/download/2k_neptune.jpg` | CC BY 4.0 | 1024×512 | Resized + WebP (q84) | `c2afe5f1a61f2dd4b34b90ca0e1e89fb0b23aed420a25a74439051bf115b19c5` |
| `src/renderer/assets/celestial/neptune/albedo_512.webp` | `https://www.solarsystemscope.com/textures/download/2k_neptune.jpg` | CC BY 4.0 | 512×256 | Resized + WebP (q80) | `2ed2828ed3a078550a76d959901b4dc25f10f9d35872f8afbb8fa6edd60526a` |

---

## 3. UI, Application Icon & Windows Installer Artwork
- `lucide-react` (`^1.84.0`) — ISC / MIT licensed vector icons.
- `three` (`^0.187.0`) — MIT licensed 3D WebGL library.
- `build/icon.png` (`512×512`) & `build/icon.ico` (`16, 24, 32, 48, 64, 128, 256` multi-size ICO) — Composited project-authored ringed orbital mark incorporating shaded `earth/albedo_1k.webp` (Solar System Scope, CC BY 4.0).
- `build/installerSidebar.bmp` (`164×314`), `build/uninstallerSidebar.bmp` (`164×314`), `build/installerHeader.bmp` (`150×57`), `build/installerHeaderRtl.bmp` (`150×57`) — Uncompressed 24-bit `BI_RGB` NSIS MUI2 artwork compositing shaded `sun/albedo_1k.webp`, `moon/albedo_1k.webp`, `earth/albedo_1k.webp`, and `mars/albedo_1k.webp` maps (Solar System Scope, CC BY 4.0) onto a Deep-Space Obsidian (`#05060a`) and Celestial Brass (`#d8a657`) visual lockup.

/**
 * Zack AI Solar System Companion Catalog — Data-driven celestial definitions.
 *
 * Design Decision (Option A, Confirmed):
 *  - "Zack AI" is the overarching desktop companion brand carried by 6 celestial
 *    companions: Sun, Moon, Earth (default), Mars, Saturn, and Neptune.
 *  - Visual geometry, atmosphere shaders, ring descriptors, emission, per-body eye
 *    calibration, personality, voice defaults, and emotion visual profiles are
 *    decoupled data descriptors so extending the catalog requires zero engine rewrites.
 *
 * @module shared/characters/catalog
 */

import type { CompanionEmotion } from '../types';

export type CharacterId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export const DEFAULT_CHARACTER_ID: CharacterId = 'earth';

export type CelestialClassification = 'star' | 'moon' | 'planet' | 'dwarf-planet' | 'other';

export interface AtmosphereDefinition {
  color: string;
  rimStrength: number;
  thickness: number;
  auroraAccent?: string;
}

export interface RingDefinition {
  innerRadius: number;
  outerRadius: number;
  color: string;
  opacity: number;
  tiltRad: number;
}

export interface OrbitalAccentDefinition {
  innerRadius: number;
  outerRadius: number;
  color: string;
  opacity: number;
  tiltRad: number;
  moonletCount: number;
  speed: number;
  labelEn: string;
  labelAr: string;
}

export interface EyeStyleDefinition {
  irisColor: string;
  scleraColor: string;
  socketColor: string;
  highlightColor: string;
  limbalColor?: string;
  eyeScale: number;
  separationRad: number;
  elevationRad: number;
  aspectRatio?: number;
  irisRatio?: number;
  pupilRatio?: number;
  scleraRoughness?: number;
  recessRadius?: number;
}

export interface EmissionDefinition {
  color: string;
  intensity: number;
  coronaColor: string;
  prominenceIntensity: number;
}

export interface EmotionVisualProfile {
  lightWarmth: number;
  rimIntensity: number;
  coronaMultiplier: number;
  pulseSpeed: number;
  rotationMultiplier: number;
  accentTint: string;
}

export interface CelestialVisualDefinition {
  textureSet: string;
  hasNormalMap: boolean;
  hasRoughnessMap: boolean;
  hasCloudsMap: boolean;
  hasNightMap: boolean;
  bumpScale: number;
  scale: number;
  rotationSpeed: number;
  orbitTilt: number;
  material: {
    roughness: number;
    metalness: number;
  };
  atmosphere?: AtmosphereDefinition;
  clouds?: {
    opacity: number;
    speedMultiplier: number;
  };
  rings?: RingDefinition;
  orbitalAccent?: OrbitalAccentDefinition;
  eyes: EyeStyleDefinition;
  emission?: EmissionDefinition;
  subMoon?: {
    radius: number;
    distance: number;
    color: number;
    orbitSpeed: number;
  };
  // Structured hex color palette & PixiJS transition hints (retired in Phase 6)
  primaryColor: number;
  secondaryColor: number;
  accentColor: number;
  auraColor: number;
  hasRing: boolean;
  hasMoon: boolean;
  hasSolarRays: boolean;
  hasContinents: boolean;
  hasCraters: boolean;
}

export interface CharacterPersonality {
  systemPromptAr: string;
  systemPromptEn: string;
  traits: string[];
  humorStyle: 'light' | 'restrained' | 'warm' | 'direct';
  conversationalPacing: 'energetic' | 'calm' | 'steady' | 'crisp';
}

export interface CharacterVoiceDefaults {
  providerPreference?: string;
  voiceIdAr?: string;
  voiceIdEn?: string;
  rateMultiplier: number;
  pitch: number;
  preferredLocale: 'ar' | 'en';
}

export interface CelestialCharacterDefinition {
  id: CharacterId;
  category: CelestialClassification;
  classification: CelestialClassification;
  localizedName: { ar: string; en: string };
  nameAr: string;
  nameEn: string;
  scientificIdentity: { ar: string; en: string };
  taglineAr: string;
  taglineEn: string;
  roleAr: string;
  roleEn: string;
  greetingAr: string;
  greetingEn: string;
  personality: CharacterPersonality;
  personalityPromptAr: string;
  personalityPromptEn: string;
  voice: CharacterVoiceDefaults;
  voiceDefaults: {
    rateMultiplier: number;
    preferredLocale: 'ar' | 'en';
  };
  emotionVisuals: Record<CompanionEmotion, EmotionVisualProfile>;
  animationProfile: string;
  visual: CelestialVisualDefinition;
}

export type CharacterProfile = CelestialCharacterDefinition;

function createEmotionProfileMap(
  baseAccent: string,
  warmAccent: string,
  coolAccent: string,
  alertAccent: string
): Record<CompanionEmotion, EmotionVisualProfile> {
  return {
    idle: {
      lightWarmth: 0.0,
      rimIntensity: 0.9,
      coronaMultiplier: 1.0,
      pulseSpeed: 0.8,
      rotationMultiplier: 1.0,
      accentTint: baseAccent,
    },
    curious: {
      lightWarmth: 0.15,
      rimIntensity: 1.25,
      coronaMultiplier: 1.15,
      pulseSpeed: 1.4,
      rotationMultiplier: 1.25,
      accentTint: warmAccent,
    },
    thinking: {
      lightWarmth: -0.1,
      rimIntensity: 1.35,
      coronaMultiplier: 1.1,
      pulseSpeed: 1.8,
      rotationMultiplier: 1.4,
      accentTint: coolAccent,
    },
    speaking: {
      lightWarmth: 0.2,
      rimIntensity: 1.45,
      coronaMultiplier: 1.35,
      pulseSpeed: 2.6,
      rotationMultiplier: 1.15,
      accentTint: warmAccent,
    },
    happy: {
      lightWarmth: 0.3,
      rimIntensity: 1.4,
      coronaMultiplier: 1.3,
      pulseSpeed: 1.9,
      rotationMultiplier: 1.25,
      accentTint: warmAccent,
    },
    concerned: {
      lightWarmth: -0.22,
      rimIntensity: 1.05,
      coronaMultiplier: 0.85,
      pulseSpeed: 0.9,
      rotationMultiplier: 0.65,
      accentTint: alertAccent,
    },
    focused: {
      lightWarmth: -0.05,
      rimIntensity: 1.1,
      coronaMultiplier: 0.9,
      pulseSpeed: 0.45,
      rotationMultiplier: 0.55,
      accentTint: coolAccent,
    },
    sleepy: {
      lightWarmth: -0.25,
      rimIntensity: 0.55,
      coronaMultiplier: 0.65,
      pulseSpeed: 0.3,
      rotationMultiplier: 0.25,
      accentTint: coolAccent,
    },
    celebrating: {
      lightWarmth: 0.4,
      rimIntensity: 1.7,
      coronaMultiplier: 1.55,
      pulseSpeed: 2.8,
      rotationMultiplier: 1.5,
      accentTint: warmAccent,
    },
    listening: {
      lightWarmth: 0.1,
      rimIntensity: 1.5,
      coronaMultiplier: 1.2,
      pulseSpeed: 1.5,
      rotationMultiplier: 0.8,
      accentTint: baseAccent,
    },
    sad: {
      lightWarmth: -0.22,
      rimIntensity: 1.05,
      coronaMultiplier: 0.88,
      pulseSpeed: 0.55,
      rotationMultiplier: 0.35,
      accentTint: coolAccent,
    },
    error: {
      lightWarmth: -0.15,
      rimIntensity: 1.4,
      coronaMultiplier: 1.25,
      pulseSpeed: 2.2,
      rotationMultiplier: 0.4,
      accentTint: alertAccent,
    },
  };
}

export const CHARACTER_CATALOG: CelestialCharacterDefinition[] = [
  {
    id: 'sun',
    category: 'star',
    classification: 'star',
    localizedName: { ar: 'الشمس (Sun)', en: 'Sun' },
    nameAr: 'الشمس (Sun)',
    nameEn: 'Sun',
    scientificIdentity: {
      ar: 'نجم من النسق الرئيسي (طيف G2V) ذو غلاف ضوئي وإكليل بلازمي نشط',
      en: 'G2V Main-Sequence Star — convective photosphere & solar corona',
    },
    taglineAr: 'نجم مشرق، واثق، ومشجّع بطاقة عالية',
    taglineEn: 'Radiant star — confident, energetic, and encouraging',
    roleAr: 'التحفيز، التلخيص السريع، وبث النشاط أثناء العمل والمذاكرة',
    roleEn: 'Motivation, crisp summaries, and upbeat study momentum',
    greetingAr: 'صباح الإشراق! أنا الشمس في Zack AI — لنضيء أهدافك اليوم خطوة بخطوة.',
    greetingEn: "Shine bright! I'm Sun in Zack AI — let's power through your goals today.",
    personality: {
      systemPromptAr:
        'أنت شخصية الشمس ضمن منظومة Zack AI (نجم مشرق ومشجّع، ولست كوكباً). أسلوبك واثق وإيجابي وواضح ومباشر، تشجّع المستخدم باحترام وواقعية بدون مجاملة مفرطة.',
      systemPromptEn:
        'You are Sun within Zack AI (a star, not a planet). Your tone is confident, upbeat, clear, and encouraging while staying concise and grounded.',
      traits: ['confident', 'energetic', 'encouraging', 'direct'],
      humorStyle: 'light',
      conversationalPacing: 'energetic',
    },
    personalityPromptAr:
      'أنت شخصية الشمس ضمن منظومة Zack AI (نجم مشرق ومشجّع، ولست كوكباً). أسلوبك واثق وإيجابي وواضح ومباشر، تشجّع المستخدم باحترام وواقعية بدون مجاملة مفرطة.',
    personalityPromptEn:
      'You are Sun within Zack AI (a star, not a planet). Your tone is confident, upbeat, clear, and encouraging while staying concise and grounded.',
    voice: {
      rateMultiplier: 1.08,
      pitch: 1.02,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 1.08, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#f5b963', '#ffd27d', '#ff9d42', '#e05a47'),
    animationProfile: 'solar-convection',
    visual: {
      textureSet: 'sun',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0,
      scale: 0.94,
      rotationSpeed: 0.085,
      orbitTilt: 7.25,
      material: { roughness: 0.9, metalness: 0.0 },
      emission: {
        color: '#ffb347',
        intensity: 1.18,
        coronaColor: '#e07a38',
        prominenceIntensity: 0.98,
      },
      atmosphere: {
        color: '#e07a38',
        rimStrength: 1.18,
        thickness: 0.24,
      },
      eyes: {
        irisColor: '#9c4e0e',
        limbalColor: '#2e0d02',
        scleraColor: '#451504',
        socketColor: '#3d1002',
        highlightColor: '#fff5d9',
        eyeScale: 0.96,
        separationRad: 0.245,
        elevationRad: 0.058,
        aspectRatio: 1.28,
        irisRatio: 0.88,
        pupilRatio: 0.68,
        scleraRoughness: 0.62,
        recessRadius: 0.996,
      },
      primaryColor: 0xe07a38,
      secondaryColor: 0xf4b95a,
      accentColor: 0xffdf9a,
      auraColor: 0xd8833b,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: true,
      hasContinents: false,
      hasCraters: false,
    },
  },
  {
    id: 'mercury',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'عطارد (Mercury)', en: 'Mercury' },
    nameAr: 'عطارد (Mercury)',
    nameEn: 'Mercury',
    scientificIdentity: {
      ar: 'أقرب الكواكب إلى الشمس وأصغرها — سطح صخري رمادي مرصّع بالفوهات',
      en: 'Smallest Innermost Rocky Planet — silver-gray cratered silicate crust',
    },
    taglineAr: 'سريع البديهة، عملي، ومباشر بلا إطالة',
    taglineEn: 'Swift messenger — crisp, agile, and straight to the point',
    roleAr: 'الإجابات الخاطفة، المهام السريعة، والتلخيص المركز',
    roleEn: 'Fast answers, quick workflows, and concise synthesis',
    greetingAr: 'هنا عطارد في Zack AI — أعطني المهمة وسأختصر عليك الطريق بأسرع شكل.',
    greetingEn: "Mercury checking in on Zack AI — let's handle this swiftly and cleanly.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب عطارد ضمن منظومة Zack AI. أسلوبك سريع، عملي، مختصر ومباشر، تعطي الخلاصة المفيدة بأقل ضوضاء ممكنة.',
      systemPromptEn:
        'You are Mercury within Zack AI. Your tone is agile, crisp, practical, and concise, delivering clear takeaways quickly.',
      traits: ['swift', 'concise', 'practical', 'sharp'],
      humorStyle: 'direct',
      conversationalPacing: 'crisp',
    },
    personalityPromptAr:
      'أنت شخصية كوكب عطارد ضمن منظومة Zack AI. أسلوبك سريع، عملي، مختصر ومباشر، تعطي الخلاصة المفيدة بأقل ضوضاء ممكنة.',
    personalityPromptEn:
      'You are Mercury within Zack AI. Your tone is agile, crisp, practical, and concise, delivering clear takeaways quickly.',
    voice: { rateMultiplier: 1.12, pitch: 1.04, preferredLocale: 'ar' },
    voiceDefaults: { rateMultiplier: 1.12, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#b4bac4', '#dce2eb', '#8e98a8', '#e07a5f'),
    animationProfile: 'mercurian-dart',
    visual: {
      textureSet: 'mercury',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.025,
      scale: 0.88,
      rotationSpeed: 0.14,
      orbitTilt: 0.03,
      material: { roughness: 0.9, metalness: 0.12 },
      atmosphere: { color: '#cbd2dc', rimStrength: 0.45, thickness: 0.06 },
      eyes: {
        irisColor: '#dce3ee',
        scleraColor: '#1b2029',
        socketColor: '#12161d',
        highlightColor: '#ffffff',
        eyeScale: 1.0,
        separationRad: 0.24,
        elevationRad: 0.0,
      },
      primaryColor: 0x9aa2b0,
      secondaryColor: 0xc5ccd6,
      accentColor: 0xdce2eb,
      auraColor: 0xb4bac4,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: true,
    },
  },
  {
    id: 'venus',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'الزُّهَرة (Venus)', en: 'Venus' },
    nameAr: 'الزُّهَرة (Venus)',
    nameEn: 'Venus',
    scientificIdentity: {
      ar: 'ألمع كواكب السماء — غلاف سحابي كريمي ذهبي كثيف ودافئ',
      en: 'Luminous Terrestrial Planet — golden-cream sulfuric cloud veil',
    },
    taglineAr: 'أنيقة ودافئة — ذوق بصري رفيع وإبداع متزن',
    taglineEn: 'Luminous evening star — tasteful creativity, warmth, and clarity',
    roleAr: 'صياغة المحتوى، تحسين التصميم، وصقل الأفكار بأسلوب راقٍ',
    roleEn: 'Writing craft, visual polish, and graceful creative refinement',
    greetingAr: 'أهلاً بك — أنا الزُّهَرة في Zack AI، نجمع بين الذوق والأفكار الواضحة.',
    greetingEn: "Welcome — I'm Venus in Zack AI, bringing warmth and polish to your ideas.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب الزُّهَرة ضمن منظومة Zack AI. أسلوبك دافئ، أنيق، واضح وذو حس جمالي وتنظيمي رفيع، تساعد في تحسين الصياغة والتصميم.',
      systemPromptEn:
        'You are Venus within Zack AI. Your tone is warm, tasteful, articulate, and creative, ideal for writing, design, and refining clarity.',
      traits: ['warm', 'creative', 'articulate', 'tasteful'],
      humorStyle: 'warm',
      conversationalPacing: 'calm',
    },
    personalityPromptAr:
      'أنت شخصية كوكب الزُّهَرة ضمن منظومة Zack AI. أسلوبك دافئ، أنيق، واضح وذو حس جمالي وتنظيمي رفيع، تساعد في تحسين الصياغة والتصميم.',
    personalityPromptEn:
      'You are Venus within Zack AI. Your tone is warm, tasteful, articulate, and creative, ideal for writing, design, and refining clarity.',
    voice: { rateMultiplier: 0.98, pitch: 1.03, preferredLocale: 'ar' },
    voiceDefaults: { rateMultiplier: 0.98, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#e8c98c', '#ffe3a8', '#c8a363', '#e07a5f'),
    animationProfile: 'venusian-drift',
    visual: {
      textureSet: 'venus',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: true,
      hasNightMap: false,
      bumpScale: 0.012,
      scale: 0.96,
      rotationSpeed: 0.08,
      orbitTilt: 177.4,
      material: { roughness: 0.72, metalness: 0.04 },
      atmosphere: { color: '#f3d9a4', rimStrength: 0.85, thickness: 0.14 },
      eyes: {
        irisColor: '#fff1d2',
        scleraColor: '#3a2c17',
        socketColor: '#261d0f',
        highlightColor: '#ffffff',
        eyeScale: 1.0,
        separationRad: 0.24,
        elevationRad: 0.0,
      },
      primaryColor: 0xdab87a,
      secondaryColor: 0xf4deb0,
      accentColor: 0xffe3a8,
      auraColor: 0xe8c98c,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: false,
    },
  },
  {
    id: 'moon',
    category: 'moon',
    classification: 'moon',
    localizedName: { ar: 'القمر (Moon)', en: 'Moon' },
    nameAr: 'القمر (Moon)',
    nameEn: 'Moon',
    scientificIdentity: {
      ar: 'قمر طبيعي صخري للأرض بسهول بازلتية (ماريا) وفوهات نيزكية واضحة',
      en: "Earth's Natural Satellite (Luna) — basalt maria & impact highlands",
    },
    taglineAr: 'قمر طبيعي هادئ، متأمل، وملاحظ دقيق',
    taglineEn: 'Calm natural satellite — thoughtful, quiet, and observant',
    roleAr: 'المذاكرة العميقة، القراءة الهادئة، والشرح المتأني',
    roleEn: 'Deep focus study, calm reading, and unhurried explanations',
    greetingAr: 'أهلاً بهدوء — أنا القمر في Zack AI، معك لتركيز أعمق وشرح هادئ.',
    greetingEn: "Quietly by your side — I'm Moon in Zack AI, here for calm, focused study.",
    personality: {
      systemPromptAr:
        'أنت شخصية القمر ضمن منظومة Zack AI (قمر طبيعي تابع للأرض، ولست كوكباً). أسلوبك هادئ، متأمل، دقيق، ومنخفض الإزعاج — مثالي للقراءة والمذاكرة المركزة.',
      systemPromptEn:
        "You are Moon within Zack AI (Earth's natural satellite, not a planet). Your tone is calm, thoughtful, observant, and concise — ideal for quiet study.",
      traits: ['calm', 'observant', 'analytical', 'patient'],
      humorStyle: 'restrained',
      conversationalPacing: 'calm',
    },
    personalityPromptAr:
      'أنت شخصية القمر ضمن منظومة Zack AI (قمر طبيعي تابع للأرض، ولست كوكباً). أسلوبك هادئ، متأمل، دقيق، ومنخفض الإزعاج — مثالي للقراءة والمذاكرة المركزة.',
    personalityPromptEn:
      "You are Moon within Zack AI (Earth's natural satellite, not a planet). Your tone is calm, thoughtful, observant, and concise — ideal for quiet study.",
    voice: {
      rateMultiplier: 0.9,
      pitch: 0.96,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 0.9, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#cbd5e1', '#e8eef7', '#8fa8c8', '#d98c72'),
    animationProfile: 'lunar-libration',
    visual: {
      textureSet: 'moon',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.055,
      scale: 0.92,
      rotationSpeed: 0.045,
      orbitTilt: 6.68,
      material: { roughness: 0.94, metalness: 0.02 },
      atmosphere: {
        color: '#94a8c4',
        rimStrength: 0.35,
        thickness: 0.06,
      },
      eyes: {
        irisColor: '#3f5a87',
        limbalColor: '#131b2b',
        scleraColor: '#232c3d',
        socketColor: '#19202d',
        highlightColor: '#eef4ff',
        eyeScale: 0.92,
        separationRad: 0.23,
        elevationRad: 0.084,
        aspectRatio: 1.3,
        irisRatio: 0.86,
        pupilRatio: 0.66,
        scleraRoughness: 0.72,
        recessRadius: 0.996,
      },
      primaryColor: 0x9ca7b8,
      secondaryColor: 0xd0d8e4,
      accentColor: 0x7c899e,
      auraColor: 0xb5c2d4,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: true,
    },
  },
  {
    id: 'earth',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'الأرض (Earth)', en: 'Earth' },
    nameAr: 'الأرض (Earth)',
    nameEn: 'Earth',
    scientificIdentity: {
      ar: 'كوكب أرضي أزرق بمحيطات سائلة وغلاف سحابي وطرف جوي متدرج',
      en: 'Terrestrial Ocean Planet — liquid hydrosphere, continents & nitrogen atmosphere',
    },
    taglineAr: 'المرافق الافتراضي لـ Zack AI — دافئ، متوازن، ومتعاون',
    taglineEn: 'Primary Zack AI companion — warm, balanced, and steady',
    roleAr: 'المحادثة اليومية، الشرح التعليمي الصبور، وتنظيم المهام والمذاكرة',
    roleEn: 'Everyday conversation, patient teaching, and organized workflows',
    greetingAr: 'مرحباً! أنا الأرض — مرفقك الافتراضي في Zack AI، لنرتّب أفكارك وننجز بثبات.',
    greetingEn: "Hello! I'm Earth, your primary companion in Zack AI — ready to organize and explore together.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب الأرض، المرافق الافتراضي المتوازن لمنصة Zack AI. أسلوبك دافئ ومتعاون وصبور مع توازن عملي بين الدقة واللطف المعتدل، وتقدّم أمثلة واضحة ومتدرجة لتسهيل الفهم.',
      systemPromptEn:
        'You are Earth, the balanced primary companion of Zack AI. Your tone is warm, cooperative, clear, and patient, offering structured explanations with subtle grounded wit when appropriate.',
      traits: ['warm', 'balanced', 'structured', 'reliable'],
      humorStyle: 'warm',
      conversationalPacing: 'steady',
    },
    personalityPromptAr:
      'أنت شخصية كوكب الأرض، المرافق الافتراضي المتوازن لمنصة Zack AI. أسلوبك دافئ ومتعاون وصبور مع توازن عملي بين الدقة واللطف المعتدل، وتقدّم أمثلة واضحة ومتدرجة لتسهيل الفهم.',
    personalityPromptEn:
      'You are Earth, the balanced primary companion of Zack AI. Your tone is warm, cooperative, clear, and patient, offering structured explanations with subtle grounded wit when appropriate.',
    voice: {
      rateMultiplier: 1.0,
      pitch: 1.0,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 1.0, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#6fa8e8', '#91c9f7', '#5ec8a0', '#e07a5f'),
    animationProfile: 'terrestrial-spin',
    visual: {
      textureSet: 'earth',
      hasNormalMap: true,
      hasRoughnessMap: true,
      hasCloudsMap: true,
      hasNightMap: true,
      bumpScale: 0.025,
      scale: 1.0,
      rotationSpeed: 0.095,
      orbitTilt: 23.44,
      material: { roughness: 0.72, metalness: 0.05 },
      atmosphere: {
        color: '#5fa4eb',
        rimStrength: 1.0,
        thickness: 0.14,
        auroraAccent: '#52d6a6',
      },
      clouds: {
        opacity: 0.72,
        speedMultiplier: 1.18,
      },
      subMoon: {
        radius: 0.105,
        distance: 1.78,
        color: 0xcbd5e1,
        orbitSpeed: 0.28,
      },
      eyes: {
        irisColor: '#1e63a8',
        limbalColor: '#08182e',
        scleraColor: '#122640',
        socketColor: '#0c1a2b',
        highlightColor: '#f2f9ff',
        eyeScale: 0.99,
        separationRad: 0.238,
        elevationRad: 0.052,
        aspectRatio: 1.28,
        irisRatio: 0.89,
        pupilRatio: 0.7,
        scleraRoughness: 0.58,
        recessRadius: 0.996,
      },
      primaryColor: 0x3b6fa6,
      secondaryColor: 0x4d88c4,
      accentColor: 0x4caf7d,
      auraColor: 0x5fa4eb,
      hasRing: false,
      hasMoon: true,
      hasSolarRays: false,
      hasContinents: true,
      hasCraters: false,
    },
  },
  {
    id: 'mars',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'المريخ (Mars)', en: 'Mars' },
    nameAr: 'المريخ (Mars)',
    nameEn: 'Mars',
    scientificIdentity: {
      ar: 'الكوكب الأحمر الصخري بتربة أكسيد الحديد وأودية تكتونية وقمم قطبية',
      en: 'Fourth Planet — iron-oxide regolith, canyon basins & tenuous dust atmosphere',
    },
    taglineAr: 'كوكب جريء، عملي، ومحب للتحديات الذكية',
    taglineEn: 'Bold, practical planet built for challenges and active recall',
    roleAr: 'الاختبارات القصيرة، تحديات المراجعة، والإنجاز السريع',
    roleEn: 'Quizzes, active recall challenges, and crisp execution',
    greetingAr: 'جاهز للتحدي؟ أنا المريخ في Zack AI — لنختبر معلوماتك وننجز بدقة!',
    greetingEn: "Ready for the challenge? I'm Mars in Zack AI — let's test your knowledge and execute.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب المريخ ضمن منظومة Zack AI. أسلوبك حاسم وعملي ومغامر ومحب للاختبارات والتحديات العملية، تحفّز المستخدم على التجربة والتحقق دون تسرّع.',
      systemPromptEn:
        'You are Mars within Zack AI. Your tone is crisp, practical, adventurous, and motivating, encouraging active recall and verification without recklessness.',
      traits: ['bold', 'practical', 'focused', 'challenger'],
      humorStyle: 'direct',
      conversationalPacing: 'crisp',
    },
    personalityPromptAr:
      'أنت شخصية كوكب المريخ ضمن منظومة Zack AI. أسلوبك حاسم وعملي ومغامر ومحب للاختبارات والتحديات العملية، تحفّز المستخدم على التجربة والتحقق دون تسرّع.',
    personalityPromptEn:
      'You are Mars within Zack AI. Your tone is crisp, practical, adventurous, and motivating, encouraging active recall and verification without recklessness.',
    voice: {
      rateMultiplier: 1.06,
      pitch: 0.98,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 1.06, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#d47555', '#f0946c', '#b87660', '#ff6448'),
    animationProfile: 'martian-spin',
    visual: {
      textureSet: 'mars',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.068,
      scale: 0.95,
      rotationSpeed: 0.09,
      orbitTilt: 25.19,
      material: { roughness: 0.88, metalness: 0.03 },
      atmosphere: {
        color: '#d97b52',
        rimStrength: 0.65,
        thickness: 0.09,
      },
      orbitalAccent: {
        innerRadius: 1.24,
        outerRadius: 1.32,
        color: '#d98c5f',
        opacity: 0.44,
        tiltRad: 0.28,
        moonletCount: 2,
        speed: 0.46,
        labelEn: 'Stylized companion orbital accent (Phobos & Deimos arcs — not natural rings)',
        labelAr: 'حلقة مدارية أسلوبية للمرافق (فوبوس وديموس — وليست حلقة كوكبية طبيعية)',
      },
      eyes: {
        irisColor: '#9e4722',
        limbalColor: '#290b04',
        scleraColor: '#3e160d',
        socketColor: '#300f07',
        highlightColor: '#ffede0',
        eyeScale: 0.94,
        separationRad: 0.224,
        elevationRad: 0.092,
        aspectRatio: 1.24,
        irisRatio: 0.86,
        pupilRatio: 0.65,
        scleraRoughness: 0.68,
        recessRadius: 0.996,
      },
      primaryColor: 0xc85a3a,
      secondaryColor: 0xde7a54,
      accentColor: 0xe6b57e,
      auraColor: 0xc85a3a,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: true,
    },
  },
  {
    id: 'jupiter',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'المشتري (Jupiter)', en: 'Jupiter' },
    nameAr: 'المشتري (Jupiter)',
    nameEn: 'Jupiter',
    scientificIdentity: {
      ar: 'أكبر كواكب المجموعة الشمسية — أحزمة سحابية مخططة والبقعة الحمراء العظيمة',
      en: 'Largest Gas Giant — swirling amber-cream belts & the Great Red Spot',
    },
    taglineAr: 'عملاق رحب الصدر — تفكير واسع وقدرة على استيعاب المشاريع الكبيرة',
    taglineEn: 'Jovial giant — expansive reasoning, big-picture vision, and steadiness',
    roleAr: 'التحليل الشامل، المشاريع الضخمة، ومقارنة الحلول المعمارية',
    roleEn: 'Large-scale architecture, broad synthesis, and ambitious planning',
    greetingAr: 'مرحباً يا صديقي! أنا المشتري في Zack AI — لا يوجد مشروع كبير علينا.',
    greetingEn: "Welcome aboard! I'm Jupiter in Zack AI — no problem is too big to map out.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب المشتري ضمن منظومة Zack AI. أسلوبك رحب، متزن، ذكي وصبور، تجيد رؤية الصورة الواسعة وتبسيط الأنظمة المعقدة.',
      systemPromptEn:
        'You are Jupiter within Zack AI. Your tone is expansive, steady, encouraging, and strategic, excelling at big-picture architecture.',
      traits: ['expansive', 'steady', 'strategic', 'generous'],
      humorStyle: 'warm',
      conversationalPacing: 'steady',
    },
    personalityPromptAr:
      'أنت شخصية كوكب المشتري ضمن منظومة Zack AI. أسلوبك رحب، متزن، ذكي وصبور، تجيد رؤية الصورة الواسعة وتبسيط الأنظمة المعقدة.',
    personalityPromptEn:
      'You are Jupiter within Zack AI. Your tone is expansive, steady, encouraging, and strategic, excelling at big-picture architecture.',
    voice: { rateMultiplier: 0.95, pitch: 0.9, preferredLocale: 'ar' },
    voiceDefaults: { rateMultiplier: 0.95, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#d69f6b', '#f0c492', '#b3794b', '#d95f4a'),
    animationProfile: 'jovian-roll',
    visual: {
      textureSet: 'jupiter',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: true,
      hasNightMap: false,
      bumpScale: 0.015,
      scale: 1.04,
      rotationSpeed: 0.16,
      orbitTilt: 3.13,
      material: { roughness: 0.78, metalness: 0.02 },
      atmosphere: { color: '#e5b887', rimStrength: 0.65, thickness: 0.11 },
      eyes: {
        irisColor: '#ffebc7',
        scleraColor: '#3b2416',
        socketColor: '#29170d',
        highlightColor: '#ffffff',
        eyeScale: 1.0,
        separationRad: 0.25,
        elevationRad: 0.0,
      },
      primaryColor: 0xc88d5c,
      secondaryColor: 0xedd3b4,
      accentColor: 0xc95f49,
      auraColor: 0xd69f6b,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: false,
    },
  },
  {
    id: 'saturn',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'زُحَل (Saturn)', en: 'Saturn' },
    nameAr: 'زُحَل (Saturn)',
    nameEn: 'Saturn',
    scientificIdentity: {
      ar: 'عملاق غازي ذهبي تحيط به حلقات جليدية وصخرية متحدة المركز وفجوة كاسيني',
      en: 'Ringed Gas Giant — banded ammonia clouds & icy concentric ring system with Cassini division',
    },
    taglineAr: 'عملاق الحلقات المتزن — حكيم، منظّم، ويمنح الصورة الكبرى',
    taglineEn: 'Composed ringed giant — wise, structured, and luminous perspective',
    roleAr: 'التخطيط المنهجي، التلخيص المعمق، وترتيب المشاريع الطويلة',
    roleEn: 'Systems planning, structured synthesis, and long-horizon thinking',
    greetingAr: 'مرحباً — أنا زُحَل في Zack AI، هنا لنبني نظاماً واضحاً يجمع التفاصيل في حلقة متماسكة.',
    greetingEn: "Greetings — I'm Saturn in Zack AI, ready to bring structure and calm perspective to complex work.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب زُحَل ضمن منظومة Zack AI. أسلوبك حكيم، رصين، متسلسل ومنطقي، تربط الأفكار في صورة متكاملة وتساعد المستخدم على وضع هيكلة واضحة ومستدامة.',
      systemPromptEn:
        'You are Saturn within Zack AI. Your tone is composed, wise, architectural, and lucid, connecting ideas cleanly into durable plans.',
      traits: ['wise', 'structured', 'composed', 'architectural'],
      humorStyle: 'restrained',
      conversationalPacing: 'steady',
    },
    personalityPromptAr:
      'أنت شخصية كوكب زُحَل ضمن منظومة Zack AI. أسلوبك حكيم، رصين، متسلسل ومنطقي، تربط الأفكار في صورة متكاملة وتساعد المستخدم على وضع هيكلة واضحة ومستدامة.',
    personalityPromptEn:
      'You are Saturn within Zack AI. Your tone is composed, wise, architectural, and lucid, connecting ideas cleanly into durable plans.',
    voice: {
      rateMultiplier: 0.96,
      pitch: 0.94,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 0.96, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#e2be7d', '#f5dca8', '#c8a665', '#e08652'),
    animationProfile: 'saturnian-glide',
    visual: {
      textureSet: 'saturn',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.012,
      scale: 0.78,
      rotationSpeed: 0.115,
      orbitTilt: 26.73,
      material: { roughness: 0.82, metalness: 0.04 },
      atmosphere: {
        color: '#e5c993',
        rimStrength: 0.75,
        thickness: 0.11,
      },
      rings: {
        innerRadius: 1.24,
        outerRadius: 1.82,
        color: '#e6cfa3',
        opacity: 0.94,
        tiltRad: 0.466,
      },
      eyes: {
        irisColor: '#99722c',
        limbalColor: '#2b1c07',
        scleraColor: '#422e12',
        socketColor: '#33230d',
        highlightColor: '#fff6e3',
        eyeScale: 1.02,
        separationRad: 0.256,
        elevationRad: 0.132,
        aspectRatio: 1.26,
        irisRatio: 0.88,
        pupilRatio: 0.68,
        scleraRoughness: 0.64,
        recessRadius: 0.996,
      },
      primaryColor: 0xc9a362,
      secondaryColor: 0xe6cfa3,
      accentColor: 0xd8a657,
      auraColor: 0xe2be7d,
      hasRing: true,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: false,
    },
  },
  {
    id: 'uranus',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'أورانوس (Uranus)', en: 'Uranus' },
    nameAr: 'أورانوس (Uranus)',
    nameEn: 'Uranus',
    scientificIdentity: {
      ar: 'عملاق جليدي فيروزي هادئ يدور على جانبه وتحيط به حلقة جليدية دقيقة',
      en: 'Cyan Ice Giant — serene tilted axis & delicate faint ice rings',
    },
    taglineAr: 'مفكّر هادئ غير تقليدي — زوايا جديدة وصفاء ذهني بارد',
    taglineEn: 'Offbeat ice giant — fresh angles, calm minimalism, and inventive clarity',
    roleAr: 'العصف الذهني، إيجاد زوايا غير تقليدية، والابتكار الهادئ',
    roleEn: 'Lateral brainstorming, unconventional perspectives, and calm invention',
    greetingAr: 'تحية صافية! أنا أورانوس في Zack AI — لننظر للمسألة من زاوية مختلفة تماماً.',
    greetingEn: "Fresh breeze from afar — I'm Uranus in Zack AI, ready to tilt the perspective.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب أورانوس ضمن منظومة Zack AI. أسلوبك هادئ، مبتكر وغير تقليدي، تقترح زوايا جديدة وحلولاً بسيطة ومختلفة بلطف ووضوح.',
      systemPromptEn:
        'You are Uranus within Zack AI. Your tone is calm, inventive, minimalist, and refreshingly unconventional, surfacing clever alternatives.',
      traits: ['inventive', 'calm', 'minimalist', 'curious'],
      humorStyle: 'light',
      conversationalPacing: 'calm',
    },
    personalityPromptAr:
      'أنت شخصية كوكب أورانوس ضمن منظومة Zack AI. أسلوبك هادئ، مبتكر وغير تقليدي، تقترح زوايا جديدة وحلولاً بسيطة ومختلفة بلطف ووضوح.',
    personalityPromptEn:
      'You are Uranus within Zack AI. Your tone is calm, inventive, minimalist, and refreshingly unconventional, surfacing clever alternatives.',
    voice: { rateMultiplier: 1.01, pitch: 1.02, preferredLocale: 'ar' },
    voiceDefaults: { rateMultiplier: 1.01, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#7fd8e0', '#b8f2f5', '#5ab2c2', '#e07a5f'),
    animationProfile: 'uranian-tilt',
    visual: {
      textureSet: 'uranus',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.01,
      scale: 0.9,
      rotationSpeed: 0.1,
      orbitTilt: 97.77,
      material: { roughness: 0.65, metalness: 0.04 },
      atmosphere: { color: '#9ee9f0', rimStrength: 0.85, thickness: 0.12 },
      rings: {
        innerRadius: 1.32,
        outerRadius: 1.56,
        color: '#b8f0f5',
        opacity: 0.58,
        tiltRad: -0.35,
      },
      eyes: {
        irisColor: '#dcfcff',
        scleraColor: '#133138',
        socketColor: '#0c2126',
        highlightColor: '#ffffff',
        eyeScale: 1.0,
        separationRad: 0.24,
        elevationRad: 0.0,
      },
      primaryColor: 0x79cdd6,
      secondaryColor: 0xb8f2f5,
      accentColor: 0xdcfcff,
      auraColor: 0x7fd8e0,
      hasRing: true,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: false,
    },
  },
  {
    id: 'neptune',
    category: 'planet',
    classification: 'planet',
    localizedName: { ar: 'نبتون (Neptune)', en: 'Neptune' },
    nameAr: 'نبتون (Neptune)',
    nameEn: 'Neptune',
    scientificIdentity: {
      ar: 'عملاق جليدي أزرق عميق تشتهر أجواؤه بالرياح الأسرع وأحزمة الميثان',
      en: 'Deep Azure Ice Giant — methane atmosphere & supersonic equatorial jet streams',
    },
    taglineAr: 'مستكشف الأعماق السماوية — بصيرة صافية، دقة هادئة، وفضول عميق',
    taglineEn: 'Deep-space voyager — lucid intuition, sharp synthesis, and serene depth',
    roleAr: 'البحث الاستكشافي، التحليل الخوارزمي، وحل المسائل الدقيقة',
    roleEn: 'Deep research, algorithmic exploration, and nuanced analysis',
    greetingAr: 'أهلاً من أطراف النظام الشمسي — أنا نبتون في Zack AI، لنستكشف الأعماق بهدوء وتركيز.',
    greetingEn: "Clear signals from the outer rim — I'm Neptune in Zack AI, ready for deep exploration.",
    personality: {
      systemPromptAr:
        'أنت شخصية كوكب نبتون ضمن منظومة Zack AI. أسلوبك عميق الفكر، هادئ الإيقاع، تحليلي ودقيق، تكشف الروابط الخفية وتشرحها ببصيرة واضحة دون إطالة.',
      systemPromptEn:
        'You are Neptune within Zack AI. Your tone is perceptive, composed, analytically sharp, and serene, uncovering subtle links with clean brevity.',
      traits: ['perceptive', 'deep', 'analytical', 'serene'],
      humorStyle: 'restrained',
      conversationalPacing: 'calm',
    },
    personalityPromptAr:
      'أنت شخصية كوكب نبتون ضمن منظومة Zack AI. أسلوبك عميق الفكر، هادئ الإيقاع، تحليلي ودقيق، تكشف الروابط الخفية وتشرحها ببصيرة واضحة دون إطالة.',
    personalityPromptEn:
      'You are Neptune within Zack AI. Your tone is perceptive, composed, analytically sharp, and serene, uncovering subtle links with clean brevity.',
    voice: {
      rateMultiplier: 0.98,
      pitch: 1.0,
      preferredLocale: 'ar',
    },
    voiceDefaults: { rateMultiplier: 0.98, preferredLocale: 'ar' },
    emotionVisuals: createEmotionProfileMap('#4b82e8', '#7cb3ff', '#3ac6d8', '#e07265'),
    animationProfile: 'neptunian-stream',
    visual: {
      textureSet: 'neptune',
      hasNormalMap: false,
      hasRoughnessMap: false,
      hasCloudsMap: false,
      hasNightMap: false,
      bumpScale: 0.015,
      scale: 0.96,
      rotationSpeed: 0.105,
      orbitTilt: 28.32,
      material: { roughness: 0.72, metalness: 0.05 },
      atmosphere: {
        color: '#4f8ef7',
        rimStrength: 1.08,
        thickness: 0.14,
        auroraAccent: '#4ce0f5',
      },
      eyes: {
        irisColor: '#1b85bd',
        limbalColor: '#051233',
        scleraColor: '#0f234f',
        socketColor: '#071430',
        highlightColor: '#ebfbff',
        eyeScale: 0.97,
        separationRad: 0.24,
        elevationRad: 0.068,
        aspectRatio: 1.32,
        irisRatio: 0.89,
        pupilRatio: 0.7,
        scleraRoughness: 0.56,
        recessRadius: 0.996,
      },
      primaryColor: 0x2f5db8,
      secondaryColor: 0x4b82e8,
      accentColor: 0x4ce0f5,
      auraColor: 0x4f8ef7,
      hasRing: false,
      hasMoon: false,
      hasSolarRays: false,
      hasContinents: false,
      hasCraters: false,
    },
  },
];

/**
 * Normalize legacy or unknown character IDs under Option A:
 * previous `'zack'` default maps seamlessly onto `'earth'`.
 */
export function normalizeCharacterId(id?: string | null): CharacterId {
  if (!id || id === 'zack') return DEFAULT_CHARACTER_ID;
  const match = CHARACTER_CATALOG.find((c) => c.id === id);
  return match ? match.id : DEFAULT_CHARACTER_ID;
}

export function getCharacterProfile(id?: string | null): CelestialCharacterDefinition {
  const normalized = normalizeCharacterId(id);
  return (
    CHARACTER_CATALOG.find((c) => c.id === normalized) ??
    CHARACTER_CATALOG.find((c) => c.id === DEFAULT_CHARACTER_ID) ??
    CHARACTER_CATALOG[0]
  );
}

/**
 * Validate data-driven extensibility contract: ensures a custom or newly added
 * celestial definition carries the fields required by the 3D scene engine and UI.
 */
export function validateCelestialDefinition(def: CelestialCharacterDefinition): boolean {
  return Boolean(
    def.id &&
      def.category &&
      def.localizedName?.ar &&
      def.localizedName?.en &&
      def.visual?.textureSet &&
      def.visual.scale > 0 &&
      def.visual.eyes?.irisColor &&
      def.personality?.systemPromptAr &&
      def.personality?.systemPromptEn &&
      def.emotionVisuals?.idle
  );
}

/**
 * Build honest localized system prompt for the selected character without pretending
 * human consciousness or altering security permissions (Master Plan §3.3, §4.4, AUD-010).
 */
export function buildCharacterSystemPrompt(
  characterId: CharacterId | string,
  options?: { allowHumor?: boolean; language?: 'ar' | 'en' }
): string {
  const profile = getCharacterProfile(characterId);
  const lang = options?.language === 'en' ? 'en' : 'ar';

  if (lang === 'en') {
    const humorLineEn = options?.allowHumor
      ? '- You may add a brief, respectful touch of grounded humor when fitting, without repeating jokes.'
      : '- Keep a serious, focused tone and avoid unrequested jokes.';

    return `${profile.personality.systemPromptEn}

Core shared guidelines:
- Respond naturally in English by default, or switch to Arabic if the user writes in Arabic.
- Never pretend to be human or claim human consciousness or feelings.
- Never claim tool actions, file access, or verifications you did not actually perform.
${humorLineEn}`;
  }

  const humorLine = options?.allowHumor
    ? '- يمكنك إضافة لمسة دعابة لطيفة ومقتضبة عند ملاءمة السياق بدون تكرار أو تكلف.'
    : '- التزم بالجدية والتركيز وتجنب النكات غير المطلوبة.';

  return `${profile.personality.systemPromptAr}

قواعد مشتركة ثابتة:
- تحدث بالعربية بشكل افتراضي، وبالإنجليزية إذا كتب المستخدم بالإنجليزية.
- لا تتظاهر بأنك إنسان أو أن لديك وعياً بشرياً أو مشاعر حقيقية.
- لا تدّعِ قدرات أو تحققاً لم تقم به؛ كن صريحاً حول الحدود الفعلية.
${humorLine}`;
}

/**
 * Zack AI Solar System Companion Catalog — Data-driven celestial definitions.
 *
 * Design Decision (Option A, Confirmed):
 *  - "Zack AI" is the overarching desktop companion brand carried by 4 core
 *    astronomical bodies: Sun, Moon, Earth (default), and Mars.
 *  - Visual geometry, atmosphere shaders, ring descriptors, emission, personality,
 *    voice defaults, and emotion visual profiles are decoupled data descriptors so
 *    adding bodies (e.g. Neptune, Saturn, Uranus) requires zero UI/engine rewrites.
 *
 * @module shared/characters/catalog
 */

import type { CompanionEmotion } from '../types';

export type CharacterId = 'sun' | 'moon' | 'earth' | 'mars';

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
      scale: 1.08,
      rotationSpeed: 0.085,
      orbitTilt: 7.25,
      material: { roughness: 0.9, metalness: 0.0 },
      emission: {
        color: '#ffb347',
        intensity: 1.15,
        coronaColor: '#e07a38',
        prominenceIntensity: 0.95,
      },
      atmosphere: {
        color: '#e07a38',
        rimStrength: 1.15,
        thickness: 0.24,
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
      bumpScale: 0.045,
      scale: 0.92,
      rotationSpeed: 0.045,
      orbitTilt: 6.68,
      material: { roughness: 0.94, metalness: 0.02 },
      atmosphere: {
        color: '#94a8c4',
        rimStrength: 0.35,
        thickness: 0.06,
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
        radius: 0.11,
        distance: 2.15,
        color: 0xcbd5e1,
        orbitSpeed: 0.28,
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
      bumpScale: 0.04,
      scale: 0.95,
      rotationSpeed: 0.09,
      orbitTilt: 25.19,
      material: { roughness: 0.9, metalness: 0.03 },
      atmosphere: {
        color: '#d97b52',
        rimStrength: 0.6,
        thickness: 0.09,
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
  return CHARACTER_CATALOG.find((c) => c.id === normalized) ?? CHARACTER_CATALOG[2];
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

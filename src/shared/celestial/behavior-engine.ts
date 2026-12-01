/**
 * Separated Companion Behavior Layer (§8)
 *
 * Strictly decouples:
 *  - Emotion (`CompanionEmotion`): affective shading & shader targets
 *  - Animation (`CelestialAnimationState`): pure kinematic profile preset
 *  - Behavior (`CompanionBehaviorEvent` -> `BehaviorDirective`): opt-in policy-gated
 *    reactions that respect Focus, Quiet, Hidden, Muted, and Quiet Hours rules.
 *
 * @module shared/celestial/behavior-engine
 */

import { getCharacterProfile } from '../characters/catalog';
import type { CompanionEmotion, PetSettings } from '../types';

export type CelestialAnimationState =
  | 'rest'
  | 'drift'
  | 'attentive'
  | 'speak-pulse'
  | 'celebrate-gleam'
  | 'sleep-dim'
  | 'concerned-dim';

export type CompanionBehaviorEvent =
  | 'app-opened'
  | 'study-started'
  | 'document-attached'
  | 'task-started'
  | 'task-finished'
  | 'task-failed'
  | 'help-requested'
  | 'focus-enabled'
  | 'quiet-enabled';

export interface BehaviorDirective {
  event: CompanionBehaviorEvent;
  emotion: CompanionEmotion;
  animation: CelestialAnimationState;
  shouldShowBubble: boolean;
  bubbleText?: string;
}

/**
 * Pure policy gate mirrored cleanly for both main and renderer behavior routing.
 */
export function canSurfaceProactiveBubble(settings: PetSettings, nowDate = new Date()): boolean {
  if (!settings.visible || settings.muted || settings.proactiveEnabled === false) return false;
  if (settings.mode === 'focus' || settings.mode === 'quiet' || settings.mode === 'hidden') {
    return false;
  }
  if (settings.quietHoursEnabled && settings.quietHoursStart && settings.quietHoursEnd) {
    const curMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    const [sh, sm] = settings.quietHoursStart.split(':').map(Number);
    const [eh, em] = settings.quietHoursEnd.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin <= endMin) {
      if (curMin >= startMin && curMin < endMin) return false;
    } else if (curMin >= startMin || curMin < endMin) {
      return false;
    }
  }
  return true;
}

/**
 * Map emotion + reduced-motion into a pure kinematic animation preset without coupling
 * behavior policy decisions into rendering code.
 */
export function resolveAnimationForEmotion(
  emotion: CompanionEmotion,
  reducedMotion: boolean
): CelestialAnimationState {
  if (reducedMotion) return 'rest';
  switch (emotion) {
    case 'speaking':
      return 'speak-pulse';
    case 'celebrating':
    case 'happy':
      return 'celebrate-gleam';
    case 'listening':
    case 'curious':
    case 'thinking':
      return 'attentive';
    case 'sleepy':
      return 'sleep-dim';
    case 'concerned':
    case 'error':
      return 'concerned-dim';
    case 'focused':
    case 'idle':
    default:
      return 'drift';
  }
}

/**
 * Evaluate a domain event against active character identity, user language, and
 * privacy/focus preferences cleanly.
 */
export function evaluateCompanionBehavior(params: {
  event: CompanionBehaviorEvent;
  settings: PetSettings;
  language: 'ar' | 'en';
  nowDate?: Date;
}): BehaviorDirective {
  const { event, settings, language, nowDate } = params;
  const profile = getCharacterProfile(settings.activeCharacterId);
  const canBubble = canSurfaceProactiveBubble(settings, nowDate);
  const isEn = language === 'en';

  let emotion: CompanionEmotion = 'idle';
  let bubbleText: string | undefined;

  switch (event) {
    case 'app-opened':
      emotion = 'happy';
      bubbleText = isEn ? profile.greetingEn : profile.greetingAr;
      break;
    case 'study-started':
      emotion = 'focused';
      bubbleText = isEn
        ? `${profile.localizedName.en}: Focus mode ready for steady study.`
        : `${profile.localizedName.ar}: جاهز لجلسة مذاكرة هادئة ومركّزة.`;
      break;
    case 'document-attached':
      emotion = 'curious';
      bubbleText = isEn
        ? 'Document indexed for conversation context.'
        : 'تم تجهيز المستند ضمن سياق المحادثة.';
      break;
    case 'task-started':
      emotion = 'thinking';
      break;
    case 'task-finished':
      emotion = 'celebrating';
      bubbleText = isEn ? 'Task complete.' : 'اكتملت المهمة بنجاح.';
      break;
    case 'task-failed':
      emotion = 'concerned';
      bubbleText = isEn ? 'Task stopped — review details.' : 'توقفت المهمة — راجع التفاصيل.';
      break;
    case 'help-requested':
      emotion = 'curious';
      break;
    case 'focus-enabled':
      emotion = 'focused';
      break;
    case 'quiet-enabled':
      emotion = 'sleepy';
      break;
  }

  const animation = resolveAnimationForEmotion(emotion, settings.reducedMotion);
  return {
    event,
    emotion,
    animation,
    shouldShowBubble: canBubble && Boolean(bubbleText),
    bubbleText: canBubble ? bubbleText : undefined,
  };
}

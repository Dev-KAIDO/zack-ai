/**
 * Lightweight deterministic emotional reaction detector so the companion reacts
 * empathetically and automatically to user messages & real app outcomes.
 *
 * @module shared/celestial/emotion-sense
 */

import type { CompanionEmotion } from '../types';

const HAPPY_PATTERNS =
  /(شكراً|شكرا|ممتاز|رائع|جميل|مذهل|أحسنت|احسنت|برافو|حبيب|يعطيك العافية|موفق|فرحان|مبسوط|سعيد|thanks|thank you|awesome|great|amazing|love it|nice job|perfect|bravo|happy|yay)/i;

const CELEBRATE_PATTERNS =
  /(مبروك|نجحنا|نجحت|انتهينا|أنهينا|انهينا|تم بنجاح|فزت|congrats|congratulations|succeeded|we did it|fixed it|shipped)/i;

const SAD_PATTERNS =
  /(حزين|زعلان|مكتئب|تعبان|ضايق|آسف|اسف|للأسف|للاسف|فشلت|خسرت|دموع|بكاء|سيئ|صعب جداً|محبط|sad|sorry|upset|unhappy|depressed|cry|crying|tired|disappointed|unfortunately|frustrated|broken)/i;

const CONCERNED_PATTERNS =
  /(خطأ|مشكلة|خلل|عطل|تحذير|خطر|غاضب|معصب|error|failed|bug|crash|warning|danger|broken|angry|issue|problem)/i;

const CURIOUS_PATTERNS =
  /(؟|\?|كيف|ليش|لماذا|ماذا|ما هو|ما هي|متى|أين|هل يمكن|why|how|what|when|where|wonder|curious|explain)/i;

/**
 * Infer a gentle, empathetic companion emotion from user or status text.
 */
export function detectMessageEmotion(text: string): CompanionEmotion {
  const sample = text.trim();
  if (!sample) return 'idle';
  if (CELEBRATE_PATTERNS.test(sample)) return 'celebrating';
  if (SAD_PATTERNS.test(sample)) return 'sad';
  if (HAPPY_PATTERNS.test(sample)) return 'happy';
  if (CONCERNED_PATTERNS.test(sample)) return 'concerned';
  if (CURIOUS_PATTERNS.test(sample)) return 'curious';
  return 'thinking';
}

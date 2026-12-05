/**
 * Optional Opt-In Neural Cloud TTS Provider (OpenAI `/v1/audio/speech`).
 *
 * Disabled unless the user explicitly opts into `cloudTtsOptIn: true` AND
 * has configured an OpenAI API key inside Main-process `SecureStorage`.
 * Outputs uncompressed PCM WAV so both RMS lip-sync and speaker routing (`setSinkId`) work.
 *
 * @module main/voice/tts-openai-optional
 */

import type {
  VoiceProfileInfo,
  VoiceSynthesisRequest,
  VoiceSynthesisResult,
} from '../../shared/types';
import type { SecureStorage } from '../providers/secure-storage';
import { computeWavLipSyncFrames } from './tts-windows';
import type { TTSProvider } from './types';

const SECRET_KEY_NAME = 'provider.openai.apiKey';
const SPEECH_ENDPOINT = 'https://api.openai.com/v1/audio/speech';

const OPENAI_NEURAL_VOICES: Array<{ id: string; label: string; gender: string }> = [
  { id: 'coral', label: 'Coral (Warm Bilingual Neural)', gender: 'Female' },
  { id: 'sage', label: 'Sage (Calm Clear Neural)', gender: 'Female' },
  { id: 'nova', label: 'Nova (Bright Expressive Neural)', gender: 'Female' },
  { id: 'onyx', label: 'Onyx (Deep Steady Neural)', gender: 'Male' },
  { id: 'alloy', label: 'Alloy (Balanced Neutral Neural)', gender: 'Neutral' },
  { id: 'shimmer', label: 'Shimmer (Soft Crisp Neural)', gender: 'Female' },
];

export class OpenAINeuralTTSProvider implements TTSProvider {
  readonly id = 'openai-tts';
  readonly name = 'OpenAI Neural Speech (Opt-In Cloud)';
  readonly isCloud = true;
  readonly description =
    'صوت عصبي طبيعي للعربية والإنجليزية (يتطلب موافقتك الصريحة ومفتاح OpenAI وإنترنت)';

  private readonly storage?: SecureStorage;

  constructor(storage?: SecureStorage) {
    this.storage = storage;
  }

  async isAvailable(): Promise<boolean> {
    if (!this.storage) return false;
    const key = this.storage.retrieveSecret(SECRET_KEY_NAME);
    return Boolean(key && key.trim().length > 8);
  }

  async listVoices(): Promise<VoiceProfileInfo[]> {
    return OPENAI_NEURAL_VOICES.map((v) => ({
      id: v.id,
      name: v.label,
      locale: 'ar-SA / en-US',
      gender: v.gender,
      providerId: this.id,
    }));
  }

  async synthesize(req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult> {
    const cleanText = req.text.trim().slice(0, 1500);
    if (!cleanText) {
      return { providerId: this.id, mimeType: 'audio/wav', frames: [] };
    }

    const apiKey = this.storage ? this.storage.retrieveSecret(SECRET_KEY_NAME) : null;
    if (!apiKey?.trim()) {
      throw new Error('مفتاح OpenAI API غير مهيأ للصوت السحابي العصبي.');
    }

    const validVoice = OPENAI_NEURAL_VOICES.some((v) => v.id === req.voiceId)
      ? req.voiceId!
      : 'coral';
    const speed = Math.min(2.0, Math.max(0.5, req.speed ?? 1.0));

    const res = await fetch(SPEECH_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        input: cleanText,
        voice: validVoice,
        response_format: 'wav',
        speed,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`OpenAI TTS HTTP ${res.status}: ${errBody.slice(0, 160)}`);
    }

    const arrayBuf = await res.arrayBuffer();
    const wavBuffer = Buffer.from(arrayBuf);
    const frames = computeWavLipSyncFrames(wavBuffer, 40);

    return {
      providerId: this.id,
      mimeType: 'audio/wav',
      audioBase64: wavBuffer.toString('base64'),
      frames,
      syncStrategy: 'rms-envelope-approx',
      resolvedVoiceId: validVoice,
      effectiveSpeed: speed,
      effectivePitch: req.pitch,
      diagnosticReason: 'openai-neural-wav',
    };
  }
}

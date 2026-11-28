/**
 * Gemini Cloud STT Provider — Transcribes Arabic/English microphone audio
 * using the configured Gemini provider inside Main Process.
 *
 * Clearly marked `isCloud: true` per Master Plan v3.0 (§11.1).
 *
 * @module main/voice/stt-gemini
 */

import crypto from 'crypto';
import type {
  ChatMessage,
  VoiceTranscriptionRequest,
  VoiceTranscriptionResult,
} from '../../shared/types';
import type { ProviderRegistry } from '../providers/registry';
import type { STTProvider } from './types';

const MAX_AUDIO_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB binary cap

export class GeminiSTTProvider implements STTProvider {
  readonly id = 'gemini-stt';
  readonly name = 'Gemini Cloud Speech (AR / EN)';
  readonly isCloud = true;
  readonly requiresKey = true;
  readonly description = 'نسخ صوتي سحابي دقيق للعربية والإنجليزية عبر Google Gemini';

  private readonly registry: ProviderRegistry;

  constructor(registry: ProviderRegistry) {
    this.registry = registry;
  }

  async isAvailable(): Promise<boolean> {
    const provider = this.registry.get('gemini') ?? (await this.registry.getDefault());
    return provider ? provider.isConfigured() : false;
  }

  async transcribe(req: VoiceTranscriptionRequest): Promise<VoiceTranscriptionResult> {
    if (!req.audioBase64 || req.audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
      throw new Error('حجم التسجيل الصوتي فارغ أو يتجاوز الحد المسموح.');
    }

    const provider = this.registry.get('gemini') ?? (await this.registry.getDefault());
    if (!provider || !(await provider.isConfigured())) {
      throw new Error('يلزم إعداد مفتاح Gemini API لاستخدام النسخ الصوتي السحابي.');
    }

    const langHint =
      req.languageHint === 'ar'
        ? 'The speaker is likely speaking Arabic.'
        : req.languageHint === 'en'
          ? 'The speaker is likely speaking English.'
          : 'Auto-detect Arabic or English.';

    const messages: ChatMessage[] = [
      {
        id: crypto.randomUUID(),
        role: 'user',
        content: `Transcribe the attached audio accurately word-for-word. ${langHint} Return ONLY the transcribed text with no quotes, timestamps, or commentary. If the audio is silent or unintelligible, return an empty string.`,
        timestamp: Date.now(),
      },
    ];

    const response = await provider.chat({
      messages,
      audio: [
        {
          mimeType: req.mimeType || 'audio/webm',
          dataBase64: req.audioBase64,
        },
      ],
      systemPrompt:
        'You are a literal speech-to-text transcription engine. Output only the spoken transcript.',
      temperature: 0,
      maxTokens: 1024,
    });

    return {
      text: response.text.trim(),
      providerId: this.id,
      isCloud: true,
    };
  }
}

/**
 * Voice Provider Contracts (STT & TTS).
 *
 * @module main/voice/types
 */

import type {
  VoiceProfileInfo,
  VoiceSynthesisRequest,
  VoiceSynthesisResult,
  VoiceTranscriptionRequest,
  VoiceTranscriptionResult,
} from '../../shared/types';

export interface STTProvider {
  readonly id: string;
  readonly name: string;
  readonly isCloud: boolean;
  readonly requiresKey: boolean;
  readonly description: string;

  isAvailable(): Promise<boolean>;
  transcribe(req: VoiceTranscriptionRequest): Promise<VoiceTranscriptionResult>;
}

export interface TTSProvider {
  readonly id: string;
  readonly name: string;
  readonly isCloud: boolean;
  readonly description: string;

  isAvailable(): Promise<boolean>;
  listVoices(): Promise<VoiceProfileInfo[]>;
  synthesize(req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult>;
}

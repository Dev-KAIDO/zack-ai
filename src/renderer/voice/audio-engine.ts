/**
 * Renderer Voice Audio Engine — Microphone capture, audio device selection,
 * WAV/SpeechSynthesis playback, barge-in interruption, and lip-sync sampling.
 *
 * @module renderer/voice/audio-engine
 */

import { resolveSpeechTelemetrySample } from '../../shared/celestial/speech-telemetry';
import type { LipSyncFrame } from '../../shared/types';

export interface AudioDeviceItem {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export class VoiceAudioEngine {
  // Microphone recording state
  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private micContext: AudioContext | null = null;
  private micRafId: number | null = null;
  private recordedMimeType = 'audio/webm';

  // Playback state
  private activeAudio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private playRafId: number | null = null;
  private speechFallbackTimer: ReturnType<typeof setInterval> | null = null;

  async listAudioDevices(): Promise<{
    inputs: AudioDeviceItem[];
    outputs: AudioDeviceItem[];
  }> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { inputs: [], outputs: [] };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs: AudioDeviceItem[] = [];
    const outputs: AudioDeviceItem[] = [];

    for (const d of devices) {
      if (d.kind === 'audioinput') {
        inputs.push({
          deviceId: d.deviceId,
          label: d.label || `Microphone (${d.deviceId.slice(0, 6)})`,
          kind: 'audioinput',
        });
      } else if (d.kind === 'audiooutput') {
        outputs.push({
          deviceId: d.deviceId,
          label: d.label || `Speaker (${d.deviceId.slice(0, 6)})`,
          kind: 'audiooutput',
        });
      }
    }

    return { inputs, outputs };
  }

  async startRecording(
    options: { deviceId?: string; noiseSuppression?: boolean },
    onLevel: (level: number) => void
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('واجهة المايكروفون غير متوفرة في هذه البيئة.');
    }

    const constraints: MediaStreamConstraints = {
      audio: {
        ...(options.deviceId && options.deviceId !== 'default'
          ? { deviceId: { exact: options.deviceId } }
          : {}),
        echoCancellation: true,
        noiseSuppression: options.noiseSuppression ?? true,
        autoGainControl: true,
      },
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.mediaStream = stream;
    this.recordedChunks = [];

    const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    this.recordedMimeType = supportedMime ? supportedMime.split(';')[0] : 'audio/webm';

    const recorder = supportedMime
      ? new MediaRecorder(stream, { mimeType: supportedMime })
      : new MediaRecorder(stream);

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };
    recorder.start(150);
    this.mediaRecorder = recorder;

    // Live microphone RMS level indicator
    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.micContext = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!this.mediaStream) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / data.length);
        onLevel(Math.min(1, rms * 4));
        this.micRafId = requestAnimationFrame(tick);
      };
      this.micRafId = requestAnimationFrame(tick);
    } catch {
      onLevel(0.2);
    }
  }

  async stopRecording(): Promise<{ audioBase64: string; mimeType: string } | null> {
    if (this.micRafId !== null) {
      cancelAnimationFrame(this.micRafId);
      this.micRafId = null;
    }

    if (this.micContext) {
      await this.micContext.close().catch(() => {});
      this.micContext = null;
    }

    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;

    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.recordedChunks.length === 0) {
      return null;
    }

    const blob = new Blob(this.recordedChunks, { type: this.recordedMimeType });
    this.recordedChunks = [];
    const buf = await blob.arrayBuffer();
    return {
      audioBase64: arrayBufferToBase64(buf),
      mimeType: this.recordedMimeType,
    };
  }

  async playWavWithLipSync(
    params: {
      audioBase64: string;
      mimeType: string;
      volume: number;
      outputDeviceId?: string;
      frames: LipSyncFrame[];
    },
    onAmplitude: (amp: number) => void,
    onDone: () => void
  ): Promise<void> {
    this.stopSpeaking(onAmplitude);

    const blob = base64ToBlob(params.audioBase64, params.mimeType || 'audio/wav');
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = Math.min(Math.max(params.volume, 0), 1);

    if (
      params.outputDeviceId &&
      params.outputDeviceId !== 'default' &&
      'setSinkId' in audio &&
      typeof (audio as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId ===
        'function'
    ) {
      try {
        await (audio as HTMLMediaElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(
          params.outputDeviceId
        );
      } catch {
        // Fallback silently to default speaker if device unavailable
      }
    }

    this.activeAudio = audio;
    this.activeBlobUrl = url;

    const cleanup = () => {
      if (this.playRafId !== null) {
        cancelAnimationFrame(this.playRafId);
        this.playRafId = null;
      }
      if (this.activeBlobUrl) {
        URL.revokeObjectURL(this.activeBlobUrl);
        this.activeBlobUrl = null;
      }
      this.activeAudio = null;
      onAmplitude(0);
      onDone();
    };

    audio.onended = cleanup;
    audio.onerror = cleanup;

    await audio.play();

    let frameIdx = 0;
    const syncLoop = () => {
      if (!this.activeAudio || this.activeAudio.paused) return;
      const ms = this.activeAudio.currentTime * 1000;
      while (frameIdx + 1 < params.frames.length && params.frames[frameIdx + 1].timeMs <= ms) {
        frameIdx++;
      }
      const frame = params.frames[frameIdx];
      const telemetry = frame
        ? resolveSpeechTelemetrySample(frame, 'rms-envelope-approx')
        : resolveSpeechTelemetrySample({ amplitude: 0.32 }, 'rms-envelope-approx');
      onAmplitude(telemetry.amplitude);
      this.playRafId = requestAnimationFrame(syncLoop);
    };
    this.playRafId = requestAnimationFrame(syncLoop);
  }

  speakWithBrowserFallback(
    params: {
      text: string;
      language: 'ar' | 'en';
      speed: number;
      volume: number;
      pitch?: number;
      voiceId?: string;
    },
    onAmplitude: (amp: number) => void,
    onDone: () => void
  ): void {
    this.stopSpeaking(onAmplitude);

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(params.text);
    utterance.lang = params.language === 'ar' ? 'ar-SA' : 'en-US';
    utterance.rate = params.speed;
    utterance.pitch = params.pitch ?? 1.0;
    utterance.volume = params.volume;

    const voices = window.speechSynthesis.getVoices();
    const explicit = params.voiceId
      ? voices.find((v) => v.name === params.voiceId || v.voiceURI === params.voiceId)
      : undefined;
    const match =
      explicit ??
      voices.find((v) =>
        v.lang.toLowerCase().startsWith(params.language === 'ar' ? 'ar' : 'en')
      );
    if (match) {
      utterance.voice = match;
    }

    let phase = 0;
    utterance.onstart = () => {
      this.speechFallbackTimer = setInterval(() => {
        phase += 0.55;
        onAmplitude(0.25 + Math.abs(Math.sin(phase)) * 0.65);
      }, 50);
    };

    utterance.onboundary = () => {
      onAmplitude(0.85);
    };

    const finish = () => {
      if (this.speechFallbackTimer) {
        clearInterval(this.speechFallbackTimer);
        this.speechFallbackTimer = null;
      }
      onAmplitude(0);
      onDone();
    };

    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }

  stopSpeaking(onAmplitude?: (amp: number) => void): void {
    if (this.playRafId !== null) {
      cancelAnimationFrame(this.playRafId);
      this.playRafId = null;
    }
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio.src = '';
      this.activeAudio = null;
    }
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    if (this.speechFallbackTimer) {
      clearInterval(this.speechFallbackTimer);
      this.speechFallbackTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    onAmplitude?.(0);
  }
}

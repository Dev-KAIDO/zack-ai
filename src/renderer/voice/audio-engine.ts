/**
 * Renderer Voice Audio Engine — Microphone capture, audio device selection,
 * WAV/SpeechSynthesis playback, barge-in interruption, and lip-sync sampling.
 *
 * @module renderer/voice/audio-engine
 */

import { resolveSpeechTelemetrySample } from '../../shared/celestial/speech-telemetry';
import type { LipSyncFrame, VoiceProfileInfo } from '../../shared/types';

export interface AudioDeviceItem {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}

export function resolveMicErrorMessage(err: unknown, language: 'ar' | 'en' = 'ar'): string {
  const errName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return language === 'en'
      ? 'Microphone permission was denied. Allow mic access in Windows Privacy settings.'
      : 'تم رفض إذن المايكروفون. فعّل الوصول للمايكروفون من إعدادات الخصوصية في Windows.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return language === 'en'
      ? 'No microphone input device was found or selected device is disconnected.'
      : 'لم يُعثر على جهاز مايكروفون متصل أو تم فصله.';
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return language === 'en'
      ? 'The microphone is busy in another application.'
      : 'المايكروفون مستخدم حالياً من تطبيق آخر.';
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return language === 'en'
    ? 'Could not access microphone. Check system audio permissions.'
    : 'تعذر الوصول إلى المايكروفون. تحقق من أذونات النظام.';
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
  private recordStartedAtMs = 0;

  // Playback state
  private activeAudio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private playRafId: number | null = null;
  private speechFallbackTimer: ReturnType<typeof setInterval> | null = null;
  private speechWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private speechGen = 0;

  async listBrowserVoices(): Promise<VoiceProfileInfo[]> {
    const voices = await this.waitForBrowserVoices(800);
    return voices.map((v) => ({
      id: v.name,
      name: `${v.name} (OneCore/Browser)`,
      locale: v.lang || 'en-US',
      providerId: 'browser-speech',
    }));
  }

  private async waitForBrowserVoices(timeoutMs = 800): Promise<SpeechSynthesisVoice[]> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const immediate = window.speechSynthesis.getVoices();
    if (immediate.length > 0) return immediate;

    return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
        resolve(window.speechSynthesis.getVoices());
      };
      const onVoices = () => done();
      const timer = setTimeout(done, timeoutMs);
      window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    });
  }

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
    onLevel: (level: number) => void,
    onUnexpectedEnd?: () => void
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('واجهة المايكروفون أو MediaRecorder غير متوفرة في هذه البيئة.');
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

    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
          onUnexpectedEnd?.();
        }
      };
    }

    const preferredTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    this.recordedMimeType = supportedMime ? supportedMime.split(';')[0] : 'audio/webm';

    let recorder: MediaRecorder;
    try {
      recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };
      recorder.onerror = () => {
        this.recordedChunks = [];
      };
      recorder.start(150);
    } catch (recorderErr) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during cleanup
        }
      }
      this.mediaStream = null;
      this.mediaRecorder = null;
      this.recordedChunks = [];
      throw recorderErr;
    }
    this.mediaRecorder = recorder;
    this.recordStartedAtMs = Date.now();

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

  async stopRecording(): Promise<{
    audioBase64: string;
    mimeType: string;
    byteLength: number;
    durationMs: number;
  } | null> {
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
        let settled = false;
        const finishStop = () => {
          if (settled) return;
          settled = true;
          clearTimeout(failsafe);
          resolve();
        };
        const failsafe = setTimeout(finishStop, 1500);
        recorder.onstop = finishStop;
        try {
          recorder.stop();
        } catch {
          finishStop();
        }
      });
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    const durationMs = this.recordStartedAtMs > 0 ? Math.max(0, Date.now() - this.recordStartedAtMs) : 0;
    this.recordStartedAtMs = 0;

    if (this.recordedChunks.length === 0) {
      return null;
    }

    const blob = new Blob(this.recordedChunks, { type: this.recordedMimeType });
    this.recordedChunks = [];
    const buf = await blob.arrayBuffer();
    if (buf.byteLength < 64) {
      return null;
    }
    return {
      audioBase64: arrayBufferToBase64(buf),
      mimeType: this.recordedMimeType,
      byteLength: buf.byteLength,
      durationMs,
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
    onDone: () => void,
    onError?: (reason: string) => void,
    onDeviceWarning?: (reason: string) => void
  ): Promise<void> {
    this.stopSpeaking(onAmplitude);
    const playGen = ++this.speechGen;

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
      } catch (sinkErr) {
        const msg = sinkErr instanceof Error ? sinkErr.message : String(sinkErr);
        onDeviceWarning?.(`Selected speaker unavailable (${msg}); using OS default output.`);
      }
    }

    if (playGen !== this.speechGen) {
      URL.revokeObjectURL(url);
      return;
    }

    this.activeAudio = audio;
    this.activeBlobUrl = url;

    let settled = false;
    const cleanup = () => {
      if (this.playRafId !== null) {
        cancelAnimationFrame(this.playRafId);
        this.playRafId = null;
      }
      if (this.activeBlobUrl) {
        URL.revokeObjectURL(this.activeBlobUrl);
        this.activeBlobUrl = null;
      }
      if (this.activeAudio === audio) {
        this.activeAudio = null;
      }
      onAmplitude(0);
    };

    const settle = (errReason?: string) => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      cleanup();
      if (playGen !== this.speechGen) return;
      if (errReason) {
        onError?.(errReason);
      } else {
        onDone();
      }
    };

    audio.onended = () => settle();
    audio.onerror = () => {
      const code = audio.error?.code;
      const reason = audio.error?.message || (code ? `MediaError code ${code}` : 'Audio playback error');
      settle(reason);
    };

    if (playGen !== this.speechGen) {
      settle();
      return;
    }

    try {
      await audio.play();
    } catch (err) {
      settle(err instanceof Error ? err.message : 'Audio playback rejected.');
      return;
    }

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

  async speakWithBrowserFallback(
    params: {
      text: string;
      language: 'ar' | 'en';
      speed: number;
      volume: number;
      pitch?: number;
      voiceId?: string;
      outputDeviceId?: string;
    },
    onAmplitude: (amp: number) => void,
    onDone: () => void,
    onError?: (reason: string) => void,
    onDeviceWarning?: (reason: string) => void
  ): Promise<{ matchedVoiceName?: string; voiceCount: number }> {
    this.stopSpeaking(onAmplitude);
    const currentGen = ++this.speechGen;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onError?.('Web Speech API is unavailable in this environment.');
      onDone();
      return { voiceCount: 0 };
    }

    if (params.outputDeviceId && params.outputDeviceId !== 'default') {
      onDeviceWarning?.(
        'Browser Web Speech API does not support custom speaker selection; playing via OS default output.'
      );
    }

    const voices = await this.waitForBrowserVoices(800);
    if (currentGen !== this.speechGen) {
      return { voiceCount: voices.length };
    }

    const utterance = new SpeechSynthesisUtterance(params.text);
    utterance.lang = params.language === 'ar' ? 'ar-SA' : 'en-US';
    utterance.rate = params.speed;
    utterance.pitch = params.pitch ?? 1.0;
    utterance.volume = params.volume;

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
    } else if (params.language === 'ar') {
      onDeviceWarning?.(
        'No Arabic speech voice is installed in Windows OneCore/Chromium on this machine.'
      );
    }

    let phase = 0;
    let finished = false;
    let started = false;
    let startCheckTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (errReason?: string) => {
      if (finished) return;
      finished = true;
      if (startCheckTimer) {
        clearTimeout(startCheckTimer);
        startCheckTimer = null;
      }
      if (this.speechFallbackTimer) {
        clearInterval(this.speechFallbackTimer);
        this.speechFallbackTimer = null;
      }
      if (this.speechWatchdogTimer) {
        clearTimeout(this.speechWatchdogTimer);
        this.speechWatchdogTimer = null;
      }
      onAmplitude(0);
      if (currentGen !== this.speechGen) return;
      if (errReason) {
        onError?.(errReason);
      } else {
        onDone();
      }
    };

    // Guard against Chromium speechSynthesis dropping onend/onerror events
    const watchdogMs = Math.max(12_000, Math.round(params.text.length * 145 + 4500));
    this.speechWatchdogTimer = setTimeout(() => {
      if (currentGen !== this.speechGen || finished) return;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      if (!started) {
        const reason = 'Browser speech synthesizer timed out before producing audio.';
        onDeviceWarning?.(reason);
        finish(reason);
      } else {
        onDeviceWarning?.('Browser speech watchdog timed out and restored idle state cleanly.');
        finish();
      }
    }, watchdogMs);

    // If Chromium fails to begin speaking (e.g., missing voice language pack), report error loudly
    startCheckTimer = setTimeout(() => {
      if (currentGen !== this.speechGen || finished || started) return;
      if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
        const errReason =
          voices.length === 0 || !match
            ? params.language === 'ar'
              ? 'No Arabic speech voice is available in Windows OneCore/Chromium; speech could not start.'
              : 'System speech did not start because no matching OS speech voice responded.'
            : 'System speech synthesizer stayed idle.';
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
        onDeviceWarning?.(errReason);
        finish(errReason);
      }
    }, 2200);

    utterance.onstart = () => {
      started = true;
      if (startCheckTimer) {
        clearTimeout(startCheckTimer);
        startCheckTimer = null;
      }
      if (this.speechFallbackTimer) clearInterval(this.speechFallbackTimer);
      this.speechFallbackTimer = setInterval(() => {
        phase += 0.55;
        onAmplitude(0.25 + Math.abs(Math.sin(phase)) * 0.65);
      }, 50);
    };

    utterance.onboundary = () => {
      started = true;
      onAmplitude(0.85);
    };

    utterance.onend = () => finish();
    utterance.onerror = (ev) => {
      const code = (ev as SpeechSynthesisErrorEvent | undefined)?.error ?? 'unknown';
      if (code !== 'interrupted' && code !== 'canceled') {
        finish(`Browser speech error: ${code}`);
      } else {
        finish();
      }
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch (speakErr) {
      finish(speakErr instanceof Error ? speakErr.message : 'Browser speech playback failed.');
    }
    return { matchedVoiceName: match?.name, voiceCount: voices.length };
  }

  stopSpeaking(onAmplitude?: (amp: number) => void): void {
    this.speechGen += 1;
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
    if (this.speechWatchdogTimer) {
      clearTimeout(this.speechWatchdogTimer);
      this.speechWatchdogTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    onAmplitude?.(0);
  }
}

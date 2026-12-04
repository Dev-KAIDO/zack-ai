/**
 * Windows SAPI & Browser Speech TTS Providers + WAV Lip-Sync Envelope Extractor.
 *
 * Synthesizes offline speech via Windows `System.Speech.Synthesis` into an
 * in-memory WAV buffer and extracts amplitude frames for lip sync (§11.2-11.3).
 *
 * @module main/voice/tts-windows
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  LipSyncFrame,
  VoiceProfileInfo,
  VoiceSynthesisRequest,
  VoiceSynthesisResult,
} from '../../shared/types';
import type { TTSProvider } from './types';

const execFileAsync = promisify(execFile);

const LIST_VOICES_SCRIPT = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object {
  $v = $_.VoiceInfo
  [PSCustomObject]@{
    id = $v.Name
    name = $v.Name
    locale = $v.Culture.Name
    gender = [string]$v.Gender
  }
}
$synth.Dispose()
$voices | ConvertTo-Json -Compress
`;

const SYNTHESIZE_WAV_SCRIPT = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$text = $env:ZACK_TTS_TEXT
$voiceName = $env:ZACK_TTS_VOICE
$rateVal = 0
[int]::TryParse($env:ZACK_TTS_RATE, [ref]$rateVal) | Out-Null
$rateVal = [Math]::Max(-10, [Math]::Min(10, $rateVal))
$synth.Rate = $rateVal
$pitchNum = 1.0
[double]::TryParse($env:ZACK_TTS_PITCH, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$pitchNum) | Out-Null
$pitchPct = [int][Math]::Round(($pitchNum - 1.0) * 100)
$pitchPct = [Math]::Max(-25, [Math]::Min(25, $pitchPct))
if (-not [string]::IsNullOrWhiteSpace($voiceName)) {
  try { $synth.SelectVoice($voiceName) } catch {}
}
$ms = New-Object System.IO.MemoryStream
$synth.SetOutputToWaveStream($ms)
$escaped = [System.Security.SecurityElement]::Escape($text)
if ($pitchPct -ne 0) {
  $pitchAttr = if ($pitchPct -gt 0) { "+$pitchPct%" } else { "$pitchPct%" }
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><prosody pitch='$pitchAttr'>$escaped</prosody></speak>"
  try { $synth.SpeakSsml($ssml) } catch { $synth.Speak($text) }
} else {
  $synth.Speak($text)
}
$synth.SetOutputToNull()
$synth.Dispose()
[Convert]::ToBase64String($ms.ToArray())
$ms.Dispose()
`;

/**
 * Parse a 16-bit PCM WAV buffer and compute normalized RMS amplitude frames (`0..1`)
 * at fixed intervals (`stepMs`) for accurate amplitude-driven lip sync.
 */
export function computeWavLipSyncFrames(wavBuffer: Buffer, stepMs = 40): LipSyncFrame[] {
  if (wavBuffer.length < 44) return [];
  if (wavBuffer.toString('ascii', 0, 4) !== 'RIFF' || wavBuffer.toString('ascii', 8, 12) !== 'WAVE') {
    return [];
  }

  let sampleRate = 22050;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= wavBuffer.length) {
      channels = wavBuffer.readUInt16LE(bodyStart + 2);
      sampleRate = wavBuffer.readUInt32LE(bodyStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, wavBuffer.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset === -1 || dataSize <= 0 || bitsPerSample !== 16 || sampleRate <= 0 || channels <= 0) {
    return [];
  }

  const bytesPerFrame = channels * 2;
  const samplesPerWindow = Math.max(1, Math.floor((sampleRate * stepMs) / 1000));
  const bytesPerWindow = samplesPerWindow * bytesPerFrame;
  const frames: LipSyncFrame[] = [];

  for (let pos = 0; pos < dataSize; pos += bytesPerWindow) {
    const end = Math.min(dataSize, pos + bytesPerWindow);
    let sumSq = 0;
    let count = 0;

    for (let i = dataOffset + pos; i + 1 < dataOffset + end; i += bytesPerFrame) {
      const sample = wavBuffer.readInt16LE(i) / 32768;
      sumSq += sample * sample;
      count++;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const normalized = Math.min(1, Number((rms * 3.2).toFixed(3)));
    const timeMs = Math.round((pos / bytesPerFrame / sampleRate) * 1000);
    frames.push({ timeMs, amplitude: normalized });
  }

  return frames;
}

/**
 * Offline Windows SAPI TTS provider.
 */
export class WindowsSapiTTSProvider implements TTSProvider {
  readonly id = 'windows-sapi';
  readonly name = 'Windows System Speech (Offline)';
  readonly isCloud = false;
  readonly description = 'تركيب صوتي محلي بدون إنترنت عبر أصوات Windows المثبتة';

  async isAvailable(): Promise<boolean> {
    return process.platform === 'win32';
  }

  async listVoices(): Promise<VoiceProfileInfo[]> {
    if (process.platform !== 'win32') return [];
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', LIST_VOICES_SCRIPT],
        { timeout: 4500, windowsHide: true }
      );
      const trimmed = stdout.trim();
      if (!trimmed) return [];
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr
        .filter((v) => v && typeof v.name === 'string')
        .map((v) => ({
          id: v.id,
          name: v.name,
          locale: v.locale || 'en-US',
          gender: v.gender,
          providerId: this.id,
        }));
    } catch {
      return [];
    }
  }

  async synthesize(req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult> {
    if (process.platform !== 'win32') {
      return {
        providerId: this.id,
        mimeType: 'audio/wav',
        useBrowserSpeechFallback: true,
        frames: [],
      };
    }

    const cleanText = req.text.trim().slice(0, 1500);
    if (!cleanText) {
      return { providerId: this.id, mimeType: 'audio/wav', frames: [] };
    }

    const speed = typeof req.speed === 'number' ? req.speed : 1.0;
    const sapiRate = Math.round((speed - 1.0) * 10);

    // Check if an installed SAPI voice fits requested language; if not, signal browser SpeechSynthesis fallback
    const installed = await this.listVoices();
    let chosenVoice = req.voiceId;

    if (!chosenVoice && req.language) {
      const langPrefix = req.language.toLowerCase();
      const matched = installed.find((v) => v.locale.toLowerCase().startsWith(langPrefix));
      if (matched) {
        chosenVoice = matched.id;
      } else if (langPrefix === 'ar') {
        // Many clean Windows setups don't install Arabic SAPI4/5 voices (OneCore voices live in Web Speech API)
        return {
          providerId: 'browser-speech',
          mimeType: 'audio/speech-synthesis',
          useBrowserSpeechFallback: true,
          frames: [],
          syncStrategy: 'speech-boundary-approx',
          effectiveSpeed: speed,
          effectivePitch: req.pitch,
          voiceLocaleMissing: 'ar',
          diagnosticReason: 'sapi-missing-ar-fallback',
        };
      }
    }

    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', SYNTHESIZE_WAV_SCRIPT],
      {
        timeout: 12_000,
        maxBuffer: 25 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          ZACK_TTS_TEXT: cleanText,
          ZACK_TTS_VOICE: chosenVoice ?? '',
          ZACK_TTS_RATE: String(sapiRate),
          ZACK_TTS_PITCH: String(req.pitch ?? 1.0),
        },
      }
    );

    const audioBase64 = stdout.trim();
    if (!audioBase64) {
      return {
        providerId: 'browser-speech',
        mimeType: 'audio/speech-synthesis',
        useBrowserSpeechFallback: true,
        frames: [],
        syncStrategy: 'speech-boundary-approx',
        effectiveSpeed: speed,
        effectivePitch: req.pitch,
        diagnosticReason: 'sapi-empty-wav-fallback',
      };
    }

    const wavBuffer = Buffer.from(audioBase64, 'base64');
    const frames = computeWavLipSyncFrames(wavBuffer, 40);

    return {
      providerId: this.id,
      mimeType: 'audio/wav',
      audioBase64,
      frames,
      syncStrategy: frames.some((f) => Boolean(f.viseme)) ? 'viseme' : 'rms-envelope-approx',
      resolvedVoiceId: chosenVoice,
      effectiveSpeed: speed,
      effectivePitch: req.pitch,
    };
  }
}

/**
 * Browser Web Speech API fallback provider (delegates synthesis to Chromium speechSynthesis).
 */
export class BrowserSpeechTTSProvider implements TTSProvider {
  readonly id = 'browser-speech';
  readonly name = 'System Web Speech (Offline / OneCore)';
  readonly isCloud = false;
  readonly description = 'محرك النطق المدمج في المتصفح مع دعم أصوات Windows OneCore العربية';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async listVoices(): Promise<VoiceProfileInfo[]> {
    return [];
  }

  async synthesize(_req: VoiceSynthesisRequest): Promise<VoiceSynthesisResult> {
    return {
      providerId: this.id,
      mimeType: 'audio/speech-synthesis',
      useBrowserSpeechFallback: true,
      frames: [],
    };
  }
}

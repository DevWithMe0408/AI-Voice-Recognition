import {
  AudioQuality,
  IOSOutputFormat,
  setAudioModeAsync,
  type RecordingOptions,
} from "expo-audio";

/**
 * Audio capture defaults matching FR-AUDIO-01 & FR-AUDIO-03.
 * Uses AAC (.m4a), 16kHz mono, 48kbps (~21MB/hour) persisted in durable `document` storage.
 */
export const AUDIO_RECORDING_PROFILE = {
  extension: ".m4a",
  mimeType: "audio/mp4",
  sampleRateHz: 16000,
  channels: 1,
  bitRateBps: 48000,
  flushIntervalMs: 15000,
} as const;

export function buildLectureRecordingOptions(sessionId: string): RecordingOptions {
  const safeBaseName = `lecture_${sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32)}`;
  return {
    directory: "document",
    fileName: safeBaseName,
    isMeteringEnabled: true,
    extension: AUDIO_RECORDING_PROFILE.extension,
    sampleRate: AUDIO_RECORDING_PROFILE.sampleRateHz,
    numberOfChannels: AUDIO_RECORDING_PROFILE.channels,
    bitRate: AUDIO_RECORDING_PROFILE.bitRateBps,
    ios: {
      extension: AUDIO_RECORDING_PROFILE.extension,
      outputFormat: IOSOutputFormat.MPEG4AAC,
      audioQuality: AudioQuality.MEDIUM,
      sampleRate: AUDIO_RECORDING_PROFILE.sampleRateHz,
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    android: {
      extension: AUDIO_RECORDING_PROFILE.extension,
      outputFormat: "mpeg4",
      audioEncoder: "aac",
      sampleRate: AUDIO_RECORDING_PROFILE.sampleRateHz,
    },
    web: {
      mimeType: "audio/webm",
      bitsPerSecond: AUDIO_RECORDING_PROFILE.bitRateBps,
    },
  };
}

export async function configureBackgroundRecordingMode(): Promise<void> {
  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    allowsBackgroundRecording: true,
    interruptionMode: "doNotMix",
    shouldRouteThroughEarpiece: false,
  });
}

export async function configurePlaybackAudioMode(): Promise<void> {
  await setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    allowsBackgroundRecording: false,
    interruptionMode: "doNotMix",
    shouldRouteThroughEarpiece: false,
  });
}

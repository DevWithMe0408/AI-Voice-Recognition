/**
 * Audio capture defaults matching FR-AUDIO-01 & FR-AUDIO-03.
 * Implementation of background Audio Tee & crash-safe segment flush happens in Phase 1.
 */
export const AUDIO_RECORDING_PROFILE = {
  extension: ".m4a",
  mimeType: "audio/mp4",
  sampleRateHz: 16000,
  channels: 1,
  bitRateBps: 48000,
  flushIntervalMs: 15000,
} as const;

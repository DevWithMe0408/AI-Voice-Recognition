/**
 * On-device Pass 1 Whisper + CoreML model catalog (ADR-02).
 * Models are downloaded on demand to device storage on first launch (never bundled in .ipa).
 */
export interface LocalWhisperModelSpec {
  id: "small-q5_1" | "large-v3-turbo-q5_0";
  label: string;
  ggmlFilename: string;
  coreMlEncoderZip: string;
  approxSizeMb: number;
  recommendedFor: string;
}

export const LOCAL_WHISPER_MODELS: readonly LocalWhisperModelSpec[] = [
  {
    id: "small-q5_1",
    label: "Whisper Small (Quantized + CoreML ANE)",
    ggmlFilename: "ggml-small-q5_1.bin",
    coreMlEncoderZip: "ggml-small-encoder.mlmodelc.zip",
    approxSizeMb: 230,
    recommendedFor: "Fastest battery-friendly Pass 1 live transcription (< 1.2s latency)",
  },
  {
    id: "large-v3-turbo-q5_0",
    label: "Whisper Large v3 Turbo (Quantized + CoreML ANE)",
    ggmlFilename: "ggml-large-v3-turbo-q5_0.bin",
    coreMlEncoderZip: "ggml-large-v3-turbo-encoder.mlmodelc.zip",
    approxSizeMb: 590,
    recommendedFor: "Highest offline accuracy on iPad M-series (8GB+ RAM)",
  },
] as const;

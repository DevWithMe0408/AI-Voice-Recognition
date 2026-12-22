/**
 * On-device Pass 1 Whisper + CoreML & Silero VAD model catalog (ADR-02).
 * Models are downloaded on demand to device storage on first launch (never bundled in .ipa).
 */
export type LocalModelId = "small-q5_1" | "large-v3-turbo-q5_0" | "silero-vad-v5";

export interface LocalModelSpec {
  id: LocalModelId;
  kind: "whisper" | "vad";
  label: string;
  filename: string;
  downloadUrl: string;
  approxSizeMb: number;
  recommendedFor: string;
}

export const LOCAL_WHISPER_MODELS: readonly LocalModelSpec[] = [
  {
    id: "small-q5_1",
    kind: "whisper",
    label: "Whisper Small (Q5_1 + CoreML ANE)",
    filename: "ggml-small-q5_1.bin",
    downloadUrl:
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
    approxSizeMb: 190,
    recommendedFor: "Mặc định: tiết kiệm pin nhất, độ trễ live thấp (< 1.5s) trên iPad M-series",
  },
  {
    id: "large-v3-turbo-q5_0",
    kind: "whisper",
    label: "Whisper Large v3 Turbo (Q5_0 + CoreML ANE)",
    filename: "ggml-large-v3-turbo-q5_0.bin",
    downloadUrl:
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
    approxSizeMb: 574,
    recommendedFor: "Độ chính xác cao nhất offline trên iPad M1/M2/M3/M4 (RAM 8GB+)",
  },
  {
    id: "silero-vad-v5",
    kind: "vad",
    label: "Silero VAD v5.1.2 (Chặn khoảng lặng)",
    filename: "ggml-silero-v5.1.2.bin",
    downloadUrl:
      "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin",
    approxSizeMb: 1,
    recommendedFor: "Bắt buộc: lọc khoảng lặng khi giảng viên viết bảng, triệt tiêu lỗi lặp chữ Whisper",
  },
] as const;

export function getModelSpec(id: LocalModelId): LocalModelSpec {
  return LOCAL_WHISPER_MODELS.find((m) => m.id === id) ?? LOCAL_WHISPER_MODELS[0];
}

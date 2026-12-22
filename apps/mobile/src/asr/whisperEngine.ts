import { Platform } from "react-native";

import {
  normalizeNfc,
  type LanguageMode,
  type TimedToken,
  type TranscriptSegment,
} from "../../../../packages/shared-schemas/src";
import { generateId, getLanguageOption } from "../utils/format";
import { type LocalModelId } from "./config";
import { getLocalModelFile } from "./modelManager";

/**
 * Common Whisper hallucinations emitted when feeding silence / HVAC fan noise.
 * Combined with Silero VAD to satisfy ADR-02 & Risk #3.
 */
const SILENCE_HALLUCINATION_PATTERNS: readonly RegExp[] = [
  /^\[blank_audio\]$/i,
  /^\(music\)$/i,
  /^thank you for watching\.?$/i,
  /^thanks for watching\.?$/i,
  /^hãy đăng ký kênh.*$/i,
  /^subscribe.*$/i,
  /^\.+$/,
];

export function isLikelyWhisperHallucination(text: string): boolean {
  const cleaned = normalizeNfc(text).trim();
  if (!cleaned) return true;
  return SILENCE_HALLUCINATION_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/**
 * Language-agnostic tokenization anchored to [startMs, endMs] (ADR-03 & NFR-I18N).
 * Uses `Intl.Segmenter` so Chinese/Japanese (no spaces) and Vietnamese/English/French
 * all split cleanly into atomic TimedTokens without ever calling `.split(" ")`.
 */
export function buildTimedTokensForSpan(
  rawText: string,
  startMs: number,
  endMs: number,
  languageMode: LanguageMode
): TimedToken[] {
  const text = normalizeNfc(rawText).trim();
  if (!text) return [];

  const locale = getLanguageOption(languageMode).whisperLang === "auto"
    ? "vi"
    : getLanguageOption(languageMode).whisperLang;

  const pieces: string[] = [];
  const IntlAny = Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: "word" | "grapheme" }
    ) => { segment(input: string): Iterable<{ segment: string }> };
  };

  if (typeof IntlAny.Segmenter === "function") {
    const segmenter = new IntlAny.Segmenter(locale, { granularity: "word" });
    let pending = "";
    for (const part of segmenter.segment(text)) {
      const seg = part.segment;
      if (/^\s+$/.test(seg)) {
        if (pending) {
          pieces.push(pending + seg);
          pending = "";
        }
      } else {
        if (pending) {
          pieces.push(pending);
        }
        pending = seg;
      }
    }
    if (pending) pieces.push(pending);
  } else {
    // Fallback preserving punctuation and CJK characters without `.split(" ")`
    const matches = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|\S+\s*/gu);
    if (matches) {
      pieces.push(...matches);
    } else {
      pieces.push(text);
    }
  }

  const totalChars = Math.max(1, pieces.reduce((acc, p) => acc + p.length, 0));
  const safeEnd = Math.max(startMs, endMs);
  const spanMs = safeEnd - startMs;

  let cursorMs = startMs;
  return pieces.map((piece, idx) => {
    const portion = piece.length / totalChars;
    const tokStart = Math.round(cursorMs);
    const tokEnd =
      idx === pieces.length - 1 ? safeEnd : Math.max(tokStart, Math.round(cursorMs + spanMs * portion));
    cursorMs = tokEnd;

    return {
      id: generateId(),
      text: normalizeNfc(piece),
      startMs: tokStart,
      endMs: tokEnd,
      lockState: "AUTO",
    };
  });
}

export interface LocalTranscribeCallbacks {
  onVolatileSegment?: (segment: TranscriptSegment) => void;
  onCommittedSegment?: (segment: TranscriptSegment) => void;
}

/**
 * Transcribes a recorded local audio file using `whisper.rn` (CoreML ANE on iPadOS)
 * with optional Silero VAD speech gating.
 */
export async function transcribeAudioFileLocally(params: {
  audioUri: string;
  sessionId: string;
  languageMode: LanguageMode;
  modelId?: Exclude<LocalModelId, "silero-vad-v5">;
  customGlossary?: string[];
  startingSeqIndex?: number;
  timeOffsetMs?: number;
  callbacks?: LocalTranscribeCallbacks;
}): Promise<TranscriptSegment[]> {
  if (Platform.OS === "web") {
    throw new Error("Nhận diện local whisper.rn chỉ chạy trên iPadOS/iOS thật.");
  }

  const modelId = params.modelId ?? "small-q5_1";
  const modelFile = getLocalModelFile(modelId);
  if (!modelFile?.exists) {
    throw new Error(
      `Chưa tải mô hình ${modelId}. Vào mục "Mô hình Local" để tải về iPad trước khi chạy Pass 1 offline.`
    );
  }

  // Dynamic import keeps Web companion bundle completely safe from native JSI bindings
  const whisper = await import("whisper.rn");

  // Optional Silero VAD speech gate (ADR-02)
  const vadFile = getLocalModelFile("silero-vad-v5");
  if (vadFile?.exists) {
    const vadCtx = await whisper.initWhisperVad({
      filePath: vadFile.uri,
      isBundleAsset: false,
      useGpu: false,
      nThreads: 4,
    });
    try {
      const speechRegions = await vadCtx.detectSpeech(params.audioUri, {
        threshold: 0.45,
        minSpeechDurationMs: 250,
        minSilenceDurationMs: 300,
      });
      if (speechRegions.length === 0) {
        return [];
      }
    } finally {
      await vadCtx.release();
    }
  }

  const context = await whisper.initWhisper({
    filePath: modelFile.uri,
    isBundleAsset: false,
    useCoreMLIos: true,
    useGpu: false,
  });

  const baseSeq = params.startingSeqIndex ?? 0;
  const offsetMs = params.timeOffsetMs ?? 0;
  const whisperLang = getLanguageOption(params.languageMode).whisperLang;
  const prompt =
    params.customGlossary && params.customGlossary.length > 0
      ? `Academic lecture terms: ${params.customGlossary.join(", ")}.`
      : undefined;

  const emitted: TranscriptSegment[] = [];

  try {
    const { promise } = context.transcribe(params.audioUri, {
      language: whisperLang === "auto" ? "auto" : whisperLang,
      translate: false,
      tokenTimestamps: true,
      temperature: 0.0,
      prompt,
      onNewSegments: (update) => {
        const latest = update.segments[update.segments.length - 1];
        if (!latest || isLikelyWhisperHallucination(latest.text)) return;
        const segStart = offsetMs + Math.round(latest.t0 * 10);
        const segEnd = offsetMs + Math.round(latest.t1 * 10);
        params.callbacks?.onVolatileSegment?.({
          id: `volatile-${params.sessionId}`,
          sessionId: params.sessionId,
          seqIndex: baseSeq + update.totalNNew,
          startMs: segStart,
          endMs: Math.max(segStart, segEnd),
          source: "pass1",
          isVolatile: true,
          tokens: buildTimedTokensForSpan(latest.text, segStart, segEnd, params.languageMode),
        });
      },
    });

    const result = await promise;
    let seq = baseSeq;
    for (const seg of result.segments) {
      if (isLikelyWhisperHallucination(seg.text)) continue;
      const startMs = offsetMs + Math.round(seg.t0 * 10);
      const endMs = Math.max(startMs, offsetMs + Math.round(seg.t1 * 10));
      const committed: TranscriptSegment = {
        id: generateId(),
        sessionId: params.sessionId,
        seqIndex: seq++,
        startMs,
        endMs,
        source: "pass1",
        isVolatile: false,
        tokens: buildTimedTokensForSpan(seg.text, startMs, endMs, params.languageMode),
      };
      emitted.push(committed);
      params.callbacks?.onCommittedSegment?.(committed);
    }

    return emitted;
  } finally {
    await context.release();
  }
}

/**
 * Deterministic lecture samples for testing Live Spotify Lyrics UX, Smart Auto-Scroll Lock,
 * and Unicode NFC / CJK rendering directly on Windows Web or before downloading Whisper models.
 */
export const SIMULATED_LECTURE_LINES: readonly string[] = [
  "Hôm nay ta tiếp tục phân tích thuật toán Dijkstra trên đồ thị có trọng số không âm.",
  "Lưu ý điều kiện tiên quyết là mọi cạnh phải thỏa mãn weight >= 0 để priority queue luôn chọn đúng đỉnh tối ưu.",
  "Khi cài đặt bằng Binary Heap, độ phức tạp thời gian đạt O((V + E) log V).",
  "Nếu đồ thị có chu trình âm, ta phải chuyển sang Bellman-Ford thay vì Dijkstra.",
  "Phần này rất hay ra trong đề thi cuối kỳ, các bạn nhớ đánh dấu lại ví dụ ở Slide trang 12.",
  "Sang chương tiếp theo, ta xét Principal Component Analysis và cách tính eigenvalue của ma trận hiệp phương sai.",
];

import type { LanguageMode, SessionStatus } from "../../../../packages/shared-schemas/src";
import type { PillTone } from "../components/StatusPill";

export const LOCAL_OFFLINE_USER_ID = "00000000-0000-0000-0000-000000000001";

export function generateId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function formatDurationMs(ms: number): string {
  const safeSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export interface LanguageModeOption {
  value: LanguageMode;
  shortLabel: string;
  label: string;
  whisperLang: string;
}

export const LANGUAGE_MODE_OPTIONS: readonly LanguageModeOption[] = [
  { value: "vi_en", shortLabel: "VI + EN", label: "Tiếng Việt + Thuật ngữ Anh", whisperLang: "vi" },
  { value: "vi_fr", shortLabel: "VI + FR", label: "Tiếng Việt + Thuật ngữ Pháp", whisperLang: "vi" },
  { value: "en", shortLabel: "EN", label: "Tiếng Anh (Đơn ngữ)", whisperLang: "en" },
  { value: "fr", shortLabel: "FR", label: "Tiếng Pháp (Đơn ngữ)", whisperLang: "fr" },
  { value: "vi", shortLabel: "VI", label: "Tiếng Việt (Đơn ngữ)", whisperLang: "vi" },
  { value: "zh", shortLabel: "ZH", label: "Tiếng Trung (中文)", whisperLang: "zh" },
  { value: "ja", shortLabel: "JA", label: "Tiếng Nhật (日本語)", whisperLang: "ja" },
  { value: "ko", shortLabel: "KO", label: "Tiếng Hàn (한국어)", whisperLang: "ko" },
  { value: "auto", shortLabel: "AUTO", label: "Tự nhận diện đa ngữ", whisperLang: "auto" },
] as const;

export function getLanguageOption(mode: LanguageMode): LanguageModeOption {
  return LANGUAGE_MODE_OPTIONS.find((opt) => opt.value === mode) ?? LANGUAGE_MODE_OPTIONS[0];
}

export const SESSION_STATUS_META: Record<SessionStatus, { label: string; tone: PillTone }> = {
  recording: { label: "Đang ghi âm", tone: "error" },
  pass1_done: { label: "Đã chốt Pass 1 (Offline)", tone: "warning" },
  uploading: { label: "Đang đồng bộ", tone: "neutral" },
  pass2_processing: { label: "Đang xử lý Pass 2", tone: "neutral" },
  ready: { label: "Hoàn tất", tone: "success" },
  failed: { label: "Cần thử lại", tone: "error" },
};

/**
 * Canonical shared domain types and API contracts for LectureSync AI.
 *
 * Architectural notes (ADR-03 & NFR-I18N):
 * - All text MUST be stored in Unicode NFC normalized form.
 * - TimedToken represents an atomic language-agnostic token (word or CJK morpheme)
 *   anchored to audio timestamps [startMs, endMs], never relying on `.split(" ")`.
 */

export type LanguageMode =
  | "vi"
  | "en"
  | "fr"
  | "zh"
  | "ja"
  | "ko"
  | "vi_en"
  | "vi_fr"
  | "auto";

export type TokenLockState = "AUTO" | "USER_LOCKED";

export interface TimedToken {
  id: string;
  /** NFC-normalized display text (may include trailing space for space-delimited scripts). */
  text: string;
  startMs: number;
  endMs: number;
  lockState: TokenLockState;
  /** Preserved Pass 2 alternative when lockState === "USER_LOCKED". */
  pass2Alternative?: string | null;
  confidence?: number | null;
}

export type SegmentSource = "pass1" | "pass2" | "merged";

export interface TranscriptSegment {
  id: string;
  sessionId: string;
  seqIndex: number;
  startMs: number;
  endMs: number;
  source: SegmentSource;
  /** True only while Pass 1 live ASR has not finalized the segment yet. */
  isVolatile?: boolean;
  tokens: TimedToken[];
}

export type SessionStatus =
  | "recording"
  | "pass1_done"
  | "uploading"
  | "pass2_processing"
  | "ready"
  | "failed";

export type BookmarkTag = "unclear" | "important" | "exam";

export interface Course {
  id: string;
  userId: string;
  termName: string;
  name: string;
  defaultLanguageMode: LanguageMode;
  customGlossary: string[];
  createdAt: string;
}

export interface LectureSession {
  id: string;
  courseId: string;
  userId: string;
  title: string;
  languageMode: LanguageMode;
  status: SessionStatus;
  audioR2Key?: string | null;
  durationMs: number;
  localAudioPath?: string | null;
  recordedAt: string;
}

export interface SessionBookmark {
  id: string;
  sessionId: string;
  userId: string;
  timestampMs: number;
  tag: BookmarkTag;
  note?: string | null;
}

export type DocumentType = "slide" | "textbook" | "note";

export type IndexedStatus = "pending" | "processing" | "indexed" | "failed";

export interface CourseDocument {
  id: string;
  courseId: string;
  sessionId?: string | null;
  userId: string;
  docType: DocumentType;
  filename: string;
  r2Key: string;
  pageCount?: number | null;
  extractedTerms: string[];
  indexedStatus: IndexedStatus;
}

export type SynthesisMode = "default" | "deep_study";

export interface StudyGuideCitation {
  id: string;
  kind: "audio" | "slide" | "textbook";
  label: string;
  timestampMs?: number | null;
  documentId?: string | null;
  pageNumber?: number | null;
}

export interface GlossaryItem {
  term: string;
  sourceLanguage?: string | null;
  definition: string;
  bilingualExplanation?: string | null;
}

export interface StudyGuide {
  id: string;
  sessionId: string;
  userId: string;
  modelUsed: string;
  mode: SynthesisMode;
  contentMarkdown: string;
  citations: StudyGuideCitation[];
  glossary: GlossaryItem[];
  createdAt: string;
}

// --- API Contracts (Section 3) ---

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
}

export interface AuthMeResponse {
  userId: string;
  email?: string | null;
  role?: string | null;
}

export interface PresignUploadRequest {
  sessionId?: string | null;
  courseId: string;
  fileType: "audio" | "slide" | "textbook";
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export interface PresignUploadResponse {
  presignedPutUrl: string;
  r2Key: string;
  expiresInSeconds: number;
}

export type JobState =
  | "queued"
  | "transcribing"
  | "merging"
  | "synthesizing"
  | "completed"
  | "failed";

export interface JobStatusResponse {
  jobId: string;
  status: JobState;
  progress?: number | null;
  error?: string | null;
  result?: Record<string, unknown> | null;
}

export function normalizeNfc(value: string): string {
  return value.normalize("NFC");
}

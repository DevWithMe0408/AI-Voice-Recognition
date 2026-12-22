import { asc, desc, eq } from "drizzle-orm";

import {
  normalizeNfc,
  type BookmarkTag,
  type Course,
  type CourseDocument,
  type DocumentType,
  type IndexedStatus,
  type LanguageMode,
  type LectureSession,
  type SegmentSource,
  type SessionBookmark,
  type SessionStatus,
  type TimedToken,
  type TranscriptSegment,
} from "../../../../packages/shared-schemas/src";
import { LOCAL_OFFLINE_USER_ID, generateId } from "../utils/format";
import { db, initializeLocalDatabase, sqliteDb } from "./client";
import {
  courseDocuments,
  courses,
  lectureSessions,
  sessionBookmarks,
  syncQueue,
  transcriptSegments,
} from "./schema";

export type SyncEntityType =
  | "course"
  | "lecture_session"
  | "session_bookmark"
  | "transcript_segment"
  | "document_upload"
  | "audio_upload";

export type SyncOperation = "upsert" | "delete" | "upload";
export type SyncItemStatus = "pending" | "in_flight" | "synced" | "retry_wait" | "dead_letter";

export interface SyncQueueItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payloadJson: string;
  attempts: number;
  lastError: string | null;
  status: SyncItemStatus;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCourseDocument extends CourseDocument {
  localUri: string | null;
}

interface WebStoreState {
  courses: Course[];
  sessions: LectureSession[];
  segments: TranscriptSegment[];
  bookmarks: SessionBookmark[];
  documents: LocalCourseDocument[];
  syncQueue: SyncQueueItem[];
}

const WEB_STORAGE_KEY = "lecturesync_offline_store_v1";

function readWebStore(): WebStoreState {
  try {
    const raw =
      typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage.getItem(WEB_STORAGE_KEY)
        : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WebStoreState>;
      return {
        courses: parsed.courses ?? [],
        sessions: parsed.sessions ?? [],
        segments: parsed.segments ?? [],
        bookmarks: parsed.bookmarks ?? [],
        documents: parsed.documents ?? [],
        syncQueue: parsed.syncQueue ?? [],
      };
    }
  } catch {
    // Ignore storage read errors in restricted web contexts
  }
  return {
    courses: [],
    sessions: [],
    segments: [],
    bookmarks: [],
    documents: [],
    syncQueue: [],
  };
}

function writeWebStore(state: WebStoreState): void {
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      globalThis.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors on web companion
  }
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeTokens(tokens: TimedToken[]): TimedToken[] {
  return tokens.map((token) => ({
    ...token,
    text: normalizeNfc(token.text),
    pass2Alternative: token.pass2Alternative ? normalizeNfc(token.pass2Alternative) : null,
  }));
}

function mapCourseRow(row: typeof courses.$inferSelect): Course {
  return {
    id: row.id,
    userId: row.userId,
    termName: normalizeNfc(row.termName),
    name: normalizeNfc(row.name),
    defaultLanguageMode: row.defaultLanguageMode as LanguageMode,
    customGlossary: safeParseJson<string[]>(row.customGlossaryJson, []),
    createdAt: row.createdAt,
  };
}

function mapSessionRow(row: typeof lectureSessions.$inferSelect): LectureSession {
  return {
    id: row.id,
    courseId: row.courseId,
    userId: row.userId,
    title: normalizeNfc(row.title),
    languageMode: row.languageMode as LanguageMode,
    status: row.status as SessionStatus,
    audioR2Key: row.audioR2Key,
    durationMs: row.durationMs,
    localAudioPath: row.localAudioPath,
    recordedAt: row.recordedAt,
  };
}

function mapSegmentRow(row: typeof transcriptSegments.$inferSelect): TranscriptSegment {
  return {
    id: row.id,
    sessionId: row.sessionId,
    seqIndex: row.seqIndex,
    startMs: row.startMs,
    endMs: row.endMs,
    source: row.source as SegmentSource,
    isVolatile: false,
    tokens: normalizeTokens(safeParseJson<TimedToken[]>(row.tokensJson, [])),
  };
}

function mapBookmarkRow(row: typeof sessionBookmarks.$inferSelect): SessionBookmark {
  return {
    id: row.id,
    sessionId: row.sessionId,
    userId: row.userId,
    timestampMs: row.timestampMs,
    tag: row.tag as BookmarkTag,
    note: row.note ? normalizeNfc(row.note) : null,
  };
}

function mapDocumentRow(row: typeof courseDocuments.$inferSelect): LocalCourseDocument {
  return {
    id: row.id,
    courseId: row.courseId,
    sessionId: row.sessionId,
    userId: row.userId,
    docType: row.docType as DocumentType,
    filename: normalizeNfc(row.filename),
    r2Key: row.r2Key ?? "",
    localUri: row.localUri,
    pageCount: row.pageCount,
    extractedTerms: safeParseJson<string[]>(row.extractedTermsJson, []),
    indexedStatus: row.indexedStatus as IndexedStatus,
  };
}

function mapSyncRow(row: typeof syncQueue.$inferSelect): SyncQueueItem {
  return {
    id: row.id,
    entityType: row.entityType as SyncEntityType,
    entityId: row.entityId,
    operation: row.operation as SyncOperation,
    payloadJson: row.payloadJson,
    attempts: row.attempts,
    lastError: row.lastError,
    status: row.status as SyncItemStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ============================================================================
// Sync Queue (Offline-First FR-PLAT-02)
// ============================================================================

export function enqueueSyncItem(input: {
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
}): SyncQueueItem {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const payloadJson = JSON.stringify(input.payload);

  if (!db) {
    const state = readWebStore();
    const existingIdx = state.syncQueue.findIndex(
      (item) =>
        item.entityType === input.entityType &&
        item.entityId === input.entityId &&
        item.operation === input.operation &&
        (item.status === "pending" || item.status === "retry_wait")
    );
    if (existingIdx >= 0) {
      state.syncQueue[existingIdx] = {
        ...state.syncQueue[existingIdx],
        payloadJson,
        status: "pending",
        updatedAt: now,
      };
      writeWebStore(state);
      return state.syncQueue[existingIdx];
    }
    const created: SyncQueueItem = {
      id: generateId(),
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      payloadJson,
      attempts: 0,
      lastError: null,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    state.syncQueue.push(created);
    writeWebStore(state);
    return created;
  }

  const existingRows = db
    .select()
    .from(syncQueue)
    .where(eq(syncQueue.entityId, input.entityId))
    .all();

  const existing = existingRows.find(
    (r) =>
      r.entityType === input.entityType &&
      r.operation === input.operation &&
      (r.status === "pending" || r.status === "retry_wait")
  );

  if (existing) {
    db.update(syncQueue)
      .set({ payloadJson, status: "pending", updatedAt: now })
      .where(eq(syncQueue.id, existing.id))
      .run();
    return {
      ...mapSyncRow(existing),
      payloadJson,
      status: "pending",
      updatedAt: now,
    };
  }

  const id = generateId();
  db.insert(syncQueue)
    .values({
      id,
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      payloadJson,
      attempts: 0,
      lastError: null,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    id,
    entityType: input.entityType,
    entityId: input.entityId,
    operation: input.operation,
    payloadJson,
    attempts: 0,
    lastError: null,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
}

export function listSyncQueue(): SyncQueueItem[] {
  initializeLocalDatabase();
  if (!db) {
    return [...readWebStore().syncQueue].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  const rows = db.select().from(syncQueue).orderBy(asc(syncQueue.createdAt)).all();
  return rows.map(mapSyncRow);
}

export function countPendingSyncItems(): number {
  return listSyncQueue().filter(
    (item) =>
      item.status === "pending" ||
      item.status === "retry_wait" ||
      item.status === "in_flight" ||
      item.status === "dead_letter"
  ).length;
}

export function updateSyncItem(
  itemId: string,
  patch: Partial<Pick<SyncQueueItem, "status" | "attempts" | "lastError">>
): void {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  if (!db) {
    const state = readWebStore();
    const idx = state.syncQueue.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    state.syncQueue[idx] = { ...state.syncQueue[idx], ...patch, updatedAt: now };
    writeWebStore(state);
    return;
  }

  const updateValues: Partial<typeof syncQueue.$inferInsert> = { updatedAt: now };
  if (patch.status !== undefined) updateValues.status = patch.status;
  if (patch.attempts !== undefined) updateValues.attempts = patch.attempts;
  if (patch.lastError !== undefined) updateValues.lastError = patch.lastError;
  db.update(syncQueue).set(updateValues).where(eq(syncQueue.id, itemId)).run();
}

export function retryFailedSyncItems(): number {
  const failed = listSyncQueue().filter(
    (i) => i.status === "dead_letter" || i.status === "retry_wait"
  );
  for (const item of failed) {
    updateSyncItem(item.id, { status: "pending", attempts: 0, lastError: null });
  }
  return failed.length;
}

// ============================================================================
// Courses & Auto-Learning Glossary (FR-COURSE-01, 02 & FR-EDIT-04)
// ============================================================================

export function listCourses(): Course[] {
  initializeLocalDatabase();
  if (!db) {
    return [...readWebStore().courses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const rows = db.select().from(courses).orderBy(desc(courses.createdAt)).all();
  return rows.map(mapCourseRow);
}

export function getCourseById(courseId: string): Course | null {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore().courses.find((c) => c.id === courseId) ?? null;
  }
  const row = db.select().from(courses).where(eq(courses.id, courseId)).get();
  return row ? mapCourseRow(row) : null;
}

export function createCourse(input: {
  termName: string;
  name: string;
  defaultLanguageMode: LanguageMode;
  userId?: string;
}): Course {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const course: Course = {
    id: generateId(),
    userId: input.userId ?? LOCAL_OFFLINE_USER_ID,
    termName: normalizeNfc(input.termName.trim()),
    name: normalizeNfc(input.name.trim()),
    defaultLanguageMode: input.defaultLanguageMode,
    customGlossary: [],
    createdAt: now,
  };

  if (!db) {
    const state = readWebStore();
    state.courses.unshift(course);
    writeWebStore(state);
  } else {
    db.insert(courses)
      .values({
        id: course.id,
        userId: course.userId,
        termName: course.termName,
        name: course.name,
        defaultLanguageMode: course.defaultLanguageMode,
        customGlossaryJson: "[]",
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  enqueueSyncItem({
    entityType: "course",
    entityId: course.id,
    operation: "upsert",
    payload: { courseId: course.id },
  });

  return course;
}

export function addCourseGlossaryTerm(courseId: string, rawTerm: string): Course | null {
  const cleaned = normalizeNfc(rawTerm)
    .replace(/^[.,;:!?()[\]"'“”]+|[.,;:!?()[\]"'“”]+$/g, "")
    .trim();
  if (cleaned.length < 2) return getCourseById(courseId);

  const course = getCourseById(courseId);
  if (!course) return null;

  const lowerTarget = cleaned.toLowerCase();
  const filtered = course.customGlossary.filter((t) => t.toLowerCase() !== lowerTarget);
  const updatedGlossary = [cleaned, ...filtered].slice(0, 200);
  const now = new Date().toISOString();

  if (!db) {
    const state = readWebStore();
    const idx = state.courses.findIndex((c) => c.id === courseId);
    if (idx === -1) return null;
    state.courses[idx] = { ...state.courses[idx], customGlossary: updatedGlossary };
    writeWebStore(state);
  } else {
    db.update(courses)
      .set({ customGlossaryJson: JSON.stringify(updatedGlossary), updatedAt: now })
      .where(eq(courses.id, courseId))
      .run();
  }

  enqueueSyncItem({
    entityType: "course",
    entityId: courseId,
    operation: "upsert",
    payload: { courseId },
  });

  return { ...course, customGlossary: updatedGlossary };
}

export function deleteCourse(courseId: string): void {
  initializeLocalDatabase();
  if (!db) {
    const state = readWebStore();
    const removedSessionIds = new Set(
      state.sessions.filter((s) => s.courseId === courseId).map((s) => s.id)
    );
    state.courses = state.courses.filter((c) => c.id !== courseId);
    state.sessions = state.sessions.filter((s) => s.courseId !== courseId);
    state.segments = state.segments.filter((seg) => !removedSessionIds.has(seg.sessionId));
    state.bookmarks = state.bookmarks.filter((bm) => !removedSessionIds.has(bm.sessionId));
    state.documents = state.documents.filter((doc) => doc.courseId !== courseId);
    writeWebStore(state);
    return;
  }
  db.delete(courses).where(eq(courses.id, courseId)).run();
}

// ============================================================================
// Lecture Sessions
// ============================================================================

export function listSessionsByCourse(courseId: string): LectureSession[] {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore()
      .sessions.filter((s) => s.courseId === courseId)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  }
  const rows = db
    .select()
    .from(lectureSessions)
    .where(eq(lectureSessions.courseId, courseId))
    .orderBy(desc(lectureSessions.recordedAt))
    .all();
  return rows.map(mapSessionRow);
}

export function findInterruptedRecordingSessions(): LectureSession[] {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore().sessions.filter((s) => s.status === "recording");
  }
  const rows = db
    .select()
    .from(lectureSessions)
    .where(eq(lectureSessions.status, "recording"))
    .orderBy(desc(lectureSessions.recordedAt))
    .all();
  return rows.map(mapSessionRow);
}

export function getSessionById(sessionId: string): LectureSession | null {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore().sessions.find((s) => s.id === sessionId) ?? null;
  }
  const row = db.select().from(lectureSessions).where(eq(lectureSessions.id, sessionId)).get();
  return row ? mapSessionRow(row) : null;
}

export function createSession(input: {
  courseId: string;
  title: string;
  languageMode: LanguageMode;
  status?: SessionStatus;
  userId?: string;
}): LectureSession {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const session: LectureSession = {
    id: generateId(),
    courseId: input.courseId,
    userId: input.userId ?? LOCAL_OFFLINE_USER_ID,
    title: normalizeNfc(input.title.trim()),
    languageMode: input.languageMode,
    status: input.status ?? "recording",
    audioR2Key: null,
    durationMs: 0,
    localAudioPath: null,
    recordedAt: now,
  };

  if (!db) {
    const state = readWebStore();
    state.sessions.unshift(session);
    writeWebStore(state);
  } else {
    db.insert(lectureSessions)
      .values({
        id: session.id,
        courseId: session.courseId,
        userId: session.userId,
        title: session.title,
        languageMode: session.languageMode,
        status: session.status,
        audioR2Key: null,
        durationMs: 0,
        localAudioPath: null,
        recordedAt: now,
        updatedAt: now,
      })
      .run();
  }

  enqueueSyncItem({
    entityType: "lecture_session",
    entityId: session.id,
    operation: "upsert",
    payload: { sessionId: session.id, courseId: session.courseId },
  });

  return session;
}

export function updateSession(
  sessionId: string,
  patch: Partial<
    Pick<LectureSession, "title" | "status" | "durationMs" | "localAudioPath" | "audioR2Key">
  >,
  options?: { queueSync?: boolean }
): LectureSession | null {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  let updated: LectureSession | null = null;

  if (!db) {
    const state = readWebStore();
    const idx = state.sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return null;
    state.sessions[idx] = {
      ...state.sessions[idx],
      ...patch,
      title: patch.title ? normalizeNfc(patch.title) : state.sessions[idx].title,
    };
    writeWebStore(state);
    updated = state.sessions[idx];
  } else {
    const updateValues: Partial<typeof lectureSessions.$inferInsert> = {
      updatedAt: now,
    };
    if (patch.title !== undefined) updateValues.title = normalizeNfc(patch.title);
    if (patch.status !== undefined) updateValues.status = patch.status;
    if (patch.durationMs !== undefined)
      updateValues.durationMs = Math.max(0, Math.round(patch.durationMs));
    if (patch.localAudioPath !== undefined) updateValues.localAudioPath = patch.localAudioPath;
    if (patch.audioR2Key !== undefined) updateValues.audioR2Key = patch.audioR2Key;

    db.update(lectureSessions).set(updateValues).where(eq(lectureSessions.id, sessionId)).run();
    updated = getSessionById(sessionId);
  }

  if (updated && options?.queueSync) {
    enqueueSyncItem({
      entityType: "lecture_session",
      entityId: updated.id,
      operation: "upsert",
      payload: { sessionId: updated.id, courseId: updated.courseId },
    });
    if (updated.localAudioPath && !updated.audioR2Key && updated.status === "pass1_done") {
      enqueueSyncItem({
        entityType: "audio_upload",
        entityId: updated.id,
        operation: "upload",
        payload: {
          sessionId: updated.id,
          courseId: updated.courseId,
          localUri: updated.localAudioPath,
        },
      });
    }
  }

  return updated;
}

// ============================================================================
// Transcript Segments & Inline USER_LOCKED Edit (FR-EDIT-01, 02, 04)
// ============================================================================

export function listSegmentsBySession(sessionId: string): TranscriptSegment[] {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore()
      .segments.filter((s) => s.sessionId === sessionId)
      .sort((a, b) => a.seqIndex - b.seqIndex);
  }
  const rows = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.sessionId, sessionId))
    .orderBy(asc(transcriptSegments.seqIndex))
    .all();
  return rows.map(mapSegmentRow);
}

export function upsertSegment(
  segment: TranscriptSegment,
  userId: string = LOCAL_OFFLINE_USER_ID,
  options?: { queueSync?: boolean }
): TranscriptSegment {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const normalized: TranscriptSegment = {
    ...segment,
    isVolatile: false,
    tokens: normalizeTokens(segment.tokens),
  };

  if (!db) {
    const state = readWebStore();
    const idx = state.segments.findIndex((s) => s.id === normalized.id);
    if (idx >= 0) {
      state.segments[idx] = normalized;
    } else {
      state.segments.push(normalized);
    }
    writeWebStore(state);
  } else {
    const tokensJson = JSON.stringify(normalized.tokens);
    db.insert(transcriptSegments)
      .values({
        id: normalized.id,
        sessionId: normalized.sessionId,
        userId,
        seqIndex: normalized.seqIndex,
        startMs: Math.max(0, Math.round(normalized.startMs)),
        endMs: Math.max(0, Math.round(normalized.endMs)),
        source: normalized.source,
        tokensJson,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: transcriptSegments.id,
        set: {
          seqIndex: normalized.seqIndex,
          startMs: Math.max(0, Math.round(normalized.startMs)),
          endMs: Math.max(0, Math.round(normalized.endMs)),
          source: normalized.source,
          tokensJson,
          updatedAt: now,
        },
      })
      .run();

    if (sqliteDb) {
      const plainText = normalized.tokens.map((t) => t.text).join("");
      sqliteDb.runSync("DELETE FROM transcript_fts WHERE segment_id = ?", [normalized.id]);
      sqliteDb.runSync(
        "INSERT INTO transcript_fts (segment_id, session_id, plain_text) VALUES (?, ?, ?)",
        [normalized.id, normalized.sessionId, normalizeNfc(plainText)]
      );
    }
  }

  if (options?.queueSync) {
    enqueueSyncItem({
      entityType: "transcript_segment",
      entityId: normalized.id,
      operation: "upsert",
      payload: { segmentId: normalized.id, sessionId: normalized.sessionId },
    });
  }

  return normalized;
}

/**
 * Edits a committed token in-place, sets lockState = "USER_LOCKED" anchored to [startMs, endMs],
 * normalizes text to Unicode NFC, queues offline sync, and auto-learns into the course glossary.
 */
export function editTokenAndLock(params: {
  sessionId: string;
  courseId: string;
  segmentId: string;
  tokenId: string;
  newText: string;
  userId?: string;
}): { updatedSegment: TranscriptSegment; learnedTerm: string | null } | null {
  const segments = listSegmentsBySession(params.sessionId);
  const targetSegment = segments.find((s) => s.id === params.segmentId);
  if (!targetSegment) return null;

  const targetToken = targetSegment.tokens.find((t) => t.id === params.tokenId);
  if (!targetToken) return null;

  const trimmedNew = normalizeNfc(params.newText).trim();
  if (!trimmedNew) return null;

  const hadTrailingSpace = /\s$/.test(targetToken.text);
  const finalText = hadTrailingSpace ? `${trimmedNew} ` : trimmedNew;

  const updatedTokens: TimedToken[] = targetSegment.tokens.map((tok) =>
    tok.id === params.tokenId
      ? {
          ...tok,
          text: normalizeNfc(finalText),
          lockState: "USER_LOCKED",
        }
      : tok
  );

  const updatedSegment = upsertSegment(
    { ...targetSegment, tokens: updatedTokens },
    params.userId ?? LOCAL_OFFLINE_USER_ID,
    { queueSync: true }
  );

  // FR-EDIT-04: auto-learn corrected term into course glossary
  const originalTrimmed = normalizeNfc(targetToken.text).trim();
  let learnedTerm: string | null = null;
  if (trimmedNew !== originalTrimmed && trimmedNew.length >= 2) {
    addCourseGlossaryTerm(params.courseId, trimmedNew);
    learnedTerm = trimmedNew;
  }

  return { updatedSegment, learnedTerm };
}

// ============================================================================
// One-Tap Quick Bookmarks (FR-EDIT-03)
// ============================================================================

export function listBookmarksBySession(sessionId: string): SessionBookmark[] {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore()
      .bookmarks.filter((b) => b.sessionId === sessionId)
      .sort((a, b) => a.timestampMs - b.timestampMs);
  }
  const rows = db
    .select()
    .from(sessionBookmarks)
    .where(eq(sessionBookmarks.sessionId, sessionId))
    .orderBy(asc(sessionBookmarks.timestampMs))
    .all();
  return rows.map(mapBookmarkRow);
}

export function createBookmark(input: {
  sessionId: string;
  timestampMs: number;
  tag: BookmarkTag;
  note?: string | null;
  userId?: string;
}): SessionBookmark {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const bookmark: SessionBookmark = {
    id: generateId(),
    sessionId: input.sessionId,
    userId: input.userId ?? LOCAL_OFFLINE_USER_ID,
    timestampMs: Math.max(0, Math.round(input.timestampMs)),
    tag: input.tag,
    note: input.note ? normalizeNfc(input.note.trim()) : null,
  };

  if (!db) {
    const state = readWebStore();
    state.bookmarks.push(bookmark);
    writeWebStore(state);
  } else {
    db.insert(sessionBookmarks)
      .values({
        id: bookmark.id,
        sessionId: bookmark.sessionId,
        userId: bookmark.userId,
        timestampMs: bookmark.timestampMs,
        tag: bookmark.tag,
        note: bookmark.note,
        createdAt: now,
      })
      .run();
  }

  enqueueSyncItem({
    entityType: "session_bookmark",
    entityId: bookmark.id,
    operation: "upsert",
    payload: { bookmarkId: bookmark.id, sessionId: bookmark.sessionId },
  });

  return bookmark;
}

export function deleteBookmark(bookmarkId: string): void {
  initializeLocalDatabase();
  if (!db) {
    const state = readWebStore();
    state.bookmarks = state.bookmarks.filter((b) => b.id !== bookmarkId);
    writeWebStore(state);
    return;
  }
  db.delete(sessionBookmarks).where(eq(sessionBookmarks.id, bookmarkId)).run();
}

// ============================================================================
// Course Documents / Slide PDF Attachments (FR-COURSE-03)
// ============================================================================

export function listDocumentsBySession(sessionId: string): LocalCourseDocument[] {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore().documents.filter((d) => d.sessionId === sessionId);
  }
  const rows = db
    .select()
    .from(courseDocuments)
    .where(eq(courseDocuments.sessionId, sessionId))
    .all();
  return rows.map(mapDocumentRow);
}

export function getDocumentById(documentId: string): LocalCourseDocument | null {
  initializeLocalDatabase();
  if (!db) {
    return readWebStore().documents.find((d) => d.id === documentId) ?? null;
  }
  const row = db.select().from(courseDocuments).where(eq(courseDocuments.id, documentId)).get();
  return row ? mapDocumentRow(row) : null;
}

export function attachSessionDocument(input: {
  courseId: string;
  sessionId: string;
  docType: DocumentType;
  filename: string;
  localUri: string;
  contentType?: string;
  sizeBytes?: number;
  userId?: string;
}): LocalCourseDocument {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  const doc: LocalCourseDocument = {
    id: generateId(),
    courseId: input.courseId,
    sessionId: input.sessionId,
    userId: input.userId ?? LOCAL_OFFLINE_USER_ID,
    docType: input.docType,
    filename: normalizeNfc(input.filename.trim()),
    r2Key: "",
    localUri: input.localUri,
    pageCount: null,
    extractedTerms: [],
    indexedStatus: "pending",
  };

  if (!db) {
    const state = readWebStore();
    state.documents.unshift(doc);
    writeWebStore(state);
  } else {
    db.insert(courseDocuments)
      .values({
        id: doc.id,
        courseId: doc.courseId,
        sessionId: doc.sessionId,
        userId: doc.userId,
        docType: doc.docType,
        filename: doc.filename,
        r2Key: null,
        localUri: doc.localUri,
        pageCount: null,
        extractedTermsJson: "[]",
        indexedStatus: doc.indexedStatus,
        updatedAt: now,
      })
      .run();
  }

  enqueueSyncItem({
    entityType: "document_upload",
    entityId: doc.id,
    operation: "upload",
    payload: {
      documentId: doc.id,
      courseId: doc.courseId,
      sessionId: doc.sessionId,
      docType: doc.docType,
      filename: doc.filename,
      localUri: doc.localUri,
      contentType: input.contentType ?? "application/pdf",
      sizeBytes: input.sizeBytes ?? 1024,
    },
  });

  return doc;
}

export function updateDocumentR2Key(documentId: string, r2Key: string): void {
  initializeLocalDatabase();
  const now = new Date().toISOString();
  if (!db) {
    const state = readWebStore();
    const idx = state.documents.findIndex((d) => d.id === documentId);
    if (idx === -1) return;
    state.documents[idx] = { ...state.documents[idx], r2Key, indexedStatus: "pending" };
    writeWebStore(state);
    return;
  }
  db.update(courseDocuments)
    .set({ r2Key, updatedAt: now })
    .where(eq(courseDocuments.id, documentId))
    .run();
}

export function seedStarterCourseIfEmpty(): Course[] {
  const existing = listCourses();
  if (existing.length > 0) {
    return existing;
  }

  const course = createCourse({
    termName: "HK1 2026-2027",
    name: "Học máy & Đại số tuyến tính (Demo)",
    defaultLanguageMode: "vi_en",
  });

  addCourseGlossaryTerm(course.id, "Eigenvalue");
  addCourseGlossaryTerm(course.id, "PCA");

  const session = createSession({
    courseId: course.id,
    title: "Tuần 01 — Eigenvalue, PCA & Dimensionality Reduction",
    languageMode: "vi_en",
    status: "pass1_done",
  });

  updateSession(session.id, { durationMs: 42000 });

  const demoSegments: TranscriptSegment[] = [
    {
      id: generateId(),
      sessionId: session.id,
      seqIndex: 0,
      startMs: 0,
      endMs: 9500,
      source: "pass1",
      tokens: [
        { id: generateId(), text: "Chào ", startMs: 0, endMs: 800, lockState: "AUTO" },
        { id: generateId(), text: "các ", startMs: 800, endMs: 1300, lockState: "AUTO" },
        { id: generateId(), text: "bạn, ", startMs: 1300, endMs: 2000, lockState: "AUTO" },
        { id: generateId(), text: "hôm ", startMs: 2000, endMs: 2600, lockState: "AUTO" },
        { id: generateId(), text: "nay ", startMs: 2600, endMs: 3200, lockState: "AUTO" },
        { id: generateId(), text: "ta ", startMs: 3200, endMs: 3800, lockState: "AUTO" },
        { id: generateId(), text: "xét ", startMs: 3800, endMs: 4500, lockState: "AUTO" },
        { id: generateId(), text: "eigenvalue ", startMs: 4500, endMs: 6200, lockState: "USER_LOCKED" },
        { id: generateId(), text: "trong ", startMs: 6200, endMs: 7000, lockState: "AUTO" },
        { id: generateId(), text: "bài ", startMs: 7000, endMs: 7600, lockState: "AUTO" },
        { id: generateId(), text: "toán ", startMs: 7600, endMs: 8300, lockState: "AUTO" },
        { id: generateId(), text: "PCA.", startMs: 8300, endMs: 9500, lockState: "USER_LOCKED" },
      ],
    },
    {
      id: generateId(),
      sessionId: session.id,
      seqIndex: 1,
      startMs: 10000,
      endMs: 22000,
      source: "pass1",
      tokens: [
        { id: generateId(), text: "Với ", startMs: 10000, endMs: 11200, lockState: "AUTO" },
        { id: generateId(), text: "covariance ", startMs: 11200, endMs: 13500, lockState: "AUTO" },
        { id: generateId(), text: "matrix ", startMs: 13500, endMs: 15200, lockState: "AUTO" },
        { id: generateId(), text: "đối ", startMs: 15200, endMs: 16500, lockState: "AUTO" },
        { id: generateId(), text: "xứng, ", startMs: 16500, endMs: 18000, lockState: "AUTO" },
        { id: generateId(), text: "các ", startMs: 18000, endMs: 19000, lockState: "AUTO" },
        { id: generateId(), text: "eigenvector ", startMs: 19000, endMs: 20600, lockState: "AUTO" },
        { id: generateId(), text: "trực giao.", startMs: 20600, endMs: 22000, lockState: "AUTO" },
      ],
    },
  ];

  for (const seg of demoSegments) {
    upsertSegment(seg);
  }

  createBookmark({
    sessionId: session.id,
    timestampMs: 4500,
    tag: "important",
    note: "Định nghĩa eigenvalue trong PCA",
  });

  return listCourses();
}

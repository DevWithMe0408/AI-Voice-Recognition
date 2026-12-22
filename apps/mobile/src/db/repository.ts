import { asc, desc, eq } from "drizzle-orm";

import {
  normalizeNfc,
  type Course,
  type LanguageMode,
  type LectureSession,
  type SegmentSource,
  type SessionStatus,
  type TimedToken,
  type TranscriptSegment,
} from "../../../../packages/shared-schemas/src";
import { LOCAL_OFFLINE_USER_ID, generateId } from "../utils/format";
import { db, initializeLocalDatabase, sqliteDb } from "./client";
import { courses, lectureSessions, transcriptSegments } from "./schema";

interface WebStoreState {
  courses: Course[];
  sessions: LectureSession[];
  segments: TranscriptSegment[];
}

const WEB_STORAGE_KEY = "lecturesync_offline_store_v1";

function readWebStore(): WebStoreState {
  try {
    const raw =
      typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage.getItem(WEB_STORAGE_KEY)
        : null;
    if (raw) {
      return JSON.parse(raw) as WebStoreState;
    }
  } catch {
    // Ignore storage read errors in restricted web contexts
  }
  return { courses: [], sessions: [], segments: [] };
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
    return course;
  }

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

  return course;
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
    writeWebStore(state);
    return;
  }
  db.delete(courses).where(eq(courses.id, courseId)).run();
}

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
    return session;
  }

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

  return session;
}

export function updateSession(
  sessionId: string,
  patch: Partial<Pick<LectureSession, "title" | "status" | "durationMs" | "localAudioPath" | "audioR2Key">>
): LectureSession | null {
  initializeLocalDatabase();
  const now = new Date().toISOString();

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
    return state.sessions[idx];
  }

  const updateValues: Partial<typeof lectureSessions.$inferInsert> = {
    updatedAt: now,
  };
  if (patch.title !== undefined) updateValues.title = normalizeNfc(patch.title);
  if (patch.status !== undefined) updateValues.status = patch.status;
  if (patch.durationMs !== undefined) updateValues.durationMs = Math.max(0, Math.round(patch.durationMs));
  if (patch.localAudioPath !== undefined) updateValues.localAudioPath = patch.localAudioPath;
  if (patch.audioR2Key !== undefined) updateValues.audioR2Key = patch.audioR2Key;

  db.update(lectureSessions).set(updateValues).where(eq(lectureSessions.id, sessionId)).run();
  return getSessionById(sessionId);
}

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
  userId: string = LOCAL_OFFLINE_USER_ID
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
    return normalized;
  }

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

  return normalized;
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

  return listCourses();
}

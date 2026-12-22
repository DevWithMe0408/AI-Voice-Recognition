import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Local Offline-First SQLite schema (expo-sqlite + Drizzle ORM).
 * Mirrors Supabase PostgreSQL schema (Section 2.1) plus local sync_queue.
 */

export const courses = sqliteTable("courses", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  termName: text("term_name").notNull(),
  name: text("name").notNull(),
  defaultLanguageMode: text("default_language_mode").notNull().default("vi_en"),
  customGlossaryJson: text("custom_glossary_json").notNull().default("[]"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const lectureSessions = sqliteTable("lecture_sessions", {
  id: text("id").primaryKey(),
  courseId: text("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  title: text("title").notNull(),
  languageMode: text("language_mode").notNull().default("vi_en"),
  status: text("status").notNull().default("recording"),
  audioR2Key: text("audio_r2_key"),
  durationMs: integer("duration_ms").notNull().default(0),
  localAudioPath: text("local_audio_path"),
  recordedAt: text("recorded_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const transcriptSegments = sqliteTable("transcript_segments", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => lectureSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  seqIndex: integer("seq_index").notNull(),
  startMs: integer("start_ms").notNull(),
  endMs: integer("end_ms").notNull(),
  source: text("source").notNull().default("pass1"),
  tokensJson: text("tokens_json").notNull().default("[]"),
  updatedAt: text("updated_at").notNull(),
});

export const sessionBookmarks = sqliteTable("session_bookmarks", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => lectureSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  timestampMs: integer("timestamp_ms").notNull(),
  tag: text("tag").notNull(),
  note: text("note"),
  createdAt: text("created_at").notNull(),
});

export const courseDocuments = sqliteTable("course_documents", {
  id: text("id").primaryKey(),
  courseId: text("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => lectureSessions.id, {
    onDelete: "set null",
  }),
  userId: text("user_id").notNull(),
  docType: text("doc_type").notNull(),
  filename: text("filename").notNull(),
  r2Key: text("r2_key"),
  localUri: text("local_uri"),
  pageCount: integer("page_count"),
  extractedTermsJson: text("extracted_terms_json").notNull().default("[]"),
  indexedStatus: text("indexed_status").notNull().default("pending"),
  updatedAt: text("updated_at").notNull(),
});

export const studyGuides = sqliteTable("study_guides", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => lectureSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  modelUsed: text("model_used").notNull(),
  mode: text("mode").notNull().default("default"),
  contentMarkdown: text("content_markdown").notNull(),
  citationsJson: text("citations_json").notNull().default("[]"),
  glossaryJson: text("glossary_json").notNull().default("[]"),
  createdAt: text("created_at").notNull(),
});

export const syncQueue = sqliteTable("sync_queue", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  operation: text("operation").notNull(),
  payloadJson: text("payload_json").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  status: text("status").notNull().default("pending"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

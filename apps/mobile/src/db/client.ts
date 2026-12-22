import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseSync } from "expo-sqlite";
import { Platform } from "react-native";

import * as schema from "./schema";

const DB_NAME = "lecturesync.db";

let initialized = false;

export const sqliteDb =
  Platform.OS === "web" ? null : openDatabaseSync(DB_NAME, { enableChangeListener: true });

export const db = sqliteDb ? drizzle(sqliteDb, { schema }) : null;

const BOOTSTRAP_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  term_name TEXT NOT NULL,
  name TEXT NOT NULL,
  default_language_mode TEXT NOT NULL DEFAULT 'vi_en',
  custom_glossary_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lecture_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  language_mode TEXT NOT NULL DEFAULT 'vi_en',
  status TEXT NOT NULL DEFAULT 'recording',
  audio_r2_key TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  local_audio_path TEXT,
  recorded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transcript_segments (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES lecture_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  seq_index INTEGER NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'pass1',
  tokens_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_bookmarks (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES lecture_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  timestamp_ms INTEGER NOT NULL,
  tag TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS course_documents (
  id TEXT PRIMARY KEY NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES lecture_sessions(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  r2_key TEXT,
  local_uri TEXT,
  page_count INTEGER,
  extracted_terms_json TEXT NOT NULL DEFAULT '[]',
  indexed_status TEXT NOT NULL DEFAULT 'pending',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_guides (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES lecture_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  model_used TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'default',
  content_markdown TEXT NOT NULL,
  citations_json TEXT NOT NULL DEFAULT '[]',
  glossary_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
  segment_id UNINDEXED,
  session_id UNINDEXED,
  plain_text
);
`;

export function initializeLocalDatabase(): boolean {
  if (!sqliteDb) {
    return false;
  }
  if (!initialized) {
    sqliteDb.execSync(BOOTSTRAP_SQL);
    initialized = true;
  }
  return true;
}

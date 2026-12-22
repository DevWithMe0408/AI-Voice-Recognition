import { File, UploadType } from "expo-file-system";
import { Platform } from "react-native";

import {
  countPendingSyncItems,
  getCourseById,
  getDocumentById,
  getSessionById,
  listBookmarksBySession,
  listSegmentsBySession,
  listSyncQueue,
  retryFailedSyncItems,
  updateDocumentR2Key,
  updateSession,
  updateSyncItem,
  type SyncEntityType,
  type SyncQueueItem,
} from "../db/repository";
import { requestPresignedUpload } from "./api";
import { isSupabaseConfigured, supabase } from "./supabase";

const ENTITY_PRIORITY: Record<SyncEntityType, number> = {
  course: 1,
  lecture_session: 2,
  session_bookmark: 3,
  transcript_segment: 4,
  document_upload: 5,
  audio_upload: 6,
};

const MAX_SYNC_ATTEMPTS = 5;

export interface SyncRunResult {
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
  statusMessage: string;
}

async function uploadLocalFileToPresignedUrl(params: {
  localUri: string;
  presignedPutUrl: string;
  contentType: string;
  onProgress?: (progress01: number) => void;
}): Promise<void> {
  if (Platform.OS === "web") {
    const fileRes = await fetch(params.localUri);
    const blob = await fileRes.blob();
    const putRes = await fetch(params.presignedPutUrl, {
      method: "PUT",
      headers: { "Content-Type": params.contentType },
      body: blob,
    });
    if (!putRes.ok) {
      throw new Error(`R2 PUT failed with HTTP ${putRes.status}`);
    }
    params.onProgress?.(1);
    return;
  }

  const localFile = new File(params.localUri);
  if (!localFile.exists) {
    throw new Error("File cục bộ không còn tồn tại trên thiết bị.");
  }

  const uploadResult = await localFile.upload(params.presignedPutUrl, {
    httpMethod: "PUT",
    uploadType: UploadType.BINARY_CONTENT,
    mimeType: params.contentType,
    headers: { "Content-Type": params.contentType },
    onProgress: ({ bytesSent, totalBytes }) => {
      if (params.onProgress && totalBytes > 0) {
        params.onProgress(Math.min(1, Math.max(0, bytesSent / totalBytes)));
      }
    },
  });

  if (uploadResult.status < 200 || uploadResult.status >= 300) {
    throw new Error(`R2 upload failed with HTTP ${uploadResult.status}`);
  }
  params.onProgress?.(1);
}

async function processSingleSyncItem(
  item: SyncQueueItem,
  authUserId: string,
  accessToken: string,
  onUploadProgress?: (itemId: string, progress01: number) => void
): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase chưa được cấu hình trong apps/mobile/.env");
  }

  const payload = JSON.parse(item.payloadJson) as Record<string, string | number | undefined>;

  if (item.entityType === "course") {
    const course = getCourseById(item.entityId);
    if (!course) return;
    const { error } = await supabase.from("courses").upsert({
      id: course.id,
      user_id: authUserId,
      term_name: course.termName,
      name: course.name,
      default_language_mode: course.defaultLanguageMode,
      custom_glossary_json: course.customGlossary,
      created_at: course.createdAt,
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (item.entityType === "lecture_session") {
    const session = getSessionById(item.entityId);
    if (!session) return;
    const { error } = await supabase.from("lecture_sessions").upsert({
      id: session.id,
      course_id: session.courseId,
      user_id: authUserId,
      title: session.title,
      language_mode: session.languageMode,
      status: session.status,
      audio_r2_key: session.audioR2Key ?? null,
      duration_ms: session.durationMs,
      local_audio_path: session.localAudioPath ?? null,
      recorded_at: session.recordedAt,
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (item.entityType === "session_bookmark") {
    const sessionId = String(payload.sessionId ?? "");
    const bookmark = listBookmarksBySession(sessionId).find((b) => b.id === item.entityId);
    if (!bookmark) return;
    const { error } = await supabase.from("session_bookmarks").upsert({
      id: bookmark.id,
      session_id: bookmark.sessionId,
      user_id: authUserId,
      timestamp_ms: bookmark.timestampMs,
      tag: bookmark.tag,
      note: bookmark.note ?? null,
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (item.entityType === "transcript_segment") {
    const sessionId = String(payload.sessionId ?? "");
    const segment = listSegmentsBySession(sessionId).find((s) => s.id === item.entityId);
    if (!segment) return;
    const { error } = await supabase.from("transcript_segments").upsert({
      id: segment.id,
      session_id: segment.sessionId,
      user_id: authUserId,
      seq_index: segment.seqIndex,
      start_ms: segment.startMs,
      end_ms: segment.endMs,
      source: segment.source,
      tokens_json: segment.tokens,
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (item.entityType === "document_upload") {
    const doc = getDocumentById(item.entityId);
    if (!doc || !doc.localUri) return;
    const contentType = String(payload.contentType ?? "application/pdf");
    const sizeBytes = Math.max(1, Number(payload.sizeBytes ?? 1024));

    const presign = await requestPresignedUpload(accessToken, {
      courseId: doc.courseId,
      sessionId: doc.sessionId ?? null,
      fileType: doc.docType === "textbook" ? "textbook" : "slide",
      filename: doc.filename,
      contentType,
      sizeBytes,
    });

    await uploadLocalFileToPresignedUrl({
      localUri: doc.localUri,
      presignedPutUrl: presign.presignedPutUrl,
      contentType,
      onProgress: (p) => onUploadProgress?.(item.id, p),
    });

    updateDocumentR2Key(doc.id, presign.r2Key);
    const { error } = await supabase.from("course_documents").upsert({
      id: doc.id,
      course_id: doc.courseId,
      session_id: doc.sessionId ?? null,
      user_id: authUserId,
      doc_type: doc.docType,
      filename: doc.filename,
      r2_key: presign.r2Key,
      page_count: doc.pageCount ?? null,
      extracted_terms_json: doc.extractedTerms,
      indexed_status: "pending",
    });
    if (error) throw new Error(error.message);
    return;
  }

  if (item.entityType === "audio_upload") {
    const session = getSessionById(item.entityId);
    if (!session || !session.localAudioPath) return;

    updateSession(session.id, { status: "uploading" });
    try {
      let sizeBytes = 1024;
      if (Platform.OS !== "web") {
        const audioFile = new File(session.localAudioPath);
        if (audioFile.exists && audioFile.size > 0) {
          sizeBytes = audioFile.size;
        }
      }

      const presign = await requestPresignedUpload(accessToken, {
        courseId: session.courseId,
        sessionId: session.id,
        fileType: "audio",
        filename: `${session.id}.m4a`,
        contentType: "audio/mp4",
        sizeBytes,
      });

      await uploadLocalFileToPresignedUrl({
        localUri: session.localAudioPath,
        presignedPutUrl: presign.presignedPutUrl,
        contentType: "audio/mp4",
        onProgress: (p) => onUploadProgress?.(item.id, p),
      });

      // Keep localAudioPath intact; only attach durable audioR2Key after verified HTTP 2xx PUT
      updateSession(session.id, {
        audioR2Key: presign.r2Key,
        status: "pass1_done",
      });

      const { error } = await supabase.from("lecture_sessions").upsert({
        id: session.id,
        course_id: session.courseId,
        user_id: authUserId,
        title: session.title,
        language_mode: session.languageMode,
        status: "pass1_done",
        audio_r2_key: presign.r2Key,
        duration_ms: session.durationMs,
        local_audio_path: session.localAudioPath,
        recorded_at: session.recordedAt,
      });
      if (error) throw new Error(error.message);
    } catch (err) {
      updateSession(session.id, { status: "pass1_done" });
      throw err;
    }
  }
}

/**
 * Drains local `sync_queue` in priority order (metadata -> slide PDF -> audio .m4a).
 * Safe to invoke offline or unauthenticated: leaves items intact until Wi-Fi + login are ready.
 */
export async function runOfflineSyncQueue(options?: {
  retryFailed?: boolean;
  onUploadProgress?: (itemId: string, progress01: number) => void;
}): Promise<SyncRunResult> {
  if (options?.retryFailed) {
    retryFailedSyncItems();
  }

  const actionable = listSyncQueue()
    .filter((i) => i.status === "pending" || i.status === "retry_wait")
    .sort((a, b) => {
      const pDiff = ENTITY_PRIORITY[a.entityType] - ENTITY_PRIORITY[b.entityType];
      return pDiff !== 0 ? pDiff : a.createdAt.localeCompare(b.createdAt);
    });

  if (actionable.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingPending: countPendingSyncItems(),
      statusMessage: "Tất cả dữ liệu đã đồng bộ.",
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingPending: actionable.length,
      statusMessage: `Đang lưu Offline (${actionable.length} mục chờ). Cấu hình Supabase .env & đăng nhập để đồng bộ Cloud.`,
    };
  }

  const { data } = await supabase.auth.getSession();
  const authSession = data.session;
  if (!authSession) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingPending: actionable.length,
      statusMessage: `Đang lưu Offline (${actionable.length} mục chờ). Đăng nhập tại mục "Cloud / API" để đồng bộ lên Supabase & R2.`,
    };
  }

  let syncedCount = 0;
  let failedCount = 0;

  for (const item of actionable) {
    updateSyncItem(item.id, { status: "in_flight" });
    try {
      await processSingleSyncItem(
        item,
        authSession.user.id,
        authSession.access_token,
        options?.onUploadProgress
      );
      updateSyncItem(item.id, { status: "synced", lastError: null });
      syncedCount += 1;
    } catch (err) {
      const nextAttempts = item.attempts + 1;
      const errMsg = err instanceof Error ? err.message : "Lỗi đồng bộ không xác định";
      updateSyncItem(item.id, {
        attempts: nextAttempts,
        lastError: errMsg,
        status: nextAttempts >= MAX_SYNC_ATTEMPTS ? "dead_letter" : "retry_wait",
      });
      failedCount += 1;
    }
  }

  const remainingPending = countPendingSyncItems();
  const statusMessage =
    failedCount === 0
      ? `Đã đồng bộ thành công ${syncedCount} mục lên Supabase & Cloudflare R2.`
      : `Đã đồng bộ ${syncedCount} mục, còn ${failedCount} mục gặp lỗi mạng (sẽ tự thử lại).`;

  return { syncedCount, failedCount, remainingPending, statusMessage };
}

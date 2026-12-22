import { Link, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import type {
  BookmarkTag,
  Course,
  LectureSession,
  SessionBookmark,
  TimedToken,
  TranscriptSegment,
} from "../../../../packages/shared-schemas/src";
import {
  SIMULATED_LECTURE_LINES,
  buildTimedTokensForSpan,
  transcribeAudioFileLocally,
} from "../../src/asr/whisperEngine";
import { useLectureAudio } from "../../src/audio/useLectureAudio";
import { SessionResourcesDrawer } from "../../src/components/BookmarkPanel";
import { InlineTokenEditor } from "../../src/components/InlineTokenEditor";
import { SpotifyLyricsList } from "../../src/components/SpotifyLyricsList";
import { StatusPill } from "../../src/components/StatusPill";
import { SyncStatusBadge } from "../../src/components/SyncStatusBadge";
import type { TranscriptViewMode } from "../../src/components/transcriptParagraphs";
import {
  attachSessionDocument,
  countPendingSyncItems,
  createBookmark,
  deleteBookmark,
  editTokenAndLock,
  getCourseById,
  getSessionById,
  listBookmarksBySession,
  listDocumentsBySession,
  listSegmentsBySession,
  upsertSegment,
  type LocalCourseDocument,
} from "../../src/db/repository";
import { pickSlideDocument } from "../../src/services/documentPicker";
import { runOfflineSyncQueue } from "../../src/services/syncEngine";
import { COLORS } from "../../src/theme/colors";
import {
  SESSION_STATUS_META,
  formatDurationMs,
  generateId,
  getLanguageOption,
} from "../../src/utils/format";

type TokenTapMode = "seek" | "edit";

export default function LiveSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = id ?? "demo";

  const [session, setSession] = useState<LectureSession | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [bookmarks, setBookmarks] = useState<SessionBookmark[]>([]);
  const [documents, setDocuments] = useState<LocalCourseDocument[]>([]);
  const [volatileSegment, setVolatileSegment] = useState<TranscriptSegment | null>(null);

  const [asrBusy, setAsrBusy] = useState(false);
  const [asrStatusText, setAsrStatusText] = useState<string>("Pass 1 Local sẵn sàng");
  const [selectedNotice, setSelectedNotice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<TranscriptViewMode>("paragraph");
  const [tapMode, setTapMode] = useState<TokenTapMode>("seek");
  const [showResourcesDrawer, setShowResourcesDrawer] = useState(false);

  const [editingTarget, setEditingTarget] = useState<{
    segment: TranscriptSegment;
    token: TimedToken;
  } | null>(null);

  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const simStepRef = useRef(0);
  const simCursorMsRef = useRef(0);
  const [simRunning, setSimRunning] = useState(false);

  const reloadSession = useCallback(() => {
    const loaded = getSessionById(sessionId);
    setSession(loaded);
    setCourse(loaded ? getCourseById(loaded.courseId) : null);
    setSegments(listSegmentsBySession(sessionId));
    setBookmarks(listBookmarksBySession(sessionId));
    setDocuments(listDocumentsBySession(sessionId));
    setPendingSyncCount(countPendingSyncItems());
  }, [sessionId]);

  useEffect(() => {
    reloadSession();
    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    };
  }, [reloadSession]);

  const audio = useLectureAudio({
    sessionId,
    initialAudioUri: session?.localAudioPath,
    initialDurationMs: session?.durationMs ?? 0,
    onAudioSaved: () => {
      reloadSession();
    },
  });

  const activeTimestampMs = audio.isRecording
    ? audio.recordingDurationMs
    : simRunning
      ? simCursorMsRef.current
      : audio.playbackPositionMs;

  const handleRunLocalWhisperPass1 = useCallback(async () => {
    if (!session) return;
    if (!audio.audioUri) {
      setAsrStatusText("Chưa có file .m4a cục bộ. Hãy ghi âm trước khi chạy Whisper Local.");
      return;
    }

    setAsrBusy(true);
    setAsrStatusText("Đang chạy Pass 1 Local (Silero VAD + whisper.rn CoreML)...");
    try {
      const latestCourse = getCourseById(session.courseId);
      const emitted = await transcribeAudioFileLocally({
        audioUri: audio.audioUri,
        sessionId: session.id,
        languageMode: session.languageMode,
        customGlossary: latestCourse?.customGlossary,
        startingSeqIndex: segments.length,
        callbacks: {
          onVolatileSegment: (vol) => setVolatileSegment(vol),
          onCommittedSegment: (committed) => {
            upsertSegment(committed, session.userId, { queueSync: true });
            setSegments((prev) => [...prev, committed]);
            setPendingSyncCount(countPendingSyncItems());
            setVolatileSegment(null);
          },
        },
      });
      setAsrStatusText(`Pass 1 Local hoàn tất: +${emitted.length} đoạn (Unicode NFC).`);
    } catch (err) {
      setAsrStatusText(err instanceof Error ? err.message : "Lỗi chạy Pass 1 Local.");
    } finally {
      setVolatileSegment(null);
      setAsrBusy(false);
    }
  }, [audio.audioUri, segments.length, session]);

  const handleToggleLiveSimulator = useCallback(() => {
    if (!session) return;

    if (simRunning) {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
      simTimerRef.current = null;
      setSimRunning(false);
      setVolatileSegment(null);
      setAsrStatusText("Đã dừng luồng mô phỏng Pass 1.");
      return;
    }

    setSimRunning(true);
    setAsrStatusText("Đang chạy mô phỏng Live Pass 1 (Chatbot Token Streaming)...");

    const lastEnd = segments.length > 0 ? segments[segments.length - 1].endMs : 0;
    simCursorMsRef.current = lastEnd + 400;

    const emitNextSimulatedSentence = () => {
      const step = simStepRef.current;
      const lineIdx = step % SIMULATED_LECTURE_LINES.length;
      const line = SIMULATED_LECTURE_LINES[lineIdx];

      const gapMs = step > 0 && step % 3 === 0 ? 4000 : 350;
      const baseStart = simCursorMsRef.current + gapMs;
      const baseEnd = baseStart + 4600;
      simCursorMsRef.current = baseEnd;

      const committedSeq = segments.length + step;
      simStepRef.current += 1;

      const partialText = line.slice(0, Math.max(12, Math.floor(line.length * 0.55)));
      setVolatileSegment({
        id: `volatile-sim-${step}`,
        sessionId: session.id,
        seqIndex: committedSeq,
        startMs: baseStart,
        endMs: baseStart + 2200,
        source: "pass1",
        isVolatile: true,
        tokens: buildTimedTokensForSpan(partialText, baseStart, baseStart + 2200, session.languageMode),
      });

      setTimeout(() => {
        const committed: TranscriptSegment = {
          id: generateId(),
          sessionId: session.id,
          seqIndex: committedSeq,
          startMs: baseStart,
          endMs: baseEnd,
          source: "pass1",
          isVolatile: false,
          tokens: buildTimedTokensForSpan(line, baseStart, baseEnd, session.languageMode),
        };
        upsertSegment(committed, session.userId, { queueSync: true });
        setSegments((prev) => [...prev, committed]);
        setPendingSyncCount(countPendingSyncItems());
        setVolatileSegment(null);
      }, 950);
    };

    emitNextSimulatedSentence();
    simTimerRef.current = setInterval(emitNextSimulatedSentence, 2400);
  }, [segments.length, session, simRunning]);

  const handleOpenInlineEdit = useCallback((segment: TranscriptSegment, token: TimedToken) => {
    setEditingTarget({ segment, token });
    setSelectedNotice(
      `Đang sửa từ "${token.text.trim()}" (${formatDurationMs(token.startMs)}) — ghi âm vẫn tiếp tục.`
    );
  }, []);

  const handleTapToken = useCallback(
    async (segment: TranscriptSegment, token: TimedToken) => {
      if (tapMode === "edit") {
        handleOpenInlineEdit(segment, token);
        return;
      }

      const label = `${formatDurationMs(token.startMs)} — "${token.text.trim()}"`;
      const played = await audio.seekAndPlay(token.startMs);
      if (played) {
        setSelectedNotice(`Đang phát tại ${label}`);
      } else {
        setSelectedNotice(`Mốc chọn: ${label} (chuyển sang "Sửa từ" hoặc nhấn giữ để sửa)`);
      }
    },
    [audio, handleOpenInlineEdit, tapMode]
  );

  const handleSaveTokenEdit = useCallback(
    (newText: string) => {
      if (!session || !editingTarget) return;
      const res = editTokenAndLock({
        sessionId: session.id,
        courseId: session.courseId,
        segmentId: editingTarget.segment.id,
        tokenId: editingTarget.token.id,
        newText,
        userId: session.userId,
      });

      if (res) {
        setSegments((prev) =>
          prev.map((seg) => (seg.id === res.updatedSegment.id ? res.updatedSegment : seg))
        );
        setCourse(getCourseById(session.courseId));
        setPendingSyncCount(countPendingSyncItems());
        setSelectedNotice(
          res.learnedTerm
            ? `Đã khóa USER_LOCKED "${res.learnedTerm}" & thêm vào Từ điển môn học.`
            : `Đã khóa USER_LOCKED tại ${formatDurationMs(editingTarget.token.startMs)}.`
        );
      }
      setEditingTarget(null);
    },
    [editingTarget, session]
  );

  const handleQuickBookmark = useCallback(
    (tag: BookmarkTag) => {
      if (!session) return;
      const timestampMs =
        activeTimestampMs > 0
          ? activeTimestampMs
          : segments.length > 0
            ? segments[segments.length - 1].startMs
            : 0;

      const created = createBookmark({
        sessionId: session.id,
        timestampMs,
        tag,
        userId: session.userId,
      });
      setBookmarks((prev) => [...prev, created].sort((a, b) => a.timestampMs - b.timestampMs));
      setPendingSyncCount(countPendingSyncItems());
      setSelectedNotice(`Đã đánh dấu "${tag}" tại ${formatDurationMs(created.timestampMs)} (Offline).`);
    },
    [activeTimestampMs, segments, session]
  );

  const handleDeleteBookmark = useCallback((bookmarkId: string) => {
    deleteBookmark(bookmarkId);
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
  }, []);

  const handleAttachSlide = useCallback(async () => {
    if (!session) return;
    try {
      const picked = await pickSlideDocument();
      if (!picked) return;
      const attached = attachSessionDocument({
        courseId: session.courseId,
        sessionId: session.id,
        docType: "slide",
        filename: picked.filename,
        localUri: picked.localUri,
        contentType: picked.contentType,
        sizeBytes: picked.sizeBytes,
        userId: session.userId,
      });
      setDocuments((prev) => [attached, ...prev]);
      setPendingSyncCount(countPendingSyncItems());
      setShowResourcesDrawer(true);
      setSelectedNotice(`Đã đính kèm "${attached.filename}" vào hàng đợi đồng bộ R2.`);
    } catch (err) {
      setSelectedNotice(err instanceof Error ? err.message : "Không thể chọn file Slide.");
    }
  }, [session]);

  const handleRunSync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await runOfflineSyncQueue({ retryFailed: true });
      reloadSession();
      setSelectedNotice(res.statusMessage);
    } finally {
      setSyncing(false);
    }
  }, [reloadSession]);

  const handleStopAndFinalize = useCallback(async () => {
    const result = await audio.stopRecording();
    reloadSession();
    if (Platform.OS !== "web" && result.uri) {
      setAsrStatusText("Đã lưu file .m4a bền vững & đưa vào hàng đợi đồng bộ.");
    }
  }, [audio, reloadSession]);

  if (!session) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundTitle}>Không tìm thấy buổi học ({sessionId})</Text>
        <Link href="/" asChild>
          <Pressable style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Quay về Danh sách Môn học</Text>
          </Pressable>
        </Link>
      </View>
    );
  }

  const statusMeta = SESSION_STATUS_META[session.status];
  const lang = getLanguageOption(session.languageMode);
  const meterNormalized = Math.min(1, Math.max(0.05, (audio.meteringDb + 60) / 60));

  return (
    <View style={styles.root}>
      {/* Live Session Telemetry Header */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.sessionTitle} numberOfLines={1}>
              {session.title}
            </Text>
            <Text style={styles.asrHint}>{asrStatusText}</Text>
          </View>
          <View style={styles.pillGroup}>
            <SyncStatusBadge
              pendingCount={pendingSyncCount}
              syncing={syncing}
              onPressSync={handleRunSync}
            />
            <StatusPill label={lang.shortLabel} tone="neutral" />
            <StatusPill
              label={
                audio.isRecording
                  ? `● REC ${formatDurationMs(audio.recordingDurationMs)}`
                  : statusMeta.label
              }
              tone={audio.isRecording ? "error" : statusMeta.tone}
            />
          </View>
        </View>

        <View style={styles.telemetryRow}>
          {/* View Mode Toggle: Paragraph vs Sentence */}
          <View style={styles.modeToggle}>
            <Pressable
              style={[styles.modeBtn, viewMode === "paragraph" && styles.modeBtnActive]}
              onPress={() => setViewMode("paragraph")}
            >
              <Text style={[styles.modeBtnText, viewMode === "paragraph" && styles.modeBtnTextActive]}>
                Đoạn văn
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeBtn, viewMode === "sentence" && styles.modeBtnActive]}
              onPress={() => setViewMode("sentence")}
            >
              <Text style={[styles.modeBtnText, viewMode === "sentence" && styles.modeBtnTextActive]}>
                Từng câu
              </Text>
            </Pressable>
          </View>

          {/* Interaction Mode Toggle: Seek vs Inline Edit */}
          <View style={styles.modeToggle}>
            <Pressable
              style={[styles.modeBtn, tapMode === "seek" && styles.modeBtnActive]}
              onPress={() => setTapMode("seek")}
            >
              <Text style={[styles.modeBtnText, tapMode === "seek" && styles.modeBtnTextActive]}>
                Chạm: Nghe lại
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeBtn, tapMode === "edit" && styles.modeBtnEditActive]}
              onPress={() => setTapMode("edit")}
            >
              <Text style={[styles.modeBtnText, tapMode === "edit" && styles.modeBtnEditTextActive]}>
                Chạm: Sửa từ
              </Text>
            </Pressable>
          </View>

          {/* Collapsible Bookmarks / Slides / Glossary Drawer Button */}
          <Pressable
            style={[styles.drawerToggle, showResourcesDrawer && styles.drawerToggleActive]}
            onPress={() => setShowResourcesDrawer((prev) => !prev)}
          >
            <Text style={styles.drawerToggleText}>
              {showResourcesDrawer ? "▲ Ẩn" : "▼"} Bookmark ({bookmarks.length}) · Slide (
              {documents.length})
            </Text>
          </Pressable>

          <Text style={styles.telemetryText}>
            Flush: {formatDurationMs(audio.lastFlushMs)}
          </Text>

          {audio.isRecording && (
            <View style={styles.meterTrack}>
              <View style={[styles.meterFill, { width: `${Math.round(meterNormalized * 100)}%` }]} />
            </View>
          )}
          {selectedNotice && <Text style={styles.seekNotice}>{selectedNotice}</Text>}
        </View>
      </View>

      {/* Collapsible Bookmarks, Slide PDFs & Auto-Learned Glossary */}
      {showResourcesDrawer && (
        <SessionResourcesDrawer
          bookmarks={bookmarks}
          documents={documents}
          glossary={course?.customGlossary ?? []}
          onQuickBookmark={handleQuickBookmark}
          onJumpToTimestamp={(ms) => {
            audio.seekAndPlay(ms);
            setSelectedNotice(`Nhảy tới mốc bookmark ${formatDurationMs(ms)}`);
          }}
          onDeleteBookmark={handleDeleteBookmark}
          onAttachSlide={handleAttachSlide}
        />
      )}

      {/* Interruption / Error Banner (FR-AUDIO-04) */}
      {(audio.interruptionNotice || audio.errorMessage) && (
        <View style={styles.alertBanner}>
          <Text style={styles.alertText}>{audio.errorMessage ?? audio.interruptionNotice}</Text>
          <Pressable onPress={audio.clearInterruptionNotice}>
            <Text style={styles.alertDismiss}>Đóng</Text>
          </Pressable>
        </View>
      )}

      {/* Spotify Lyrics Virtualized List (FlashList) */}
      <SpotifyLyricsList
        segments={segments}
        volatileSegment={volatileSegment}
        activeTimestampMs={activeTimestampMs}
        isLiveRecording={audio.isRecording || simRunning}
        viewMode={viewMode}
        editingTokenId={editingTarget?.token.id ?? null}
        onTapToken={handleTapToken}
        onLongPressToken={handleOpenInlineEdit}
      />

      {/* Non-blocking Inline Token Editor (FR-EDIT-01, FR-EDIT-02) */}
      {editingTarget && (
        <InlineTokenEditor
          segment={editingTarget.segment}
          token={editingTarget.token}
          onSave={handleSaveTokenEdit}
          onCancel={() => setEditingTarget(null)}
        />
      )}

      {/* Bottom Studio Control Dock + One-Tap Quick Bookmarks */}
      <View style={styles.dock}>
        <View style={styles.dockGroup}>
          <Pressable
            style={[styles.secondaryBtn, (!audio.audioUri || audio.isRecording) && styles.disabledBtn]}
            disabled={!audio.audioUri || audio.isRecording}
            onPress={audio.togglePlayback}
          >
            <Text style={styles.secondaryBtnText}>
              {audio.isPlaying ? "⏸" : "▶"} {formatDurationMs(audio.playbackPositionMs)} /{" "}
              {formatDurationMs(audio.playbackDurationMs)}
            </Text>
          </Pressable>

          {/* One-Tap Quick Bookmarks right on the main toolbar (FR-EDIT-03) */}
          <Pressable
            style={styles.bookmarkBtnUnclear}
            onPress={() => handleQuickBookmark("unclear")}
          >
            <Text style={styles.bookmarkBtnUnclearText}>? Chưa rõ</Text>
          </Pressable>
          <Pressable
            style={styles.bookmarkBtnImportant}
            onPress={() => handleQuickBookmark("important")}
          >
            <Text style={styles.bookmarkBtnImportantText}>★ Quan trọng</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={handleAttachSlide}>
            <Text style={styles.secondaryBtnText}>📄 + Slide</Text>
          </Pressable>
        </View>

        <View style={styles.dockGroup}>
          {!audio.isRecording && !audio.isPaused ? (
            <Pressable style={styles.recordBtn} onPress={audio.startRecording}>
              <Text style={styles.recordBtnText}>● Ghi âm (.m4a)</Text>
            </Pressable>
          ) : (
            <>
              <Pressable style={styles.secondaryBtn} onPress={audio.pauseOrResumeRecording}>
                <Text style={styles.secondaryBtnText}>
                  {audio.isPaused ? "▶ Tiếp tục" : "⏸ Tạm dừng"}
                </Text>
              </Pressable>
              <Pressable style={styles.stopBtn} onPress={handleStopAndFinalize}>
                <Text style={styles.stopBtnText}>■ Kết thúc</Text>
              </Pressable>
            </>
          )}

          {Platform.OS !== "web" ? (
            <Pressable
              style={[styles.primaryBtn, asrBusy && styles.disabledBtn]}
              disabled={asrBusy}
              onPress={handleRunLocalWhisperPass1}
            >
              {asrBusy ? (
                <ActivityIndicator color={COLORS.bg} />
              ) : (
                <Text style={styles.primaryBtnText}>Pass 1 Local</Text>
              )}
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.secondaryBtn, simRunning && styles.simActiveBtn]}
            onPress={handleToggleLiveSimulator}
          >
            <Text style={styles.secondaryBtnText}>
              {simRunning ? "■ Dừng Live" : "⚡ Thử Live"}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  notFound: { flex: 1, backgroundColor: COLORS.bg, padding: 24, gap: 16 },
  notFoundTitle: { fontSize: 20, fontWeight: "700", color: COLORS.textPrimary },
  header: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  headerTopRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  sessionTitle: { fontSize: 19, fontWeight: "800", color: COLORS.textPrimary },
  asrHint: { fontSize: 12, color: COLORS.textMuted },
  pillGroup: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  telemetryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: COLORS.bg,
    borderRadius: 9,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  modeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: COLORS.primaryMuted,
  },
  modeBtnEditActive: {
    backgroundColor: COLORS.lockedBg,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textMuted,
  },
  modeBtnTextActive: {
    color: COLORS.textPrimary,
    fontWeight: "700",
  },
  modeBtnEditTextActive: {
    color: COLORS.locked,
    fontWeight: "700",
  },
  drawerToggle: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  drawerToggleActive: {
    borderColor: COLORS.primary,
  },
  drawerToggleText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: "600" },
  telemetryText: {
    fontSize: 12,
    color: COLORS.textSubtle,
    fontVariant: ["tabular-nums"],
  },
  meterTrack: {
    width: 84,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceElevated,
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    backgroundColor: COLORS.recording,
  },
  seekNotice: { fontSize: 12, color: COLORS.primary, fontWeight: "600" },
  alertBanner: {
    marginHorizontal: 20,
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  alertText: { color: "#FDE68A", fontSize: 13, flex: 1 },
  alertDismiss: { color: COLORS.warning, fontWeight: "800", fontSize: 13 },
  dock: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  dockGroup: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  bookmarkBtnUnclear: {
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  bookmarkBtnUnclearText: { color: "#FDE68A", fontWeight: "700", fontSize: 13 },
  bookmarkBtnImportant: {
    backgroundColor: COLORS.primaryMuted,
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  bookmarkBtnImportantText: { color: "#E0F2FE", fontWeight: "700", fontSize: 13 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  primaryBtnText: { color: COLORS.bg, fontWeight: "800", fontSize: 13 },
  recordBtn: {
    backgroundColor: COLORS.recording,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  recordBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  stopBtn: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.recording,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  stopBtnText: { color: "#FCA5A5", fontWeight: "800", fontSize: 13 },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  simActiveBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryMuted,
  },
  secondaryBtnText: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 13 },
  disabledBtn: { opacity: 0.45 },
});

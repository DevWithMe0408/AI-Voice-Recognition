import { Link, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import type {
  LectureSession,
  TimedToken,
  TranscriptSegment,
} from "../../../../packages/shared-schemas/src";
import {
  SIMULATED_LECTURE_LINES,
  buildTimedTokensForSpan,
  transcribeAudioFileLocally,
} from "../../src/asr/whisperEngine";
import { useLectureAudio } from "../../src/audio/useLectureAudio";
import { SpotifyLyricsList } from "../../src/components/SpotifyLyricsList";
import type { TranscriptViewMode } from "../../src/components/transcriptParagraphs";
import { StatusPill } from "../../src/components/StatusPill";
import {
  getCourseById,
  getSessionById,
  listSegmentsBySession,
  upsertSegment,
} from "../../src/db/repository";
import { COLORS } from "../../src/theme/colors";
import {
  SESSION_STATUS_META,
  formatDurationMs,
  generateId,
  getLanguageOption,
} from "../../src/utils/format";

export default function LiveSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = id ?? "demo";

  const [session, setSession] = useState<LectureSession | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [volatileSegment, setVolatileSegment] = useState<TranscriptSegment | null>(null);
  const [asrBusy, setAsrBusy] = useState(false);
  const [asrStatusText, setAsrStatusText] = useState<string>("Pass 1 Local sẵn sàng");
  const [selectedSeekNotice, setSelectedSeekNotice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<TranscriptViewMode>("paragraph");

  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const simStepRef = useRef(0);
  const simCursorMsRef = useRef(0);
  const [simRunning, setSimRunning] = useState(false);

  const reloadSession = useCallback(() => {
    const loaded = getSessionById(sessionId);
    setSession(loaded);
    setSegments(listSegmentsBySession(sessionId));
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

  const handleRunLocalWhisperPass1 = useCallback(async () => {
    if (!session) return;
    if (!audio.audioUri) {
      setAsrStatusText("Chưa có file .m4a cục bộ. Hãy ghi âm trước khi chạy Whisper Local.");
      return;
    }

    setAsrBusy(true);
    setAsrStatusText("Đang chạy Pass 1 Local (Silero VAD + whisper.rn CoreML)...");
    try {
      const course = getCourseById(session.courseId);
      const emitted = await transcribeAudioFileLocally({
        audioUri: audio.audioUri,
        sessionId: session.id,
        languageMode: session.languageMode,
        customGlossary: course?.customGlossary,
        startingSeqIndex: segments.length,
        callbacks: {
          onVolatileSegment: (vol) => setVolatileSegment(vol),
          onCommittedSegment: (committed) => {
            upsertSegment(committed, session.userId);
            setSegments((prev) => [...prev, committed]);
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

      // Add a 4s lecturer pause every 3 sentences to demonstrate automatic paragraph breaks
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
        upsertSegment(committed, session.userId);
        setSegments((prev) => [...prev, committed]);
        setVolatileSegment(null);
      }, 950);
    };

    emitNextSimulatedSentence();
    simTimerRef.current = setInterval(emitNextSimulatedSentence, 2400);
  }, [segments.length, session, simRunning]);

  const handleTapToken = useCallback(
    async (_segment: TranscriptSegment, token: TimedToken) => {
      const label = `${formatDurationMs(token.startMs)} — "${token.text.trim()}"`;
      const played = await audio.seekAndPlay(token.startMs);
      if (played) {
        setSelectedSeekNotice(`Đang phát tại ${label}`);
      } else {
        setSelectedSeekNotice(`Mốc chọn: ${label} (ghi âm hoặc dừng ghi để phát lại audio)`);
      }
    },
    [audio]
  );

  const handleStopAndFinalize = useCallback(async () => {
    const result = await audio.stopRecording();
    reloadSession();
    if (Platform.OS !== "web" && result.uri) {
      setAsrStatusText("Đã lưu file .m4a bền vững. Bấm 'Chạy Pass 1 Local' để nhận diện Offline.");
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
  const activeTimestampMs = audio.isRecording
    ? audio.recordingDurationMs
    : audio.playbackPositionMs;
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
          <Text style={styles.telemetryText}>
            Flush an toàn: {formatDurationMs(audio.lastFlushMs)}
          </Text>
          <Text style={styles.telemetryText}>Câu: {segments.length} · Chạm từ để nghe lại</Text>
          {audio.isRecording && (
            <View style={styles.meterTrack}>
              <View style={[styles.meterFill, { width: `${Math.round(meterNormalized * 100)}%` }]} />
            </View>
          )}
          {selectedSeekNotice && <Text style={styles.seekNotice}>{selectedSeekNotice}</Text>}
        </View>
      </View>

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
        onTapToken={handleTapToken}
      />

      {/* Bottom Studio Control Dock */}
      <View style={styles.dock}>
        <View style={styles.dockGroup}>
          <Pressable
            style={[styles.secondaryBtn, (!audio.audioUri || audio.isRecording) && styles.disabledBtn]}
            disabled={!audio.audioUri || audio.isRecording}
            onPress={audio.togglePlayback}
          >
            <Text style={styles.secondaryBtnText}>
              {audio.isPlaying ? "⏸ Tạm dừng nghe" : "▶ Phát lại"}{" "}
              {formatDurationMs(audio.playbackPositionMs)} /{" "}
              {formatDurationMs(audio.playbackDurationMs)}
            </Text>
          </Pressable>
        </View>

        <View style={styles.dockGroup}>
          {!audio.isRecording && !audio.isPaused ? (
            <Pressable style={styles.recordBtn} onPress={audio.startRecording}>
              <Text style={styles.recordBtnText}>● Ghi âm nền (.m4a)</Text>
            </Pressable>
          ) : (
            <>
              <Pressable style={styles.secondaryBtn} onPress={audio.pauseOrResumeRecording}>
                <Text style={styles.secondaryBtnText}>
                  {audio.isPaused ? "▶ Tiếp tục ghi" : "⏸ Tạm dừng"}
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
                <Text style={styles.primaryBtnText}>Chạy Pass 1 Local</Text>
              )}
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.secondaryBtn, simRunning && styles.simActiveBtn]}
            onPress={handleToggleLiveSimulator}
          >
            <Text style={styles.secondaryBtnText}>
              {simRunning ? "■ Dừng mô phỏng Live" : "⚡ Thử Live Lyrics"}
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
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  sessionTitle: { fontSize: 19, fontWeight: "800", color: COLORS.textPrimary },
  asrHint: { fontSize: 12, color: COLORS.textMuted },
  pillGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  telemetryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 14,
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
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: COLORS.primaryMuted,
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
  telemetryText: {
    fontSize: 12,
    color: COLORS.textSubtle,
    fontVariant: ["tabular-nums"],
  },
  meterTrack: {
    width: 96,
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
    paddingVertical: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  dockGroup: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  primaryBtnText: { color: COLORS.bg, fontWeight: "800", fontSize: 14 },
  recordBtn: {
    backgroundColor: COLORS.recording,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  recordBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  stopBtn: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.recording,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  stopBtnText: { color: "#FCA5A5", fontWeight: "800", fontSize: 14 },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 14,
    paddingVertical: 12,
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

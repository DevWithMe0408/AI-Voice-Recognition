import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import type {
  Course,
  LanguageMode,
  LectureSession,
} from "../../../packages/shared-schemas/src";
import { StatusPill } from "../src/components/StatusPill";
import { SyncStatusBadge } from "../src/components/SyncStatusBadge";
import {
  countPendingSyncItems,
  createCourse,
  createSession,
  findInterruptedRecordingSessions,
  listCourses,
  listSessionsByCourse,
  seedStarterCourseIfEmpty,
} from "../src/db/repository";
import { runOfflineSyncQueue } from "../src/services/syncEngine";
import { COLORS } from "../src/theme/colors";
import {
  LANGUAGE_MODE_OPTIONS,
  SESSION_STATUS_META,
  formatDurationMs,
  getLanguageOption,
} from "../src/utils/format";

export default function HomeCoursesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWideLayout = width >= 860;

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedTerm, setSelectedTerm] = useState<string>("ALL");
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<LectureSession[]>([]);
  const [interruptedSessions, setInterruptedSessions] = useState<LectureSession[]>([]);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [termName, setTermName] = useState("HK1 2026-2027");
  const [courseName, setCourseName] = useState("");
  const [languageMode, setLanguageMode] = useState<LanguageMode>("vi_en");
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const reloadData = useCallback(() => {
    const loadedCourses = seedStarterCourseIfEmpty();
    setCourses(loadedCourses);
    setInterruptedSessions(findInterruptedRecordingSessions());
    setPendingSyncCount(countPendingSyncItems());

    const activeId =
      selectedCourseId && loadedCourses.some((c) => c.id === selectedCourseId)
        ? selectedCourseId
        : (loadedCourses[0]?.id ?? null);
    setSelectedCourseId(activeId);
    setSessions(activeId ? listSessionsByCourse(activeId) : []);
  }, [selectedCourseId]);

  async function handleRunSync() {
    setSyncing(true);
    try {
      const res = await runOfflineSyncQueue({ retryFailed: true });
      setSyncNotice(res.statusMessage);
      setPendingSyncCount(res.remainingPending);
    } finally {
      setSyncing(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      reloadData();
    }, [reloadData])
  );

  const terms = useMemo(() => {
    const unique = Array.from(new Set(courses.map((c) => c.termName)));
    return ["ALL", ...unique];
  }, [courses]);

  const filteredCourses = useMemo(() => {
    if (selectedTerm === "ALL") return courses;
    return courses.filter((c) => c.termName === selectedTerm);
  }, [courses, selectedTerm]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  function handleSelectCourse(course: Course) {
    setSelectedCourseId(course.id);
    setSessions(listSessionsByCourse(course.id));
    if (!isWideLayout) {
      router.push(`/course/${course.id}`);
    }
  }

  function handleCreateCourse() {
    if (!courseName.trim() || !termName.trim()) return;
    const created = createCourse({
      termName,
      name: courseName,
      defaultLanguageMode: languageMode,
    });
    setCourseName("");
    setShowCreateForm(false);
    const updated = listCourses();
    setCourses(updated);
    setSelectedCourseId(created.id);
    setSessions([]);
  }

  function handleStartNewSession(course: Course) {
    const now = new Date();
    const defaultTitle = `Buổi học ${String(now.getDate()).padStart(2, "0")}/${String(
      now.getMonth() + 1
    ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
    const created = createSession({
      courseId: course.id,
      title: newSessionTitle.trim() || defaultTitle,
      languageMode: course.defaultLanguageMode,
      status: "pass1_done",
    });
    setNewSessionTitle("");
    setSessions(listSessionsByCourse(course.id));
    router.push(`/session/${created.id}`);
  }

  return (
    <View style={styles.root}>
      {/* Top Action Bar */}
      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Text style={styles.brandTitle}>Học kỳ & Môn học</Text>
          <StatusPill label="Offline-First SQLite" tone="success" />
        </View>
        <View style={styles.topBarRight}>
          <SyncStatusBadge
            pendingCount={pendingSyncCount}
            syncing={syncing}
            onPressSync={handleRunSync}
          />
          <Link href="/models" asChild>
            <Pressable style={styles.navChip}>
              <Text style={styles.navChipText}>Mô hình Local</Text>
            </Pressable>
          </Link>
          <Link href="/diagnostics" asChild>
            <Pressable style={styles.navChip}>
              <Text style={styles.navChipText}>Cloud / API</Text>
            </Pressable>
          </Link>
          <Pressable
            style={styles.primaryButton}
            onPress={() => setShowCreateForm((prev) => !prev)}
          >
            <Text style={styles.primaryButtonText}>
              {showCreateForm ? "Đóng form" : "+ Thêm môn học"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Sync Status Notice */}
      {syncNotice && (
        <View style={styles.syncNoticeBar}>
          <Text style={styles.syncNoticeText}>{syncNotice}</Text>
          <Pressable onPress={() => setSyncNotice(null)}>
            <Text style={styles.syncNoticeClose}>Đóng</Text>
          </Pressable>
        </View>
      )}

      {/* Crash Recovery Banner (FR-AUDIO-03) */}
      {interruptedSessions.length > 0 && (
        <View style={styles.recoveryBanner}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.recoveryTitle}>
              Phát hiện {interruptedSessions.length} buổi học đang ghi âm dở trước đó
            </Text>
            <Text style={styles.recoveryText}>
              {interruptedSessions[0].title} — đã lưu an toàn tới{" "}
              {formatDurationMs(interruptedSessions[0].durationMs)}.
            </Text>
          </View>
          <Pressable
            style={styles.recoveryButton}
            onPress={() => router.push(`/session/${interruptedSessions[0].id}`)}
          >
            <Text style={styles.recoveryButtonText}>Khôi phục ngay</Text>
          </Pressable>
        </View>
      )}

      {/* Create Course Form */}
      {showCreateForm && (
        <View style={styles.createCard}>
          <Text style={styles.sectionTitle}>Tạo môn học mới</Text>
          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Học kỳ (VD: HK1 2026-2027)"
              placeholderTextColor={COLORS.textSubtle}
              value={termName}
              onChangeText={setTermName}
            />
            <TextInput
              style={[styles.input, { flex: 2 }]}
              placeholder="Tên môn học (VD: Cấu trúc dữ liệu & Giải thuật)"
              placeholderTextColor={COLORS.textSubtle}
              value={courseName}
              onChangeText={setCourseName}
            />
          </View>
          <Text style={styles.fieldLabel}>Ngôn ngữ mặc định của môn học:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {LANGUAGE_MODE_OPTIONS.map((opt) => {
              const selected = opt.value === languageMode;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.choiceChip, selected && styles.choiceChipSelected]}
                  onPress={() => setLanguageMode(opt.value)}
                >
                  <Text style={[styles.choiceChipText, selected && styles.choiceChipTextSelected]}>
                    {opt.shortLabel} · {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable style={styles.primaryButton} onPress={handleCreateCourse}>
            <Text style={styles.primaryButtonText}>Lưu môn học</Text>
          </Pressable>
        </View>
      )}

      {/* Term Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.termBar}
        contentContainerStyle={styles.chipRow}
      >
        {terms.map((term) => {
          const active = term === selectedTerm;
          return (
            <Pressable
              key={term}
              style={[styles.choiceChip, active && styles.choiceChipSelected]}
              onPress={() => setSelectedTerm(term)}
            >
              <Text style={[styles.choiceChipText, active && styles.choiceChipTextSelected]}>
                {term === "ALL" ? "Tất cả học kỳ" : term}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Responsive Master-Detail Body */}
      <View style={[styles.body, isWideLayout && styles.bodyWide]}>
        {/* Left / Main Column: Course List */}
        <ScrollView
          style={[styles.courseListPane, isWideLayout && styles.courseListPaneWide]}
          contentContainerStyle={styles.paneContent}
        >
          {filteredCourses.map((course) => {
            const isSelected = isWideLayout && course.id === selectedCourseId;
            const lang = getLanguageOption(course.defaultLanguageMode);
            return (
              <Pressable
                key={course.id}
                style={[styles.courseCard, isSelected && styles.courseCardSelected]}
                onPress={() => handleSelectCourse(course)}
              >
                <View style={styles.courseCardHeader}>
                  <Text style={styles.courseTerm}>{course.termName}</Text>
                  <StatusPill label={lang.shortLabel} tone="neutral" />
                </View>
                <Text style={styles.courseName}>{course.name}</Text>
                <Text style={styles.courseLangDesc}>{lang.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Right Detail Pane on iPad Landscape (>= 860px) */}
        {isWideLayout && (
          <ScrollView style={styles.detailPane} contentContainerStyle={styles.paneContent}>
            {selectedCourse ? (
              <>
                <View style={styles.detailHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.courseTerm}>{selectedCourse.termName}</Text>
                    <Text style={styles.detailTitle}>{selectedCourse.name}</Text>
                  </View>
                  <StatusPill
                    label={getLanguageOption(selectedCourse.defaultLanguageMode).label}
                    tone="neutral"
                  />
                </View>

                {selectedCourse.customGlossary.length > 0 && (
                  <View style={styles.glossaryRow}>
                    <Text style={styles.glossaryLabel}>Từ điển tự học:</Text>
                    {selectedCourse.customGlossary.slice(0, 10).map((term) => (
                      <View key={term} style={styles.glossaryChip}>
                        <Text style={styles.glossaryChipText}>{term}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.newSessionBar}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Tên buổi học mới (để trống để tự đặt theo ngày giờ)"
                    placeholderTextColor={COLORS.textSubtle}
                    value={newSessionTitle}
                    onChangeText={setNewSessionTitle}
                  />
                  <Pressable
                    style={styles.recordCta}
                    onPress={() => handleStartNewSession(selectedCourse)}
                  >
                    <Text style={styles.recordCtaText}>● Bắt đầu buổi học</Text>
                  </Pressable>
                </View>

                <Text style={styles.sectionTitle}>Danh sách buổi học ({sessions.length})</Text>
                {sessions.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyText}>
                      Chưa có buổi học nào cho môn này. Bấm &quot;Bắt đầu buổi học&quot; để ghi âm
                      và chạy chữ trực tiếp.
                    </Text>
                  </View>
                ) : (
                  sessions.map((session) => {
                    const statusMeta = SESSION_STATUS_META[session.status];
                    return (
                      <Pressable
                        key={session.id}
                        style={styles.sessionCard}
                        onPress={() => router.push(`/session/${session.id}`)}
                      >
                        <View style={styles.sessionCardTop}>
                          <Text style={styles.sessionTitle}>{session.title}</Text>
                          <StatusPill label={statusMeta.label} tone={statusMeta.tone} />
                        </View>
                        <View style={styles.sessionMetaRow}>
                          <Text style={styles.sessionMeta}>
                            Thời lượng: {formatDurationMs(session.durationMs)}
                          </Text>
                          <Text style={styles.sessionMeta}>
                            Ngôn ngữ: {getLanguageOption(session.languageMode).shortLabel}
                          </Text>
                          <Text style={styles.sessionMeta}>
                            {new Date(session.recordedAt).toLocaleString()}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </>
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>Chọn hoặc tạo một môn học để bắt đầu.</Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  topBarLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  topBarRight: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  brandTitle: { fontSize: 22, fontWeight: "800", color: COLORS.textPrimary },
  navChip: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  navChipText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: "600" },
  primaryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  primaryButtonText: { color: COLORS.bg, fontWeight: "800", fontSize: 14 },
  syncNoticeBar: {
    marginHorizontal: 20,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryMuted,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  syncNoticeText: { color: COLORS.textSecondary, fontSize: 13, flex: 1 },
  syncNoticeClose: { color: COLORS.primary, fontSize: 12, fontWeight: "700" },
  glossaryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  glossaryLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: "700" },
  glossaryChip: {
    backgroundColor: COLORS.lockedBg,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  glossaryChipText: { color: COLORS.locked, fontSize: 12, fontWeight: "700" },
  recoveryBanner: {
    marginHorizontal: 20,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  recoveryTitle: { color: "#FDE68A", fontWeight: "700", fontSize: 14 },
  recoveryText: { color: "#FEF3C7", fontSize: 13 },
  recoveryButton: {
    backgroundColor: COLORS.warning,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  recoveryButtonText: { color: COLORS.bg, fontWeight: "800", fontSize: 13 },
  createCard: {
    marginHorizontal: 20,
    marginTop: 12,
    padding: 16,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    gap: 10,
  },
  formRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: COLORS.textPrimary,
    fontSize: 14,
    minWidth: 180,
  },
  fieldLabel: { fontSize: 13, color: COLORS.textMuted, fontWeight: "600" },
  termBar: { maxHeight: 54, paddingHorizontal: 20, marginTop: 10 },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  choiceChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  choiceChipSelected: {
    backgroundColor: COLORS.primaryMuted,
    borderColor: COLORS.primary,
  },
  choiceChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: "600" },
  choiceChipTextSelected: { color: COLORS.textPrimary },
  body: { flex: 1 },
  bodyWide: { flexDirection: "row" },
  courseListPane: { flex: 1 },
  courseListPaneWide: {
    maxWidth: 360,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
  },
  detailPane: { flex: 1 },
  paneContent: { padding: 20, gap: 12 },
  courseCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  courseCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: "#132238",
  },
  courseCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  courseTerm: { fontSize: 12, fontWeight: "700", color: COLORS.primary },
  courseName: { fontSize: 17, fontWeight: "700", color: COLORS.textPrimary },
  courseLangDesc: { fontSize: 13, color: COLORS.textMuted },
  detailHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  detailTitle: { fontSize: 24, fontWeight: "800", color: COLORS.textPrimary },
  newSessionBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    backgroundColor: COLORS.surface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  recordCta: {
    backgroundColor: COLORS.recording,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    justifyContent: "center",
  },
  recordCtaText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary, marginTop: 4 },
  sessionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  sessionCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  sessionTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary, flex: 1 },
  sessionMetaRow: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  sessionMeta: { fontSize: 12, color: COLORS.textMuted },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyText: { color: COLORS.textMuted, fontSize: 14, lineHeight: 20 },
});

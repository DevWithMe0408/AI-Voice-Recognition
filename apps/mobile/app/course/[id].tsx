import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import type { Course, LectureSession } from "../../../../packages/shared-schemas/src";
import { StatusPill } from "../../src/components/StatusPill";
import { createSession, getCourseById, listSessionsByCourse } from "../../src/db/repository";
import { COLORS } from "../../src/theme/colors";
import {
  SESSION_STATUS_META,
  formatDurationMs,
  getLanguageOption,
} from "../../src/utils/format";

export default function CourseDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [course, setCourse] = useState<Course | null>(null);
  const [sessions, setSessions] = useState<LectureSession[]>([]);
  const [sessionTitle, setSessionTitle] = useState("");

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      setCourse(getCourseById(id));
      setSessions(listSessionsByCourse(id));
    }, [id])
  );

  if (!course) {
    return (
      <View style={styles.emptyRoot}>
        <Text style={styles.title}>Không tìm thấy môn học</Text>
      </View>
    );
  }

  function handleCreateSession() {
    if (!course) return;
    const now = new Date();
    const fallbackTitle = `Buổi học ${String(now.getDate()).padStart(2, "0")}/${String(
      now.getMonth() + 1
    ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
    const created = createSession({
      courseId: course.id,
      title: sessionTitle.trim() || fallbackTitle,
      languageMode: course.defaultLanguageMode,
      status: "pass1_done",
    });
    setSessionTitle("");
    router.push(`/session/${created.id}`);
  }

  const lang = getLanguageOption(course.defaultLanguageMode);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.term}>{course.termName}</Text>
        <Text style={styles.title}>{course.name}</Text>
        <StatusPill label={`${lang.shortLabel} · ${lang.label}`} tone="neutral" />
      </View>

      <View style={styles.createCard}>
        <TextInput
          style={styles.input}
          placeholder="Tên buổi học mới (tuỳ chọn)"
          placeholderTextColor={COLORS.textSubtle}
          value={sessionTitle}
          onChangeText={setSessionTitle}
        />
        <Pressable style={styles.recordBtn} onPress={handleCreateSession}>
          <Text style={styles.recordBtnText}>● Bắt đầu buổi học mới</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Danh sách buổi học ({sessions.length})</Text>
      {sessions.map((session) => {
        const meta = SESSION_STATUS_META[session.status];
        return (
          <Pressable
            key={session.id}
            style={styles.sessionCard}
            onPress={() => router.push(`/session/${session.id}`)}
          >
            <View style={styles.sessionTop}>
              <Text style={styles.sessionTitle}>{session.title}</Text>
              <StatusPill label={meta.label} tone={meta.tone} />
            </View>
            <Text style={styles.meta}>
              Thời lượng: {formatDurationMs(session.durationMs)} ·{" "}
              {new Date(session.recordedAt).toLocaleString()}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  emptyRoot: { flex: 1, backgroundColor: COLORS.bg, padding: 24 },
  content: { padding: 20, gap: 14, maxWidth: 860, width: "100%", alignSelf: "center" },
  header: { gap: 6 },
  term: { fontSize: 13, fontWeight: "700", color: COLORS.primary },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.textPrimary },
  createCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  recordBtn: {
    backgroundColor: COLORS.recording,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  recordBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary },
  sessionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  sessionTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  sessionTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary, flex: 1 },
  meta: { fontSize: 12, color: COLORS.textMuted },
});

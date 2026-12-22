import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { BookmarkTag, SessionBookmark } from "../../../../packages/shared-schemas/src";
import type { LocalCourseDocument } from "../db/repository";
import { COLORS } from "../theme/colors";
import { formatDurationMs } from "../utils/format";

export interface SessionResourcesDrawerProps {
  bookmarks: SessionBookmark[];
  documents: LocalCourseDocument[];
  glossary: string[];
  onQuickBookmark: (tag: BookmarkTag) => void;
  onJumpToTimestamp: (ms: number) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onAttachSlide: () => void;
}

const TAG_META: Record<BookmarkTag, { label: string; color: string; bg: string }> = {
  unclear: { label: "? Chưa rõ", color: "#FDE68A", bg: "#451A03" },
  important: { label: "★ Quan trọng", color: "#7DD3FC", bg: "#0C4A6E" },
  exam: { label: "⚡ Lưu ý thi", color: "#FCA5A5", bg: "#450A0A" },
};

export function SessionResourcesDrawer({
  bookmarks,
  documents,
  glossary,
  onQuickBookmark,
  onJumpToTimestamp,
  onDeleteBookmark,
  onAttachSlide,
}: SessionResourcesDrawerProps) {
  return (
    <View style={styles.drawer}>
      {/* One-Tap Quick Bookmarks (FR-EDIT-03) */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Đánh dấu nhanh 1 chạm ({bookmarks.length})</Text>
          <View style={styles.quickRow}>
            {(["unclear", "important", "exam"] as const).map((tag) => (
              <Pressable
                key={tag}
                style={[styles.quickBtn, { backgroundColor: TAG_META[tag].bg }]}
                onPress={() => onQuickBookmark(tag)}
              >
                <Text style={[styles.quickBtnText, { color: TAG_META[tag].color }]}>
                  + {TAG_META[tag].label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {bookmarks.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {bookmarks.map((bm) => {
              const meta = TAG_META[bm.tag];
              return (
                <View key={bm.id} style={[styles.bookmarkChip, { backgroundColor: meta.bg }]}>
                  <Pressable onPress={() => onJumpToTimestamp(bm.timestampMs)} style={styles.bookmarkTap}>
                    <Text style={[styles.bookmarkTime, { color: meta.color }]}>
                      {formatDurationMs(bm.timestampMs)}
                    </Text>
                    <Text style={[styles.bookmarkLabel, { color: meta.color }]}>
                      {bm.note || meta.label}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => onDeleteBookmark(bm.id)} hitSlop={8}>
                    <Text style={styles.deleteX}>×</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Slide PDFs & Auto-Learned Glossary (FR-COURSE-03 & FR-EDIT-04) */}
      <View style={styles.bottomSplit}>
        <View style={styles.halfBlock}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Slide đính kèm ({documents.length})</Text>
            <Pressable style={styles.attachBtn} onPress={onAttachSlide}>
              <Text style={styles.attachBtnText}>+ Đính kèm Slide PDF</Text>
            </Pressable>
          </View>
          {documents.length === 0 ? (
            <Text style={styles.emptyHint}>
              Đính kèm Slide PDF trước, trong hoặc sau giờ học để mồi thuật ngữ cho Pass 2 & AI tổng
              hợp.
            </Text>
          ) : (
            <View style={styles.docList}>
              {documents.map((doc) => (
                <View key={doc.id} style={styles.docRow}>
                  <Text style={styles.docName} numberOfLines={1}>
                    📄 {doc.filename}
                  </Text>
                  <Text style={styles.docState}>
                    {doc.r2Key ? "Đã lên R2" : "Chờ đồng bộ R2"}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.halfBlock}>
          <Text style={styles.sectionTitle}>Từ điển môn tự học ({glossary.length})</Text>
          {glossary.length === 0 ? (
            <Text style={styles.emptyHint}>
              Khi bạn sửa một thuật ngữ (VD: dijkstra → Dijkstra), từ sẽ tự lưu vào đây.
            </Text>
          ) : (
            <View style={styles.glossaryWrap}>
              {glossary.slice(0, 14).map((term) => (
                <View key={term} style={styles.glossaryChip}>
                  <Text style={styles.glossaryText}>{term}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 12,
  },
  section: { gap: 8 },
  sectionHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: { fontSize: 12, fontWeight: "700", color: COLORS.textMuted },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  quickBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  quickBtnText: { fontSize: 12, fontWeight: "700" },
  chipRow: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  bookmarkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  bookmarkTap: { flexDirection: "row", alignItems: "center", gap: 6 },
  bookmarkTime: { fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  bookmarkLabel: { fontSize: 12, fontWeight: "600" },
  deleteX: { color: COLORS.textMuted, fontSize: 15, fontWeight: "700", paddingHorizontal: 2 },
  bottomSplit: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  halfBlock: {
    flex: 1,
    minWidth: 260,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  attachBtn: {
    backgroundColor: COLORS.primaryMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  attachBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: "700" },
  emptyHint: { fontSize: 12, color: COLORS.textSubtle, lineHeight: 17 },
  docList: { gap: 4 },
  docRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  docName: { color: COLORS.textPrimary, fontSize: 12, fontWeight: "600", flex: 1 },
  docState: { color: COLORS.warning, fontSize: 11, fontWeight: "700" },
  glossaryWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  glossaryChip: {
    backgroundColor: COLORS.lockedBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  glossaryText: { color: COLORS.locked, fontSize: 12, fontWeight: "700" },
});

import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { TimedToken, TranscriptSegment } from "../../../../packages/shared-schemas/src";
import { COLORS } from "../theme/colors";
import { formatDurationMs } from "../utils/format";

export interface InlineTokenEditorProps {
  segment: TranscriptSegment;
  token: TimedToken;
  onSave: (newText: string) => void;
  onCancel: () => void;
}

/**
 * Non-blocking docked inline editor (FR-EDIT-01, FR-EDIT-02, FR-EDIT-04).
 * Lets students fix misrecognized terms while live recording continues uninterrupted below.
 */
export function InlineTokenEditor({ segment, token, onSave, onCancel }: InlineTokenEditorProps) {
  const [value, setValue] = useState(token.text.trim());

  useEffect(() => {
    setValue(token.text.trim());
  }, [token.id, token.text]);

  function handleSubmit() {
    if (!value.trim()) return;
    onSave(value.trim());
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          Sửa từ tại {formatDurationMs(token.startMs)} (khóa USER_LOCKED)
        </Text>
        <Text style={styles.meta}>
          Gốc: &quot;{token.text.trim()}&quot; · Đoạn #{segment.seqIndex + 1}
        </Text>
      </View>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={setValue}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          placeholder="Nhập từ đúng (tự chuẩn hóa NFC & thêm vào từ điển môn)..."
          placeholderTextColor={COLORS.textSubtle}
        />
        <Pressable style={styles.saveBtn} onPress={handleSubmit}>
          <Text style={styles.saveBtnText}>Lưu & Khóa</Text>
        </Pressable>
        <Pressable style={styles.cancelBtn} onPress={onCancel}>
          <Text style={styles.cancelBtnText}>Hủy</Text>
        </Pressable>
      </View>

      <Text style={styles.hint}>
        Từ đã lưu sẽ mang cờ USER_LOCKED (Pass 2 không bao giờ ghi đè) và tự động bổ sung vào Từ
        điển môn học.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#0B1D2C",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.locked,
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 8,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: {
    color: COLORS.locked,
    fontSize: 13,
    fontWeight: "800",
  },
  meta: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.locked,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: "600",
  },
  saveBtn: {
    backgroundColor: COLORS.locked,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  saveBtnText: {
    color: COLORS.bg,
    fontWeight: "800",
    fontSize: 14,
  },
  cancelBtn: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
  cancelBtnText: {
    color: COLORS.textPrimary,
    fontWeight: "600",
    fontSize: 14,
  },
  hint: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
});

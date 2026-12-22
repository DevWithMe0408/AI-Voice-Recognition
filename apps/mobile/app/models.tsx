import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { LocalModelId } from "../src/asr/config";
import {
  deleteLocalModel,
  downloadLocalModel,
  listInstalledModels,
  type InstalledModelStatus,
} from "../src/asr/modelManager";
import { StatusPill } from "../src/components/StatusPill";
import { COLORS } from "../src/theme/colors";

export default function LocalModelsScreen() {
  const [models, setModels] = useState<InstalledModelStatus[]>([]);
  const [downloadingId, setDownloadingId] = useState<LocalModelId | null>(null);
  const [progressMap, setProgressMap] = useState<Partial<Record<LocalModelId, number>>>({});
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setModels(listInstalledModels());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function handleDownload(id: LocalModelId) {
    setMessage(null);
    setDownloadingId(id);
    setProgressMap((prev) => ({ ...prev, [id]: 0 }));
    try {
      await downloadLocalModel(id, (p) => {
        setProgressMap((prev) => ({ ...prev, [id]: p }));
      });
      setMessage(`Đã tải xong mô hình ${id} vào bộ nhớ iPad.`);
      refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Tải mô hình thất bại.");
    } finally {
      setDownloadingId(null);
    }
  }

  function handleDelete(id: LocalModelId) {
    deleteLocalModel(id);
    setMessage(`Đã xóa mô hình ${id} khỏi bộ nhớ cục bộ.`);
    refresh();
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <Text style={styles.title}>Mô hình AI Cục bộ (Pass 1 Offline)</Text>
        <Text style={styles.subtitle}>
          Các file trọng số Whisper & Silero VAD được tải theo nhu cầu vào bộ nhớ trong của iPad
          (không nhồi vào file .ipa) để nhận diện giọng nói miễn phí và chạy trên Apple Neural
          Engine (CoreML).
        </Text>
        {Platform.OS === "web" && (
          <StatusPill
            label="Đang chạy bản Web: tải mô hình chỉ khả dụng trên iPadOS/iOS thật"
            tone="warning"
          />
        )}
        {message && <Text style={styles.notice}>{message}</Text>}
      </View>

      {models.map(({ spec, installed, sizeBytes }) => {
        const isDownloading = downloadingId === spec.id;
        const pct = Math.round((progressMap[spec.id] ?? 0) * 100);
        const sizeLabel =
          installed && sizeBytes > 0
            ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
            : `~${spec.approxSizeMb} MB`;

        return (
          <View key={spec.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.modelTitle}>{spec.label}</Text>
              <StatusPill
                label={installed ? "Đã cài đặt" : "Chưa tải"}
                tone={installed ? "success" : "neutral"}
              />
            </View>
            <Text style={styles.desc}>{spec.recommendedFor}</Text>
            <Text style={styles.meta}>
              File: {spec.filename} · Dung lượng: {sizeLabel}
            </Text>

            {isDownloading && (
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
            )}

            <View style={styles.actions}>
              {!installed ? (
                <Pressable
                  style={[
                    styles.primaryBtn,
                    (isDownloading || Platform.OS === "web") && styles.disabledBtn,
                  ]}
                  disabled={isDownloading || Platform.OS === "web"}
                  onPress={() => handleDownload(spec.id)}
                >
                  <Text style={styles.primaryBtnText}>
                    {isDownloading ? `Đang tải ${pct}%...` : "Tải về iPad"}
                  </Text>
                </Pressable>
              ) : (
                <Pressable style={styles.dangerBtn} onPress={() => handleDelete(spec.id)}>
                  <Text style={styles.dangerBtnText}>Xóa giải phóng dung lượng</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 20, gap: 14, maxWidth: 860, width: "100%", alignSelf: "center" },
  intro: { gap: 8 },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.textPrimary },
  subtitle: { fontSize: 14, color: COLORS.textMuted, lineHeight: 21 },
  notice: { fontSize: 13, color: COLORS.primary, fontWeight: "600" },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  modelTitle: { fontSize: 17, fontWeight: "700", color: COLORS.textPrimary, flex: 1 },
  desc: { fontSize: 14, color: COLORS.textSecondary, lineHeight: 20 },
  meta: { fontSize: 12, color: COLORS.textSubtle },
  progressTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 999,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: COLORS.primary },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  primaryBtnText: { color: COLORS.bg, fontWeight: "800", fontSize: 14 },
  dangerBtn: {
    backgroundColor: COLORS.recordingBg,
    borderWidth: 1,
    borderColor: COLORS.recording,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  dangerBtnText: { color: "#FCA5A5", fontWeight: "700", fontSize: 13 },
  disabledBtn: { opacity: 0.45 },
});

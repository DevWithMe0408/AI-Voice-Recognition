import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { COLORS } from "../theme/colors";

export interface SyncStatusBadgeProps {
  pendingCount: number;
  syncing: boolean;
  onPressSync: () => void;
}

export function SyncStatusBadge({ pendingCount, syncing, onPressSync }: SyncStatusBadgeProps) {
  const hasPending = pendingCount > 0;
  return (
    <Pressable
      style={[styles.button, hasPending ? styles.buttonPending : styles.buttonSynced]}
      onPress={onPressSync}
      disabled={syncing}
    >
      {syncing ? (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.textPending}>Đang đồng bộ...</Text>
        </View>
      ) : (
        <Text style={hasPending ? styles.textPending : styles.textSynced}>
          {hasPending ? `↻ Đồng bộ (${pendingCount} chờ)` : "✓ Đã đồng bộ"}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  buttonPending: {
    backgroundColor: COLORS.warningBg,
    borderColor: COLORS.warning,
  },
  buttonSynced: {
    backgroundColor: COLORS.lockedBg,
    borderColor: COLORS.locked,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  textPending: { color: "#FDE68A", fontSize: 12, fontWeight: "700" },
  textSynced: { color: COLORS.locked, fontSize: 12, fontWeight: "700" },
});

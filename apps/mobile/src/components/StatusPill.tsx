import { StyleSheet, Text, View } from "react-native";

export type PillTone = "neutral" | "success" | "warning" | "error";

interface StatusPillProps {
  label: string;
  tone?: PillTone;
}

const TONE_STYLES: Record<PillTone, { bg: string; fg: string }> = {
  neutral: { bg: "#1E293B", fg: "#CBD5E1" },
  success: { bg: "#064E3B", fg: "#6EE7B7" },
  warning: { bg: "#78350F", fg: "#FDE68A" },
  error: { bg: "#7F1D1D", fg: "#FCA5A5" },
};

export function StatusPill({ label, tone = "neutral" }: StatusPillProps) {
  const palette = TONE_STYLES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
  },
});

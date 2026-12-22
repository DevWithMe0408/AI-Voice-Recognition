import { useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

export default function LiveSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Lecture Session: {id}</Text>
      <Text style={styles.body}>
        Scheduled for Phase 1 (FR-AUDIO, FR-LIVE): crash-safe background .m4a recording, Silero VAD
        + whisper.rn CoreML Pass 1, FlashList Spotify Lyrics UI, Smart Auto-Scroll Lock, and
        Tap-to-Seek playback.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020617", padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: "700", color: "#F8FAFC" },
  body: { fontSize: 15, color: "#94A3B8", lineHeight: 22 },
});

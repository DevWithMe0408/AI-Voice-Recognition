import { StyleSheet, Text, View } from "react-native";

export default function CoursesScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Courses & Semesters</Text>
      <Text style={styles.body}>
        Scheduled for Phase 1 (FR-COURSE-01, FR-COURSE-02): organize terms, courses, default
        language modes (vi/en/fr/vi_en/vi_fr), and offline SQLite persistence via Drizzle ORM.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020617", padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: "700", color: "#F8FAFC" },
  body: { fontSize: 15, color: "#94A3B8", lineHeight: 22 },
});

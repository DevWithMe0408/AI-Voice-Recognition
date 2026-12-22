import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { initializeLocalDatabase } from "../src/db/client";
import { COLORS } from "../src/theme/colors";

export default function RootLayout() {
  useEffect(() => {
    initializeLocalDatabase();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: COLORS.surface },
          headerTintColor: COLORS.textPrimary,
          headerTitleStyle: { fontWeight: "700" },
          contentStyle: { backgroundColor: COLORS.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: "LectureSync AI" }} />
        <Stack.Screen name="course/[id]" options={{ title: "Chi tiết Môn học" }} />
        <Stack.Screen name="session/[id]" options={{ title: "Buổi học Trực tiếp" }} />
        <Stack.Screen name="models" options={{ title: "Mô hình AI Cục bộ (Pass 1)" }} />
        <Stack.Screen name="diagnostics" options={{ title: "Kết nối Cloud & Chẩn đoán" }} />
      </Stack>
    </SafeAreaProvider>
  );
}

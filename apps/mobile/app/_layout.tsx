import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { initializeLocalDatabase } from "../src/db/client";

export default function RootLayout() {
  useEffect(() => {
    initializeLocalDatabase();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#0F172A" },
          headerTintColor: "#F8FAFC",
          headerTitleStyle: { fontWeight: "700" },
        }}
      >
        <Stack.Screen name="index" options={{ title: "LectureSync AI — Phase 0" }} />
        <Stack.Screen name="courses" options={{ title: "Courses & Semesters" }} />
        <Stack.Screen name="session/[id]" options={{ title: "Live Lecture Session" }} />
      </Stack>
    </SafeAreaProvider>
  );
}

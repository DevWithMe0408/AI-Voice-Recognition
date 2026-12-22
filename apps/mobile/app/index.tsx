import { Link } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { StatusPill } from "../src/components/StatusPill";
import { initializeLocalDatabase } from "../src/db/client";
import { checkApiHealth, fetchAuthMe, getApiBaseUrl } from "../src/services/api";
import { isSupabaseConfigured, supabase } from "../src/services/supabase";

export default function Phase0HomeScreen() {
  const [sqliteReady, setSqliteReady] = useState(false);
  const [healthText, setHealthText] = useState<string>("Not checked yet");
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authStatus, setAuthStatus] = useState<string>(
    isSupabaseConfigured
      ? "Signed out"
      : "Set EXPO_PUBLIC_SUPABASE_URL & EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env"
  );
  const [authMeText, setAuthMeText] = useState<string>("Sign in first to verify FastAPI JWT");
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    setSqliteReady(initializeLocalDatabase());

    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setAuthStatus(`Signed in as ${data.session.user.email ?? data.session.user.id}`);
      }
    });
  }, []);

  async function handleCheckHealth() {
    setCheckingHealth(true);
    try {
      const res = await checkApiHealth();
      setHealthOk(true);
      setHealthText(`${res.service} v${res.version} (${res.environment}) — status: ${res.status}`);
    } catch (err) {
      setHealthOk(false);
      setHealthText(err instanceof Error ? err.message : "Failed to reach backend");
    } finally {
      setCheckingHealth(false);
    }
  }

  async function handleSignIn() {
    if (!supabase) return;
    setAuthLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const session = data.session;
      setAuthStatus(`Signed in as ${session.user.email ?? session.user.id}`);
      const me = await fetchAuthMe(session.access_token);
      setAuthMeText(`Verified by FastAPI: userId=${me.userId} (${me.role ?? "authenticated"})`);
    } catch (err) {
      setAuthStatus(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthStatus("Signed out");
    setAuthMeText("Sign in first to verify FastAPI JWT");
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.title}>LectureSync AI</Text>
        <Text style={styles.subtitle}>
          Phase 0 Verification Dashboard — Windows to iPadOS (Apple Silicon M-series)
        </Text>
        <View style={styles.pillRow}>
          <StatusPill label={`Platform: ${Platform.OS}`} tone="neutral" />
          <StatusPill
            label={sqliteReady ? "SQLite + FTS5: Ready" : "SQLite: Native iPadOS only"}
            tone={sqliteReady ? "success" : "warning"}
          />
          <StatusPill
            label={isSupabaseConfigured ? "Supabase: Configured" : "Supabase: Needs .env"}
            tone={isSupabaseConfigured ? "success" : "warning"}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>1. FastAPI Backend Connectivity</Text>
        <Text style={styles.meta}>Base URL: {getApiBaseUrl()}</Text>
        <Text style={styles.output}>{healthText}</Text>
        <Pressable style={styles.button} onPress={handleCheckHealth} disabled={checkingHealth}>
          {checkingHealth ? (
            <ActivityIndicator color="#0F172A" />
          ) : (
            <Text style={styles.buttonText}>Check GET /api/v1/health</Text>
          )}
        </Pressable>
        {healthOk !== null && (
          <StatusPill
            label={healthOk ? "Backend reachable" : "Backend unreachable"}
            tone={healthOk ? "success" : "error"}
          />
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>2. Supabase Auth + JWT Verification</Text>
        <Text style={styles.output}>{authStatus}</Text>
        <Text style={styles.meta}>{authMeText}</Text>

        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor="#64748B"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <View style={styles.buttonRow}>
          <Pressable
            style={[styles.button, !isSupabaseConfigured && styles.buttonDisabled]}
            onPress={handleSignIn}
            disabled={!isSupabaseConfigured || authLoading}
          >
            {authLoading ? (
              <ActivityIndicator color="#0F172A" />
            ) : (
              <Text style={styles.buttonText}>Sign In & Verify /auth/me</Text>
            )}
          </Pressable>
          <Pressable
            style={[styles.buttonSecondary, !isSupabaseConfigured && styles.buttonDisabled]}
            onPress={handleSignOut}
            disabled={!isSupabaseConfigured}
          >
            <Text style={styles.buttonSecondaryText}>Sign Out</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>3. App Navigation Skeleton (Phase 1 Ready)</Text>
        <View style={styles.buttonRow}>
          <Link href="/courses" asChild>
            <Pressable style={styles.buttonSecondary}>
              <Text style={styles.buttonSecondaryText}>Open Courses</Text>
            </Pressable>
          </Link>
          <Link href="/session/demo" asChild>
            <Pressable style={styles.buttonSecondary}>
              <Text style={styles.buttonSecondaryText}>Preview Live Session</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020617" },
  content: { padding: 24, gap: 18, maxWidth: 860, width: "100%", alignSelf: "center" },
  hero: { gap: 8 },
  title: { fontSize: 30, fontWeight: "800", color: "#F8FAFC" },
  subtitle: { fontSize: 15, color: "#94A3B8" },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  card: {
    backgroundColor: "#0F172A",
    borderRadius: 16,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  cardTitle: { fontSize: 18, fontWeight: "700", color: "#F8FAFC" },
  meta: { fontSize: 13, color: "#94A3B8" },
  output: { fontSize: 14, color: "#E2E8F0" },
  input: {
    backgroundColor: "#020617",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#F8FAFC",
    fontSize: 15,
  },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  button: {
    backgroundColor: "#38BDF8",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#0F172A", fontWeight: "700", fontSize: 14 },
  buttonSecondary: {
    backgroundColor: "#1E293B",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonSecondaryText: { color: "#F8FAFC", fontWeight: "600", fontSize: 14 },
});

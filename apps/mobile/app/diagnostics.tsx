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
import { COLORS } from "../src/theme/colors";

export default function DiagnosticsScreen() {
  const [sqliteReady, setSqliteReady] = useState(false);
  const [healthText, setHealthText] = useState<string>("Chưa kiểm tra");
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authStatus, setAuthStatus] = useState<string>(
    isSupabaseConfigured
      ? "Chưa đăng nhập"
      : "Cần điền EXPO_PUBLIC_SUPABASE_URL & EXPO_PUBLIC_SUPABASE_ANON_KEY trong apps/mobile/.env"
  );
  const [authMeText, setAuthMeText] = useState<string>("Đăng nhập trước để kiểm tra FastAPI JWT");
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    setSqliteReady(initializeLocalDatabase());

    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setAuthStatus(`Đã đăng nhập: ${data.session.user.email ?? data.session.user.id}`);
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
      setHealthText(err instanceof Error ? err.message : "Không thể kết nối tới FastAPI");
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
      setAuthStatus(`Đã đăng nhập: ${session.user.email ?? session.user.id}`);
      const me = await fetchAuthMe(session.access_token);
      setAuthMeText(`FastAPI xác thực JWT thành công: userId=${me.userId} (${me.role ?? "authenticated"})`);
    } catch (err) {
      setAuthStatus(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthStatus("Đã đăng xuất");
    setAuthMeText("Đăng nhập trước để kiểm tra FastAPI JWT");
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.pillRow}>
        <StatusPill label={`Platform: ${Platform.OS}`} tone="neutral" />
        <StatusPill
          label={sqliteReady ? "SQLite + FTS5: Sẵn sàng" : "SQLite: Native iPadOS"}
          tone={sqliteReady ? "success" : "warning"}
        />
        <StatusPill
          label={isSupabaseConfigured ? "Supabase: Đã cấu hình" : "Supabase: Thiếu .env"}
          tone={isSupabaseConfigured ? "success" : "warning"}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>1. Kết nối Backend FastAPI</Text>
        <Text style={styles.meta}>Base URL: {getApiBaseUrl()}</Text>
        <Text style={styles.output}>{healthText}</Text>
        <Pressable style={styles.button} onPress={handleCheckHealth} disabled={checkingHealth}>
          {checkingHealth ? (
            <ActivityIndicator color={COLORS.bg} />
          ) : (
            <Text style={styles.buttonText}>Kiểm tra GET /api/v1/health</Text>
          )}
        </Pressable>
        {healthOk !== null && (
          <StatusPill
            label={healthOk ? "Backend đang hoạt động" : "Không kết nối được Backend"}
            tone={healthOk ? "success" : "error"}
          />
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>2. Xác thực Supabase Auth & JWT</Text>
        <Text style={styles.output}>{authStatus}</Text>
        <Text style={styles.meta}>{authMeText}</Text>

        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={COLORS.textSubtle}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Mật khẩu"
          placeholderTextColor={COLORS.textSubtle}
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
              <ActivityIndicator color={COLORS.bg} />
            ) : (
              <Text style={styles.buttonText}>Đăng nhập & Kiểm tra /auth/me</Text>
            )}
          </Pressable>
          <Pressable
            style={[styles.buttonSecondary, !isSupabaseConfigured && styles.buttonDisabled]}
            onPress={handleSignOut}
            disabled={!isSupabaseConfigured}
          >
            <Text style={styles.buttonSecondaryText}>Đăng xuất</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 20, gap: 16, maxWidth: 860, width: "100%", alignSelf: "center" },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 18, fontWeight: "700", color: COLORS.textPrimary },
  meta: { fontSize: 13, color: COLORS.textMuted },
  output: { fontSize: 14, color: COLORS.textSecondary },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 15,
  },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  button: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: COLORS.bg, fontWeight: "700", fontSize: 14 },
  buttonSecondary: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonSecondaryText: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 14 },
});

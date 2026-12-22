import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { TimedToken, TranscriptSegment } from "../../../../packages/shared-schemas/src";
import { COLORS } from "../theme/colors";
import { formatDurationMs } from "../utils/format";
import {
  groupSegmentsIntoParagraphs,
  type TranscriptParagraph,
  type TranscriptViewMode,
} from "./transcriptParagraphs";

export interface SpotifyLyricsListProps {
  segments: TranscriptSegment[];
  volatileSegment?: TranscriptSegment | null;
  activeTimestampMs: number;
  isLiveRecording: boolean;
  viewMode: TranscriptViewMode;
  editingTokenId?: string | null;
  onTapToken: (segment: TranscriptSegment, token: TimedToken) => void;
  onLongPressToken?: (segment: TranscriptSegment, token: TimedToken) => void;
}

const TOKEN_STREAM_INTERVAL_MS = 55;

function BlinkingCursor() {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const useNativeDriver = Platform.OS !== "web";
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.15, duration: 480, useNativeDriver }),
        Animated.timing(opacity, { toValue: 1, duration: 480, useNativeDriver }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.Text style={[styles.cursor, { opacity }]}>
      {" ▍"}
    </Animated.Text>
  );
}

export function SpotifyLyricsList({
  segments,
  volatileSegment,
  activeTimestampMs,
  isLiveRecording,
  viewMode,
  editingTokenId,
  onTapToken,
  onLongPressToken,
}: SpotifyLyricsListProps) {
  const paragraphListRef = useRef<FlashListRef<TranscriptParagraph>>(null);
  const sentenceListRef = useRef<FlashListRef<TranscriptSegment>>(null);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);

  // Chatbot-style progressive token reveal for newly arriving Live tokens only.
  // Historical tokens loaded from SQLite appear immediately with zero delay.
  const seededRef = useRef(false);
  const revealedIdsRef = useRef<Set<string>>(new Set());
  const pendingQueueRef = useRef<string[]>([]);
  const [streamTick, setStreamTick] = useState(0);
  const [freshGlowIds, setFreshGlowIds] = useState<Set<string>>(new Set());

  const allIncomingTokenIds = useMemo(() => {
    const ids: string[] = [];
    for (const seg of segments) {
      for (const tok of seg.tokens) {
        ids.push(tok.id);
      }
    }
    if (volatileSegment) {
      for (const tok of volatileSegment.tokens) {
        ids.push(tok.id);
      }
    }
    return ids;
  }, [segments, volatileSegment]);

  // Seed initial historical tokens immediately on first render; queue only new live tokens
  useEffect(() => {
    if (!seededRef.current) {
      for (const id of allIncomingTokenIds) {
        revealedIdsRef.current.add(id);
      }
      seededRef.current = true;
      return;
    }

    if (!isLiveRecording) {
      let changed = false;
      for (const id of allIncomingTokenIds) {
        if (!revealedIdsRef.current.has(id)) {
          revealedIdsRef.current.add(id);
          changed = true;
        }
      }
      pendingQueueRef.current = [];
      if (changed) {
        setFreshGlowIds(new Set());
        setStreamTick((t) => t + 1);
      }
      return;
    }

    const queuedSet = new Set(pendingQueueRef.current);
    for (const id of allIncomingTokenIds) {
      if (!revealedIdsRef.current.has(id) && !queuedSet.has(id)) {
        pendingQueueRef.current.push(id);
        queuedSet.add(id);
      }
    }
  }, [allIncomingTokenIds, isLiveRecording]);

  // Drain pending live tokens smoothly at chatbot reading cadence (~55ms/token)
  useEffect(() => {
    if (!isLiveRecording) return;

    const interval = setInterval(() => {
      if (pendingQueueRef.current.length === 0) return;
      // Catch up gently if backlog grows so live latency stays <= 2.0s (NFR-PERF)
      const batchSize = pendingQueueRef.current.length > 14 ? 3 : pendingQueueRef.current.length > 7 ? 2 : 1;
      const newlyRevealed: string[] = [];
      for (let i = 0; i < batchSize; i += 1) {
        const nextId = pendingQueueRef.current.shift();
        if (!nextId) break;
        revealedIdsRef.current.add(nextId);
        newlyRevealed.push(nextId);
      }
      if (newlyRevealed.length > 0) {
        setFreshGlowIds(new Set(newlyRevealed));
        setStreamTick((t) => t + 1);
      }
    }, TOKEN_STREAM_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [isLiveRecording]);

  const sentenceData = useMemo(
    () => (volatileSegment ? [...segments, volatileSegment] : segments),
    [segments, volatileSegment]
  );

  const paragraphData = useMemo(
    () => groupSegmentsIntoParagraphs(segments, volatileSegment),
    [segments, volatileSegment]
  );

  const activeParagraphIndex = paragraphData.findIndex((p) => {
    if (p.hasVolatileTail && isLiveRecording) return true;
    return activeTimestampMs >= p.startMs && activeTimestampMs <= p.endMs;
  });

  const activeSentenceIndex = sentenceData.findIndex((s) => {
    if (s.isVolatile && isLiveRecording) return true;
    return activeTimestampMs >= s.startMs && activeTimestampMs <= s.endMs;
  });

  // Smart Auto-Scroll Lock (FR-LIVE-03)
  useEffect(() => {
    if (!autoScrollEnabled) return;
    const itemCount = viewMode === "paragraph" ? paragraphData.length : sentenceData.length;
    if (itemCount === 0) return;

    const timer = setTimeout(() => {
      if (viewMode === "paragraph") {
        if (isLiveRecording) {
          paragraphListRef.current?.scrollToEnd({ animated: true });
        } else if (activeParagraphIndex >= 0) {
          paragraphListRef.current
            ?.scrollToIndex({ index: activeParagraphIndex, animated: true, viewPosition: 0.3 })
            .catch(() => {});
        }
      } else {
        if (isLiveRecording) {
          sentenceListRef.current?.scrollToEnd({ animated: true });
        } else if (activeSentenceIndex >= 0) {
          sentenceListRef.current
            ?.scrollToIndex({ index: activeSentenceIndex, animated: true, viewPosition: 0.35 })
            .catch(() => {});
        }
      }
    }, 50);

    return () => clearTimeout(timer);
  }, [
    autoScrollEnabled,
    viewMode,
    paragraphData.length,
    sentenceData.length,
    activeParagraphIndex,
    activeSentenceIndex,
    isLiveRecording,
    streamTick,
  ]);

  const handleScrollBeginDrag = useCallback(() => {
    setAutoScrollEnabled(false);
  }, []);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (distanceFromBottom > 120) {
      setAutoScrollEnabled(false);
    }
  }, []);

  const handleJumpToLive = useCallback(() => {
    setAutoScrollEnabled(true);
    if (viewMode === "paragraph" && paragraphData.length > 0) {
      paragraphListRef.current?.scrollToEnd({ animated: true });
    } else if (viewMode === "sentence" && sentenceData.length > 0) {
      sentenceListRef.current?.scrollToEnd({ animated: true });
    }
  }, [paragraphData.length, sentenceData.length, viewMode]);

  const renderParagraphItem = useCallback(
    ({ item, index }: { item: TranscriptParagraph; index: number }) => {
      const isLast = index === paragraphData.length - 1;
      const isLiveTail = isLiveRecording && isLast;
      const isActiveParagraph =
        isLiveTail || (activeTimestampMs >= item.startMs && activeTimestampMs <= item.endMs);

      const visibleItems = item.items.filter(
        (entry) => !isLiveRecording || revealedIdsRef.current.has(entry.token.id)
      );

      if (visibleItems.length === 0 && !isLiveTail) {
        return null;
      }

      return (
        <View style={[styles.paragraphBlock, isActiveParagraph && styles.paragraphBlockActive]}>
          <View style={styles.paragraphGutter}>
            <Text style={[styles.timestamp, isActiveParagraph && styles.timestampActive]}>
              {formatDurationMs(item.startMs)}
            </Text>
            {isLiveTail && <View style={styles.liveDot} />}
          </View>

          <Text style={styles.paragraphText} selectable>
            {visibleItems.map((entry) => {
              const { token, segment, isVolatile, needsLeadingSpace } = entry;
              const isLocked = token.lockState === "USER_LOCKED";
              const isEditing = editingTokenId === token.id;
              const isFreshGlow = isLiveRecording && freshGlowIds.has(token.id);
              const isPlayingWord =
                !isLiveRecording &&
                !isVolatile &&
                activeTimestampMs >= token.startMs &&
                activeTimestampMs <= token.endMs;

              return (
                <Text
                  key={token.id}
                  onPress={isVolatile ? undefined : () => onTapToken(segment, token)}
                  onLongPress={
                    isVolatile || !onLongPressToken
                      ? undefined
                      : () => onLongPressToken(segment, token)
                  }
                  style={[
                    styles.inlineToken,
                    isActiveParagraph && styles.inlineTokenActive,
                    isVolatile && styles.inlineTokenVolatile,
                    isFreshGlow && styles.inlineTokenFresh,
                    isLocked && styles.inlineTokenLocked,
                    isPlayingWord && styles.inlineTokenPlaying,
                    isEditing && styles.inlineTokenEditing,
                  ]}
                >
                  {needsLeadingSpace ? ` ${token.text}` : token.text}
                </Text>
              );
            })}
            {isLiveTail && <BlinkingCursor />}
          </Text>
        </View>
      );
    },
    [
      activeTimestampMs,
      editingTokenId,
      freshGlowIds,
      isLiveRecording,
      onLongPressToken,
      onTapToken,
      paragraphData.length,
    ]
  );

  const renderSentenceItem = useCallback(
    ({ item, index }: { item: TranscriptSegment; index: number }) => {
      const isVolatile = Boolean(item.isVolatile);
      const isLast = index === sentenceData.length - 1;
      const isActive =
        (isLiveRecording && isLast) ||
        (!isVolatile && activeTimestampMs >= item.startMs && activeTimestampMs <= item.endMs);

      const visibleTokens = item.tokens.filter(
        (tok) => !isLiveRecording || revealedIdsRef.current.has(tok.id)
      );

      if (visibleTokens.length === 0 && !(isLiveRecording && isLast)) {
        return null;
      }

      return (
        <View
          style={[
            styles.sentenceCard,
            isActive && styles.sentenceCardActive,
            isVolatile && styles.sentenceCardVolatile,
          ]}
        >
          <View style={styles.sentenceHeader}>
            <Text style={[styles.timestamp, isActive && styles.timestampActive]}>
              {formatDurationMs(item.startMs)}
            </Text>
            {isVolatile && <Text style={styles.volatileBadge}>Đang nghe...</Text>}
          </View>

          <Text style={styles.sentenceText} selectable>
            {visibleTokens.map((token) => {
              const isLocked = token.lockState === "USER_LOCKED";
              const isEditing = editingTokenId === token.id;
              const isFreshGlow = isLiveRecording && freshGlowIds.has(token.id);
              const isPlayingWord =
                !isLiveRecording &&
                !isVolatile &&
                activeTimestampMs >= token.startMs &&
                activeTimestampMs <= token.endMs;

              return (
                <Text
                  key={token.id}
                  onPress={isVolatile ? undefined : () => onTapToken(item, token)}
                  onLongPress={
                    isVolatile || !onLongPressToken
                      ? undefined
                      : () => onLongPressToken(item, token)
                  }
                  style={[
                    styles.inlineToken,
                    isActive && styles.inlineTokenActive,
                    isVolatile && styles.inlineTokenVolatile,
                    isFreshGlow && styles.inlineTokenFresh,
                    isLocked && styles.inlineTokenLocked,
                    isPlayingWord && styles.inlineTokenPlaying,
                    isEditing && styles.inlineTokenEditing,
                  ]}
                >
                  {token.text}
                </Text>
              );
            })}
            {isLiveRecording && isLast && <BlinkingCursor />}
          </Text>
        </View>
      );
    },
    [
      activeTimestampMs,
      editingTokenId,
      freshGlowIds,
      isLiveRecording,
      onLongPressToken,
      onTapToken,
      sentenceData.length,
    ]
  );

  const emptyComponent = (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>Sẵn sàng ghi âm & chạy chữ trực tiếp</Text>
      <Text style={styles.emptySubtitle}>
        Bấm nút Ghi âm ở bên dưới để bắt đầu thu âm nền (.m4a) hoặc bấm &quot;⚡ Thử Live
        Lyrics&quot; để xem chữ chảy liền mạch thành đoạn văn như chatbot.
      </Text>
    </View>
  );

  const hasContent = viewMode === "paragraph" ? paragraphData.length > 0 : sentenceData.length > 0;

  return (
    <View style={styles.container}>
      {viewMode === "paragraph" ? (
        <FlashList
          ref={paragraphListRef}
          data={paragraphData}
          extraData={`${activeTimestampMs}-${isLiveRecording}-${streamTick}-${editingTokenId ?? ""}`}
          keyExtractor={(item) => item.id}
          renderItem={renderParagraphItem}
          contentContainerStyle={styles.paragraphListContent}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScroll={handleScroll}
          scrollEventThrottle={32}
          ListEmptyComponent={emptyComponent}
        />
      ) : (
        <FlashList
          ref={sentenceListRef}
          data={sentenceData}
          extraData={`${activeTimestampMs}-${isLiveRecording}-${streamTick}-${editingTokenId ?? ""}`}
          keyExtractor={(item) => item.id}
          renderItem={renderSentenceItem}
          contentContainerStyle={styles.sentenceListContent}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScroll={handleScroll}
          scrollEventThrottle={32}
          ListEmptyComponent={emptyComponent}
        />
      )}

      {!autoScrollEnabled && hasContent && (
        <Pressable style={styles.liveFab} onPress={handleJumpToLive}>
          <Text style={styles.liveFabText}>↓ Quay lại trực tiếp (Live)</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: "relative",
  },
  paragraphListContent: {
    paddingHorizontal: 28,
    paddingTop: 22,
    paddingBottom: 128,
  },
  sentenceListContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 128,
  },
  paragraphBlock: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 8,
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: "transparent",
    maxWidth: 940,
    width: "100%",
    alignSelf: "center",
  },
  paragraphBlockActive: {
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    borderLeftColor: COLORS.primary,
  },
  paragraphGutter: {
    width: 52,
    paddingTop: 6,
    alignItems: "flex-start",
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
  },
  paragraphText: {
    flex: 1,
    fontSize: 20,
    lineHeight: 34,
    color: COLORS.textSecondary,
  },
  sentenceCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: "transparent",
    borderWidth: 1,
    borderColor: COLORS.border,
    maxWidth: 940,
    width: "100%",
    alignSelf: "center",
  },
  sentenceCardActive: {
    backgroundColor: "#132238",
    borderLeftColor: COLORS.primary,
    borderColor: COLORS.primaryMuted,
  },
  sentenceCardVolatile: {
    backgroundColor: "#0B1222",
    borderLeftColor: COLORS.warning,
    opacity: 0.85,
  },
  sentenceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  sentenceText: {
    fontSize: 19,
    lineHeight: 30,
    color: COLORS.textSecondary,
  },
  timestamp: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textSubtle,
    fontVariant: ["tabular-nums"],
  },
  timestampActive: {
    color: COLORS.primary,
  },
  volatileBadge: {
    fontSize: 12,
    fontStyle: "italic",
    color: COLORS.warning,
    fontWeight: "600",
  },
  inlineToken: {
    color: COLORS.textSecondary,
    fontWeight: "400",
  },
  inlineTokenActive: {
    color: COLORS.textPrimary,
    fontWeight: "500",
  },
  inlineTokenVolatile: {
    color: COLORS.textMuted,
    fontStyle: "italic",
  },
  inlineTokenFresh: {
    color: COLORS.primary,
    fontWeight: "600",
  },
  inlineTokenLocked: {
    backgroundColor: COLORS.lockedBg,
    color: COLORS.locked,
    fontWeight: "700",
  },
  inlineTokenPlaying: {
    backgroundColor: COLORS.primaryMuted,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  inlineTokenEditing: {
    backgroundColor: "#14532D",
    color: "#FFFFFF",
    fontWeight: "800",
  },
  cursor: {
    color: COLORS.primary,
    fontWeight: "800",
    fontSize: 20,
  },
  emptyState: {
    paddingVertical: 72,
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.textPrimary,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 15,
    color: COLORS.textMuted,
    textAlign: "center",
    maxWidth: 480,
    lineHeight: 22,
  },
  liveFab: {
    position: "absolute",
    right: 22,
    bottom: 18,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  liveFabText: {
    color: COLORS.bg,
    fontWeight: "800",
    fontSize: 14,
  },
});

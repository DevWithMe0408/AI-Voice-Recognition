import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { TimedToken, TranscriptSegment } from "../../../../packages/shared-schemas/src";
import { COLORS } from "../theme/colors";
import { formatDurationMs } from "../utils/format";

export interface SpotifyLyricsListProps {
  segments: TranscriptSegment[];
  volatileSegment?: TranscriptSegment | null;
  activeTimestampMs: number;
  isLiveRecording: boolean;
  onTapToken: (segment: TranscriptSegment, token: TimedToken) => void;
}

export function SpotifyLyricsList({
  segments,
  volatileSegment,
  activeTimestampMs,
  isLiveRecording,
  onTapToken,
}: SpotifyLyricsListProps) {
  const listRef = useRef<FlashListRef<TranscriptSegment>>(null);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);

  const combinedData = volatileSegment ? [...segments, volatileSegment] : segments;

  const activeIndex = combinedData.findIndex((seg) => {
    if (seg.isVolatile && isLiveRecording) return true;
    return activeTimestampMs >= seg.startMs && activeTimestampMs <= seg.endMs;
  });

  // Smart Auto-Scroll: follow new live segments or active playback ONLY when unlocked
  useEffect(() => {
    if (!autoScrollEnabled || combinedData.length === 0) return;

    const timer = setTimeout(() => {
      if (isLiveRecording) {
        listRef.current?.scrollToEnd({ animated: true });
      } else if (activeIndex >= 0) {
        listRef.current
          ?.scrollToIndex({ index: activeIndex, animated: true, viewPosition: 0.35 })
          .catch(() => {
            // Safe ignore if layout not yet measured
          });
      }
    }, 60);

    return () => clearTimeout(timer);
  }, [autoScrollEnabled, combinedData.length, activeIndex, isLiveRecording]);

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
    if (combinedData.length > 0) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, [combinedData.length]);

  const renderSegment = useCallback(
    ({ item, index }: { item: TranscriptSegment; index: number }) => {
      const isVolatile = Boolean(item.isVolatile);
      const isActive =
        (isLiveRecording && index === combinedData.length - 1) ||
        (!isVolatile && activeTimestampMs >= item.startMs && activeTimestampMs <= item.endMs);

      return (
        <View
          style={[
            styles.segmentCard,
            isActive && styles.segmentActive,
            isVolatile && styles.segmentVolatile,
          ]}
        >
          <View style={styles.segmentHeader}>
            <Text style={[styles.timestamp, isActive && styles.timestampActive]}>
              {formatDurationMs(item.startMs)}
            </Text>
            {isVolatile ? (
              <Text style={styles.volatileBadge}>Đang nghe (Pass 1 tạm)...</Text>
            ) : (
              <Text style={styles.committedHint}>Chạm từ để nghe lại</Text>
            )}
          </View>

          <View style={styles.tokenFlow}>
            {item.tokens.map((token) => {
              const isLocked = token.lockState === "USER_LOCKED";
              const isCurrentWord =
                !isLiveRecording &&
                activeTimestampMs >= token.startMs &&
                activeTimestampMs <= token.endMs;

              return (
                <Pressable
                  key={token.id}
                  disabled={isVolatile}
                  onPress={() => onTapToken(item, token)}
                  style={({ pressed }) => [
                    styles.tokenPressable,
                    isLocked && styles.tokenLocked,
                    isCurrentWord && styles.tokenPlaying,
                    pressed && !isVolatile && styles.tokenPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.tokenText,
                      isActive && styles.tokenTextActive,
                      isVolatile && styles.tokenTextVolatile,
                      isLocked && styles.tokenTextLocked,
                    ]}
                  >
                    {token.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    },
    [activeTimestampMs, combinedData.length, isLiveRecording, onTapToken]
  );

  return (
    <View style={styles.container}>
      <FlashList
        ref={listRef}
        data={combinedData}
        extraData={`${activeTimestampMs}-${isLiveRecording}`}
        keyExtractor={(item) => item.id}
        renderItem={renderSegment}
        contentContainerStyle={styles.listContent}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Sẵn sàng ghi âm & chạy chữ Spotify Lyrics</Text>
            <Text style={styles.emptySubtitle}>
              Bấm nút Ghi âm ở bên dưới để bắt đầu thu âm nền (.m4a) và nhận diện giọng nói trực
              tiếp hoàn toàn Offline trên iPad.
            </Text>
          </View>
        }
      />

      {!autoScrollEnabled && combinedData.length > 0 && (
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
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 120,
  },
  segmentCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: "transparent",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentActive: {
    backgroundColor: "#132238",
    borderLeftColor: COLORS.primary,
    borderColor: COLORS.primaryMuted,
  },
  segmentVolatile: {
    backgroundColor: "#0B1222",
    borderLeftColor: COLORS.warning,
    opacity: 0.82,
  },
  segmentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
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
  committedHint: {
    fontSize: 11,
    color: COLORS.textSubtle,
  },
  tokenFlow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  tokenPressable: {
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 1,
  },
  tokenLocked: {
    backgroundColor: COLORS.lockedBg,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.locked,
    paddingHorizontal: 4,
    marginHorizontal: 1,
  },
  tokenPlaying: {
    backgroundColor: COLORS.primaryMuted,
  },
  tokenPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  tokenText: {
    fontSize: 19,
    lineHeight: 30,
    fontWeight: "500",
    color: COLORS.textSecondary,
  },
  tokenTextActive: {
    fontSize: 21,
    lineHeight: 32,
    fontWeight: "700",
    color: COLORS.textPrimary,
  },
  tokenTextVolatile: {
    fontStyle: "italic",
    color: COLORS.textMuted,
  },
  tokenTextLocked: {
    color: COLORS.locked,
    fontWeight: "700",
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
    maxWidth: 460,
    lineHeight: 22,
  },
  liveFab: {
    position: "absolute",
    right: 20,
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

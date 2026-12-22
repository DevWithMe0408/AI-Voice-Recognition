import {
  requestRecordingPermissionsAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingStatus,
} from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { updateSession } from "../db/repository";
import {
  AUDIO_RECORDING_PROFILE,
  buildLectureRecordingOptions,
  configureBackgroundRecordingMode,
  configurePlaybackAudioMode,
} from "./config";

export interface UseLectureAudioOptions {
  sessionId: string;
  initialAudioUri?: string | null;
  initialDurationMs?: number;
  onAudioSaved?: (uri: string, durationMs: number) => void;
}

export function useLectureAudio({
  sessionId,
  initialAudioUri,
  initialDurationMs = 0,
  onAudioSaved,
}: UseLectureAudioOptions) {
  const [audioUri, setAudioUri] = useState<string | null>(initialAudioUri ?? null);
  const [lastFlushMs, setLastFlushMs] = useState<number>(initialDurationMs);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [interruptionNotice, setInterruptionNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recordingOptions = useMemo(() => buildLectureRecordingOptions(sessionId), [sessionId]);

  const handleRecordingStatus = useCallback((status: RecordingStatus) => {
    if (status.mediaServicesDidReset) {
      setInterruptionNotice(
        "Hệ thống âm thanh iPadOS vừa bị gián đoạn (cuộc gọi / báo thức). File ghi âm đã được giữ an toàn — bấm Ghi âm để tiếp tục."
      );
    }
    if (status.hasError && status.error) {
      setErrorMessage(status.error);
    }
    if (status.url) {
      setAudioUri(status.url);
    }
  }, []);

  const recorder = useAudioRecorder(recordingOptions, handleRecordingStatus);
  const recorderState = useAudioRecorderState(recorder, 400);

  const player = useAudioPlayer(audioUri ? { uri: audioUri } : null, {
    updateInterval: 250,
    keepAudioSessionActive: true,
  });
  const playerStatus = useAudioPlayerStatus(player);

  const latestDurationRef = useRef<number>(initialDurationMs);
  const latestUriRef = useRef<string | null>(initialAudioUri ?? null);

  useEffect(() => {
    if (recorderState.durationMillis > 0) {
      latestDurationRef.current = recorderState.durationMillis;
    }
    if (recorderState.url) {
      latestUriRef.current = recorderState.url;
      setAudioUri(recorderState.url);
    }
    if (recorderState.mediaServicesDidReset) {
      setInterruptionNotice(
        "Phiên ghi âm tạm ngưng do gián đoạn hệ thống. Dữ liệu trước đó vẫn được bảo toàn."
      );
    }
  }, [recorderState.durationMillis, recorderState.url, recorderState.mediaServicesDidReset]);

  // Periodic crash-safe metadata checkpoint flush every 15s (FR-AUDIO-03)
  useEffect(() => {
    if (!recorderState.isRecording) return;

    const flushCheckpoint = () => {
      const dur = latestDurationRef.current;
      const uri = latestUriRef.current;
      updateSession(sessionId, {
        status: "recording",
        durationMs: dur,
        localAudioPath: uri,
      });
      setLastFlushMs(dur);
    };

    const interval = setInterval(flushCheckpoint, AUDIO_RECORDING_PROFILE.flushIntervalMs);
    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        flushCheckpoint();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [recorderState.isRecording, sessionId]);

  const startRecording = useCallback(async () => {
    setErrorMessage(null);
    setInterruptionNotice(null);

    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage("Chưa được cấp quyền Micro. Hãy bật quyền Micro cho LectureSync AI trong Cài đặt iPad.");
      return false;
    }

    try {
      if (playerStatus.playing) {
        player.pause();
      }
      await configureBackgroundRecordingMode();
      await recorder.prepareToRecordAsync(recordingOptions);
      recorder.record();
      setIsPaused(false);
      updateSession(sessionId, { status: "recording" });
      return true;
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Không thể khởi động bộ ghi âm.");
      return false;
    }
  }, [player, playerStatus.playing, recorder, recordingOptions, sessionId]);

  const pauseOrResumeRecording = useCallback(() => {
    try {
      if (recorderState.isRecording) {
        recorder.pause();
        setIsPaused(true);
        updateSession(sessionId, {
          durationMs: latestDurationRef.current,
          localAudioPath: latestUriRef.current,
        });
        setLastFlushMs(latestDurationRef.current);
      } else if (isPaused) {
        recorder.record();
        setIsPaused(false);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Không thể tạm dừng / tiếp tục ghi âm.");
    }
  }, [isPaused, recorder, recorderState.isRecording, sessionId]);

  const stopRecording = useCallback(async (): Promise<{ uri: string | null; durationMs: number }> => {
    try {
      if (recorderState.isRecording || isPaused) {
        await recorder.stop();
      }
      const finalUri = recorder.uri ?? latestUriRef.current;
      const finalDuration = Math.max(latestDurationRef.current, recorderState.durationMillis);
      setIsPaused(false);
      if (finalUri) {
        setAudioUri(finalUri);
        latestUriRef.current = finalUri;
      }
      updateSession(
        sessionId,
        {
          status: "pass1_done",
          durationMs: finalDuration,
          localAudioPath: finalUri,
        },
        { queueSync: true }
      );
      setLastFlushMs(finalDuration);
      if (finalUri && onAudioSaved) {
        onAudioSaved(finalUri, finalDuration);
      }
      await configurePlaybackAudioMode();
      return { uri: finalUri, durationMs: finalDuration };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Lỗi khi chốt file ghi âm.");
      return { uri: latestUriRef.current, durationMs: latestDurationRef.current };
    }
  }, [isPaused, onAudioSaved, recorder, recorderState.durationMillis, recorderState.isRecording, sessionId]);

  const seekAndPlay = useCallback(
    async (timestampMs: number) => {
      if (!audioUri) {
        return false;
      }
      if (recorderState.isRecording) {
        setInterruptionNotice("Tạm dừng hoặc kết thúc ghi âm để phát lại đoạn audio đã chọn.");
        return false;
      }
      try {
        await configurePlaybackAudioMode();
        const targetSec = Math.max(0, timestampMs / 1000);
        await player.seekTo(targetSec);
        player.play();
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Không thể phát tại mốc thời gian đã chọn.");
        return false;
      }
    },
    [audioUri, player, recorderState.isRecording]
  );

  const togglePlayback = useCallback(async () => {
    if (!audioUri || recorderState.isRecording) return;
    try {
      if (playerStatus.playing) {
        player.pause();
      } else {
        await configurePlaybackAudioMode();
        player.play();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Lỗi phát lại âm thanh.");
    }
  }, [audioUri, player, playerStatus.playing, recorderState.isRecording]);

  return {
    audioUri,
    isRecording: recorderState.isRecording,
    isPaused,
    recordingDurationMs: recorderState.durationMillis || latestDurationRef.current,
    meteringDb: recorderState.metering ?? -160,
    fileSizeBytes: recorderState.fileSize,
    lastFlushMs,
    isPlaying: playerStatus.playing,
    playbackPositionMs: Math.round((playerStatus.currentTime || 0) * 1000),
    playbackDurationMs: Math.round((playerStatus.duration || 0) * 1000) || latestDurationRef.current,
    interruptionNotice,
    clearInterruptionNotice: () => setInterruptionNotice(null),
    errorMessage,
    startRecording,
    pauseOrResumeRecording,
    stopRecording,
    seekAndPlay,
    togglePlayback,
  };
}

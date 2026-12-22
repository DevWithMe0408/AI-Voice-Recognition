import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { LOCAL_WHISPER_MODELS, getModelSpec, type LocalModelId, type LocalModelSpec } from "./config";

export interface InstalledModelStatus {
  spec: LocalModelSpec;
  installed: boolean;
  localUri: string | null;
  sizeBytes: number;
}

function getModelsDirectory(): Directory {
  const dir = new Directory(Paths.document, "asr-models");
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export function getLocalModelFile(id: LocalModelId): File | null {
  if (Platform.OS === "web") {
    return null;
  }
  const spec = getModelSpec(id);
  const dir = getModelsDirectory();
  return new File(dir, spec.filename);
}

export function listInstalledModels(): InstalledModelStatus[] {
  return LOCAL_WHISPER_MODELS.map((spec) => {
    if (Platform.OS === "web") {
      return { spec, installed: false, localUri: null, sizeBytes: 0 };
    }
    const file = getLocalModelFile(spec.id);
    const exists = Boolean(file?.exists);
    return {
      spec,
      installed: exists,
      localUri: exists && file ? file.uri : null,
      sizeBytes: exists && file ? file.size : 0,
    };
  });
}

export async function downloadLocalModel(
  id: LocalModelId,
  onProgress?: (progress01: number) => void
): Promise<string> {
  if (Platform.OS === "web") {
    throw new Error("Tải mô hình Whisper/CoreML chỉ chạy trên thiết bị iPadOS/iOS thật.");
  }
  const spec = getModelSpec(id);
  const destination = getLocalModelFile(id);
  if (!destination) {
    throw new Error("Không thể khởi tạo đường dẫn lưu mô hình cục bộ.");
  }

  const downloadedFile = await File.downloadFileAsync(spec.downloadUrl, destination, {
    idempotent: true,
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (onProgress && totalBytes > 0) {
        onProgress(Math.min(1, Math.max(0, bytesWritten / totalBytes)));
      }
    },
  });

  onProgress?.(1);
  return downloadedFile.uri;
}

export function deleteLocalModel(id: LocalModelId): void {
  if (Platform.OS === "web") return;
  const file = getLocalModelFile(id);
  if (file?.exists) {
    file.delete();
  }
}

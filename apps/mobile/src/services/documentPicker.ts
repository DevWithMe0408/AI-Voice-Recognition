import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

export interface PickedSlideFile {
  filename: string;
  localUri: string;
  contentType: string;
  sizeBytes: number;
}

function getSlidesDirectory(): Directory {
  const dir = new Directory(Paths.document, "lecture-slides");
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

function pickPdfOnWeb(): Promise<PickedSlideFile | null> {
  return new Promise((resolve) => {
    const doc = (globalThis as unknown as { document?: Document }).document;
    if (!doc) {
      resolve(null);
      return;
    }

    const input = doc.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,image/*";

    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      resolve({
        filename: file.name,
        localUri: objectUrl,
        contentType: file.type || "application/pdf",
        sizeBytes: Math.max(1, file.size),
      });
    };

    input.oncancel = () => resolve(null);
    input.click();
  });
}

/**
 * Picks a Slide PDF or board photo using SDK 58 `expo-file-system` on iPadOS/iOS
 * (no extra native modules needed) or standard file input on Windows Web companion.
 */
export async function pickSlideDocument(): Promise<PickedSlideFile | null> {
  if (Platform.OS === "web") {
    return pickPdfOnWeb();
  }

  const picked = await File.pickFileAsync({
    mimeTypes: ["application/pdf", "image/*"],
    multipleFiles: false,
  });

  if (picked.canceled || !picked.result) {
    return null;
  }

  const sourceFile = picked.result;
  const safeName = `${Date.now()}_${sourceFile.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
  const persistedFile = new File(getSlidesDirectory(), safeName);
  sourceFile.copy(persistedFile);

  const isImage = /\.(png|jpe?g|heic|webp)$/i.test(sourceFile.name);
  return {
    filename: sourceFile.name,
    localUri: persistedFile.uri,
    contentType: isImage ? "image/jpeg" : "application/pdf",
    sizeBytes: Math.max(1, persistedFile.size || sourceFile.size || 1024),
  };
}

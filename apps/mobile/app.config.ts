import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "LectureSync AI",
  slug: "lecturesync-ai",
  scheme: "lecturesync",
  version: "0.1.0",
  orientation: "default",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.devwithme0408.lecturesync",
    infoPlist: {
      UIBackgroundModes: ["audio"],
      UIRequiresFullScreen: false,
      NSMicrophoneUsageDescription:
        "LectureSync AI uses the microphone to record lectures continuously and run on-device Pass 1 speech recognition.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: "com.devwithme0408.lecturesync",
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    permissions: ["android.permission.RECORD_AUDIO"],
  },
  web: {
    bundler: "metro",
    favicon: "./assets/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-sqlite",
    [
      "expo-audio",
      {
        microphonePermission:
          "Allow LectureSync AI to access the microphone for lecture recording and live transcription.",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});

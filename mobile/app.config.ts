import type { ConfigContext, ExpoConfig } from "expo/config";

// One config for every environment. EXPO_PUBLIC_APP_ENV is set per EAS build
// profile (eas.json) and decides which backend deployment the app talks to
// (see src/config/env.ts). Nothing secret belongs in this file.

const APP_ENV = process.env.EXPO_PUBLIC_APP_ENV ?? "development";
const IS_PROD = APP_ENV === "production";

// Same package as the old WebView app in ../android, so a Play release of this
// app (signed with the same upload key) ships as an update to existing installs.
const ANDROID_PACKAGE = "com.riff.app";
// Placeholder until an Apple developer account / bundle id is registered.
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? "com.riff.app";

// Website hosts whose links should open the app (paths mirror the web routes).
// riffartists.com is the primary domain; riff.soundrig.io stays registered
// because installed builds and the Skool classroom still link to it, and
// riff-app.onrender.com for links already out in the world.
const LINK_HOSTS = ["riffartists.com", "www.riffartists.com", "riff.soundrig.io", "riff-app.onrender.com"];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_PROD ? "Riff" : `Riff (${APP_ENV})`,
  slug: "riff",
  owner: process.env.EXPO_OWNER || undefined,
  version: "2.1.2",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "riff",
  userInterfaceStyle: "dark",
  backgroundColor: "#050505",
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    buildNumber: "1",
    supportsTablet: false,
    associatedDomains: LINK_HOSTS.map((h) => `applinks:${h}`),
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: ANDROID_PACKAGE,
    // Must stay above the WebView app's versionCode (1), and above every
    // versionCode already uploaded to Play. 4 went to internal testing
    // mislabelled "Riff (development)" -- it was built without
    // EXPO_PUBLIC_APP_ENV=production, so the name below took its non-prod
    // branch. 5 is that same build with the flag set. Build this with
    // EXPO_PUBLIC_APP_ENV=production or the label regresses again.
    versionCode: 5,
    adaptiveIcon: {
      backgroundColor: "#050505",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    softwareKeyboardLayoutMode: "resize",
    // Only what the app actually uses; image-picker would otherwise add audio.
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: LINK_HOSTS.map((host) => ({ scheme: "https", host })),
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  // Web is only used for local design previews; a single-page export avoids
  // server-rendering native-only modules.
  web: { output: "single", favicon: "./assets/images/favicon.png" },
  plugins: [
    "expo-router",
    "expo-font",
    ["expo-secure-store", { configureAndroidBackup: true }],
    [
      "expo-image-picker",
      {
        photosPermission: "Riff needs access to your photos so you can attach images to assignments, cards and your brand kit.",
        cameraPermission: "Riff needs the camera so you can take a photo to attach to assignments, cards and your brand kit.",
        microphonePermission: false,
      },
    ],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#050505",
        image: "./assets/images/splash-icon.png",
        imageWidth: 140,
      },
    ],
    // Reapplies Android release signing after every prebuild. Without it the
    // generated release buildType signs with the DEBUG key and Play refuses
    // the upload. Reads a gitignored keystore.properties at build time; no
    // secret is stored in this repo. See plugins/withReleaseSigning.js.
    "./plugins/withReleaseSigning",
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    appEnv: APP_ENV,
    eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
  },
});

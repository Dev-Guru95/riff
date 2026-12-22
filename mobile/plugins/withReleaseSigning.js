// Release signing for the Android app.
//
// `expo prebuild` regenerates android/ from scratch and writes a release
// buildType that signs with the DEBUG key. Play rejects a debug-signed upload
// outright, so every release built from a fresh prebuild was unusable until
// someone hand-edited app/build.gradle — and that edit was lost on the next
// prebuild. This plugin reapplies it, so the generated project is correct
// without anyone remembering.
//
// No secret lives here or in the repo. The plugin only emits Gradle that reads
// a keystore.properties at build time, from the first of:
//   1. $RIFF_KEYSTORE_PROPERTIES  (CI)
//   2. mobile/android/keystore.properties
//   3. ../../android/keystore.properties  — the permanent copy next to
//      riff-release.keystore, so a local build needs no copying at all.
// Both that file and the .keystore are gitignored.
//
// With none of them present the release build falls back to debug signing, so
// a developer without the key can still produce a sideloadable APK. It just
// cannot be uploaded to Play.

const { withAppBuildGradle } = require("@expo/config-plugins");

const MARKER = "riff:release-signing";

const SIGNING_CONFIG = `        // ${MARKER} — injected by plugins/withReleaseSigning.js, do not hand-edit.
        release {
            def candidates = []
            def fromEnv = System.getenv('RIFF_KEYSTORE_PROPERTIES')
            if (fromEnv) candidates.add(file(fromEnv))
            candidates.add(file("$rootDir/keystore.properties"))
            candidates.add(file("$rootDir/../../android/keystore.properties"))
            def ksFile = candidates.find { it.exists() }
            if (ksFile != null) {
                def ksProps = new Properties()
                ksFile.withInputStream { ksProps.load(it) }
                // storeFile is written relative to the properties file.
                def sf = new File(ksProps['storeFile'] as String)
                if (!sf.isAbsolute()) sf = new File(ksFile.parentFile, ksProps['storeFile'] as String)
                storeFile sf
                storePassword ksProps['storePassword']
                keyAlias ksProps['keyAlias']
                keyPassword ksProps['keyPassword']
                println "[${MARKER}] release signing from \${ksFile}"
            } else {
                println "[${MARKER}] no keystore.properties found — release will fall back to debug signing (NOT uploadable to Play)"
            }
        }
`;

// Chooses the real key when one was found, debug otherwise. Reading
// storeFile back off the config is how we tell, without re-stating the paths.
const RELEASE_SIGNING_LINE =
  "            signingConfig signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug";

function patchBuildGradle(contents) {
  if (contents.includes(MARKER)) return contents;

  // prebuild writes CRLF on Windows and LF elsewhere. Match either, and emit
  // whatever this file already uses, so the result never ends up mixed.
  const eol = contents.includes("\r\n") ? "\r\n" : "\n";
  const toEol = (text) => text.replace(/\r?\n/g, eol);

  // 1. Add the release signingConfig next to the generated debug one.
  const debugSigning = /(signingConfigs \{\r?\n\s*debug \{[\s\S]*?\r?\n {8}\}\r?\n)/;
  if (!debugSigning.test(contents)) {
    throw new Error(
      "[withReleaseSigning] could not find the generated signingConfigs.debug block. " +
        "The Expo template changed — update plugins/withReleaseSigning.js.",
    );
  }
  contents = contents.replace(debugSigning, (_m, block) => block + toEol(SIGNING_CONFIG));

  // 2. Point the release buildType at it. Matching "release {" plus the line
  //    that follows keeps this off buildTypes.debug, which carries the same
  //    signingConfig line.
  // The template puts two comments between "release {" and the signing line
  //     // Caution! In production, you need to generate your own keystore file.
  //     // see https://reactnative.dev/docs/signed-apk-android.
  // which stop being true once this plugin is in place, so they go with it.
  // Matching the comments as a group also keeps this off buildTypes.debug,
  // which carries an identical signingConfig line.
  const releaseBuildType =
    / {8}release \{\r?\n(?: {12}\/\/[^\r\n]*\r?\n)* {12}signingConfig signingConfigs\.debug\r?\n/;
  if (!releaseBuildType.test(contents)) {
    throw new Error(
      "[withReleaseSigning] could not find the release buildType's debug signingConfig. " +
        "The Expo template changed — update plugins/withReleaseSigning.js.",
    );
  }
  contents = contents.replace(releaseBuildType, () => toEol("        release {\n" + RELEASE_SIGNING_LINE + "\n"));

  return contents;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== "groovy") {
      throw new Error(`[withReleaseSigning] expected a Groovy build.gradle, got ${mod.modResults.language}.`);
    }
    mod.modResults.contents = patchBuildGradle(mod.modResults.contents);
    return mod;
  });
};

module.exports.patchBuildGradle = patchBuildGradle;

// Signs the release APK with the Kronos key kept OUTSIDE the repo. Path and passwords come from
// ~/.gradle/gradle.properties (KRONOS_UPLOAD_STORE_FILE, _KEY_ALIAS, _STORE_PASSWORD, _KEY_PASSWORD).
// Without them the build falls back to the debug key, so a fresh machine still builds.
const { withAppBuildGradle } = require("expo/config-plugins");

const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('KRONOS_UPLOAD_STORE_FILE')) {
                storeFile file(KRONOS_UPLOAD_STORE_FILE)
                storePassword KRONOS_UPLOAD_STORE_PASSWORD
                keyAlias KRONOS_UPLOAD_KEY_ALIAS
                keyPassword KRONOS_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (!g.includes("KRONOS_UPLOAD_STORE_FILE")) {
      // Add a release signing config next to the template's debug one...
      g = g.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_CONFIG}`);
      // ...and point the release build type at it when the key is available.
      g = g.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig project.hasProperty('KRONOS_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      );
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};

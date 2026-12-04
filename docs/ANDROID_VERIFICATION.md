# Android verification — original scope

This is a debug-only, local/sample-data build experiment. The existing Capacitor core lock resolves 8.6.3; install matching platform and CLI versions in an isolated CI checkout. Java 21 and API 36 follow the Capacitor 8 environment; see https://capacitorjs.com/docs/v8/getting-started/environment-setup and https://capacitorjs.com/docs/v8/android/setting-target-sdk.

No native platform was previously committed. Use the official CLI to generate it rather than hand-writing Gradle or wrapper files. The first gate builds a bundled debug APK, verifies native app ID and HTTPS local origin, disables the PWA service worker in this native build, and attaches an expiring private repository artifact. The regular browser/PWA build remains unchanged. No live backend, release signing, Play Store publication or paid services.

The dependency changes and generated native project are initially ephemeral. Once the build is verified, capture the generated native source and lockfile in a follow-up; do not treat an APK alone as native support. Verify installation, offline cold launch, restart persistence, WebView file picker/camera/gallery, Arabic RTL, touch/WebGL, and permission/privacy behavior on emulator and actual hardware before release. No real household data.

First Android run #47411625156 stopped before dependency installation because sdkmanager was not on the runner PATH. Set up Android explicitly via android-actions/setup-android and invoke the locally installed Capacitor CLI directly. Rebuild pending.

Second Android run #47411955257 located SDK manager but setup-android v3 requested retired package `tools`. Verified action.yml exposes `packages` input; override to platform-tools only, then install specific platform/build tools. Third run pending.

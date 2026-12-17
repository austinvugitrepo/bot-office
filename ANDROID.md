# Bot Office for Android

Debug APK of the Bot Office web app, packaged with Capacitor 6.

| | |
| --- | --- |
| Package id | `com.austinvu.botoffice` |
| App name | Bot Office |
| APK | `release/bot-office.apk` |

The WebView loads the bundled static site (`index.html`, `css/`, `js/`, `vendor/`, `assets/`, `status.json`) over `https://localhost`. Portrait and landscape are both allowed. This debug build sets `android:usesCleartextTraffic="true"` and Capacitor `android.allowMixedContent`, so a user-configured `http://` status URL is permitted.

## Rebuild

From the repo root:

```sh
sh scripts/build-apk.sh
```

`JAVA_HOME` defaults to `/usr/lib/jvm/java-21-openjdk-amd64` and `ANDROID_HOME` defaults to `/home/box/android-sdk`. Export either variable first to override.

The script:

1. Copies the static site into a fresh `app-web/` (`scripts/build-web.sh`).
2. Runs `npx cap sync android`.
3. Runs `./gradlew assembleDebug --no-daemon`.
4. Copies `android/app/build/outputs/apk/debug/app-debug.apk` to `release/bot-office.apk`.
5. Prints the APK size and checks it with `aapt2 dump badging` (package name and label).

Web assets only, without Gradle:

```sh
sh scripts/build-web.sh
npx cap sync android
```

The first Gradle run needs network access so the wrapper can download Gradle 8.5 and the Android dependencies. Platform `android-34` and build-tools `34.0.0` must be installed under `ANDROID_HOME` (Capacitor 6 compiles against SDK 34). Install anything missing with:

```sh
/home/box/android-sdk/cmdline-tools/latest/bin/sdkmanager --sdk_root=/home/box/android-sdk "platforms;android-34" "build-tools;34.0.0"
```

## Install

Device or emulator, USB debugging on:

```sh
adb install -r release/bot-office.apk
```

Or copy `release/bot-office.apk` onto the device and sideload it (allow installs from unknown sources).

## Status URL

Open the gear icon in the HUD and set **Status URL** to an HTTPS endpoint that serves `status.json`. The response needs `Access-Control-Allow-Origin: *`. If the URL is blank, unreachable, or rejected, the app falls back to the bundled demo data.

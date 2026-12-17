#!/bin/sh
# Rebuild the debug APK: refresh web assets, sync Capacitor, assembleDebug.
# JAVA_HOME and ANDROID_HOME default to this machine's JDK 21 and Android SDK
# and can be overridden by the environment.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

sh "$ROOT/scripts/build-web.sh"

: "${JAVA_HOME:=/usr/lib/jvm/java-21-openjdk-amd64}"
: "${ANDROID_HOME:=/home/box/android-sdk}"
export JAVA_HOME ANDROID_HOME
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

npx cap sync android

# AGP reads sdk.dir from local.properties ahead of ANDROID_HOME.
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$ROOT/android/local.properties"

cd "$ROOT/android"
./gradlew assembleDebug --no-daemon

mkdir -p "$ROOT/release"
cp "$ROOT/android/app/build/outputs/apk/debug/app-debug.apk" "$ROOT/release/bot-office.apk"

APK="$ROOT/release/bot-office.apk"
bytes=$(wc -c < "$APK" | tr -d ' ')
echo "APK: $APK"
echo "Size: $bytes bytes"
ls -lh "$APK"

AAPT2=/home/box/android-sdk/build-tools/35.0.0/aapt2
echo "---- aapt2 dump badging ----"
"$AAPT2" dump badging "$APK"

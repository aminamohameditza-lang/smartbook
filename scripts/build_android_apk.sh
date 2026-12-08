#!/usr/bin/env bash
set -e

echo "=== Building Production Android APK ==="
python3 scripts/generate_android_apk.py

echo "=== APK Delivery Status ==="
ls -lh APK_DOWNLOAD/app-debug.apk public/MilePOS-app-debug.apk
sha256sum APK_DOWNLOAD/app-debug.apk
echo "SUCCESS: Android APK is built and ready for mobile and tablet installation!"

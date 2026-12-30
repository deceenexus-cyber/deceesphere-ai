# DECEESPHERE Android Companion

This is the native Android diagnostics companion for the DECEESPHERE AI PWA.

## Current native capabilities
- Internal shared-storage total and available space
- Physical RAM total and available memory
- Battery charge percentage
- Device manufacturer/model and Android version
- Recent app usage over the last 24 hours, after the user explicitly grants Android Usage Access

## Build
Open this `android/` folder in Android Studio, or use the repository's GitHub Actions workflow to build a debug APK.

The app does not silently grant Usage Access. The user must enable it in Android Settings. Recent-app information is sensitive and remains local to this app in this first version.

This is an initial native diagnostics companion. It is not yet connected to the PWA chat or capable of controlling other apps.

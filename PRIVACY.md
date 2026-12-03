# Privacy Policy — Tank Battle

_Last updated: 2026-12-03_

Tank Battle ("the app", "the game") is published by the Tank Battle developer.
This policy explains what information the app does and does not handle.

## Summary

**Tank Battle does not collect, transmit, sell or share any personal data.**

## Information we do not collect

The app does not collect or request:

- Name, email address, phone number or any account information
- Location data
- Contacts, calendar, SMS, call logs or photos
- Camera, microphone or storage contents
- Advertising identifiers or device fingerprints
- Crash reports or usage analytics

No advertising SDK, analytics SDK or social login SDK is bundled with the app.

## Local data only

Game progress (current level, score) is held in memory for the duration of a
session and, where the platform provides it, in the WebView's local storage on
your own device. This data never leaves your device and is removed when you
clear the app's data or uninstall it.

## Network access

The app declares the `INTERNET` permission for one purpose only: the optional
Ultrabar / LineOS integration, which communicates with the companion plugin
service over a loopback socket on `127.0.0.1`. This traffic never leaves your
device and is never sent to us or to any third party.

When the app is used standalone on a phone or tablet, it makes no network
requests at all: all artwork, audio and logic are bundled inside the APK.

## Permissions

| Permission | Why it is used |
| --- | --- |
| `INTERNET` | Loopback-only connection to the Ultrabar plugin host (`127.0.0.1`) |
| `FOREGROUND_SERVICE` | Keeps the optional plugin bridge alive while the game is in the foreground |
| `FOREGROUND_SERVICE_DATA_SYNC` | Required by Android 14+ for the same foreground service |

The app does not request access to photos, files, location, camera, microphone
or contacts.

## Children's privacy

The app does not collect any data from anyone, including children under 13.

## Third parties

The app does not embed third-party services that receive user data. App store
platforms may collect their own installation and crash diagnostics under their
own privacy policies; that data is not shared with us.

## Changes to this policy

Any change will be published in this file together with an updated date.

## Contact

Questions about this policy can be raised through the repository's issue
tracker: <https://github.com/yaobin-kid/ultrabarx-tanke/issues>

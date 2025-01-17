# RemitState — Flutter sender client

A native Flutter interface backed by the real authenticated Nest API and canonical SSE stream. Not a WebView or static milestone animation.

## Run

Flutter **3.50.1** / Dart **3.14.0** was used locally. Dependencies are locked in pubspec.lock; material_ui is the current SDK-compatible Material package.

```sh
flutter pub get --enforce-lockfile
flutter analyze
flutter test
flutter build bundle --debug

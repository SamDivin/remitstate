# RemitState — Flutter sender client

A native Flutter interface backed by the real authenticated Nest API and canonical SSE stream. Not a WebView or static milestone animation.

## Run

Flutter **3.50.1** / Dart **3.14.0** was used locally. Dependencies are locked in pubspec.lock; material_ui is the current SDK-compatible Material package.

```sh
flutter pub get --enforce-lockfile
flutter analyze
flutter test
flutter build bundle --debug
flutter run --dart-define=API_ORIGIN=https://your-api-origin.example
```

The configured value is the **origin only**, without an /apps or /api suffix. The client appends `/apps/remitstate/api`. Never use your workstation’s localhost as if it were the physical phone’s reachable host. Cleartext HTTP is accepted only through the explicit debug-mode development gate; release code requires HTTPS. Android INTERNET permission is declared. Platform-level cleartext policies and iOS entitlements still require a real installed build; no broad release cleartext bypass is configured.

Sign in as sam or ines with the API’s seeded demo password. Tokens remain process-memory state only and are never persisted to preferences/SQLite or passed in URLs. Restart requires sign-in. Sender identity and scope are enforced by the API. A second browser/operator context advances synthetic funding/dispatch/payout.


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

Streams own separate HTTP transports so cancelling a perpetual response is prompt. On network failure, the UI retains its last snapshot and reconnects; on foreground resume it refreshes canonical SQL. There is no background-OS execution guarantee or hardware-backed-key claim.

## Real HTTP acceptance

From repository root, set ADMIN_DATABASE_URL, TEST_REDIS_URL and optional DART_BIN, then `npm run test:native-http`. The script creates a disposable database, binds Nest to a test port, runs the actual Dart HTTP/SSE client and tears down. It verifies live milestones, payout reference, deterministic refund evidence, sender isolation and token clearing.

Executed: seven Flutter tests, static analysis, debug bundle and actual-server Dart acceptance. Not executed: APK/AAB/IPA signing, physical phone, actual provider transfer/refund, platform background delivery, hardware or biometric claims. No real recipients or funds belong in this demo.

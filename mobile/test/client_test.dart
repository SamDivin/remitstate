import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:remitstate_mobile/client.dart';

void main() {
  test(
    'HTTPS is required unless a caller explicitly opts into development HTTP',
    () {
      expect(() => RemitClient('http://example.com'), throwsArgumentError);
      expect(
        () => RemitClient('https://example.com/apps/remitstate'),
        throwsArgumentError,
      );
      expect(
        () => RemitClient('https://user:password@example.com'),
        throwsArgumentError,
      );
      RemitClient('https://example.com').close();
      RemitClient('http://127.0.0.1:4037', allowInsecure: true).close();
    },
  );
  test(
    'parses canonical SSE snapshots and ignores comments/heartbeats',
    () async {
      final stream = Stream.fromIterable([
        ': heartbeat',
        '',
        'id: 2',
        'event: milestone',
        'data: {"revision":2,"state":"FUNDED"}',
        '',
        'event: milestone',
        'data: {"revision":3,"state":"DISPATCHED"}',
        '',
      ]);
      final events = await decodeEvents(stream).toList();
      expect(events.map((e) => e['revision']), [2, 3]);
    },
  );
  test(
    'session-expired SSE never becomes an apparently successful milestone',
    () async {
      expect(
        decodeEvents(
          Stream.fromIterable(['event: session-expired', 'data: {}', '']),
        ).toList(),
        throwsStateError,
      );
    },
  );
  test('bearer authentication is transient and logout clears it, without token-in-URL', () async {
    final seen = <http.Request>[];
    final client = RemitClient(
      'https://example.com',
      transport: MockClient((r) async {
        seen.add(r);
        if (r.url.path.endsWith('/session') && r.method == 'POST') {
          return http.Response(
            jsonEncode({
              'token': 'test-token-not-real',
              'user': {'id': 'sam'},
            }),
            201,
          );
        }
        return http.Response('{}', 200);
      }),
    );
    await client.login('sam', 'test');
    await client.workspace();
    await client.logout();
    expect(seen[1].headers['Authorization'], 'Bearer test-token-not-real');
    expect(seen.every((r) => !r.url.toString().contains('test-token')), isTrue);
    expect(client.token, isNull);
    client.close();
  });
  test('failed logout still clears transient bearer state', () async {
    final client = RemitClient(
      'https://example.com',
      transport: MockClient(
        (r) async => r.method == 'POST'
            ? http.Response('{"token":"test","user":{}}', 201)
            : http.Response('{"error":"SERVER_UNAVAILABLE"}', 503),
      ),
    );
    await client.login('sam', 'test');
    await expectLater(client.logout(), throwsStateError);
    expect(client.token, isNull);
    client.close();
  });
  test('cancelling an infinite HTTP SSE response completes promptly without an unhandled close error', () async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final client = RemitClient(
      'http://127.0.0.1:${server.port}',
      allowInsecure: true,
    );
    final requests = server.listen((request) async {
      request.response.bufferOutput = false;
      request.response.headers.contentType = ContentType(
        'text',
        'event-stream',
      );
      request.response.write(
        'event: milestone\ndata: {"state":"INITIATED","revision":1}\n\n',
      );
      await request.response.flush();
    });
    final first = Completer<void>();
    final subscription = client.watch('test-transfer').listen((_) {
      if (!first.isCompleted) first.complete();
    });
    try {
      await first.future.timeout(const Duration(seconds: 5));
      await subscription.cancel().timeout(const Duration(seconds: 1));
    } finally {
      await subscription.cancel();
      client.close();
      await requests.cancel();
      await server.close(force: true);
    }
  });
}

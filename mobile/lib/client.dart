import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

/// Tokens are transient process state, never persisted to disk or preferences.
class RemitClient {
  final String origin;
  final http.Client transport;
  String? _token;
  String? get token => _token;
  RemitClient(
    String origin, {
    http.Client? transport,
    bool allowInsecure = false,
  }) : origin = origin.replaceAll(RegExp(r'/$'), ''),
       transport = transport ?? http.Client() {
    final uri = Uri.parse(this.origin);
    if (uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.path.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment ||
        (uri.scheme != 'https' && !(allowInsecure && uri.scheme == 'http'))) {
      throw ArgumentError(
        'Use an HTTPS origin only. HTTP requires explicit development opt-in.',
      );
    }
  }
  Uri _url(String path) => Uri.parse('$origin/apps/remitstate/api$path');
  Map<String, String> get headers => {
    'Content-Type': 'application/json',
    if (_token != null) 'Authorization': 'Bearer $_token',
    'X-Requested-With': 'progression',
  };
  Future<Map<String, dynamic>> call(
    String method,
    String path, {
    Map<String, dynamic>? body,
    String? key,
  }) async {
    final request = http.Request(method, _url(path));
    request.headers.addAll(headers);
    if (key != null) request.headers['Idempotency-Key'] = key;
    if (body != null) request.body = jsonEncode(body);
    final response = await http.Response.fromStream(
      await transport.send(request),
    );
    final decoded = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode >= 400) {
      throw StateError(decoded['error'] as String? ?? 'REQUEST_FAILED');
    }
    return decoded;
  }

  Future<Map<String, dynamic>> login(String user, String password) async {
    final data = await call(
      'POST',
      '/session',
      body: {'userId': user, 'password': password, 'channel': 'mobile'},
    );
    _token = data['token'] as String;
    return data['user'] as Map<String, dynamic>;
  }

  Future<void> logout() async {
    try {
      if (_token != null) await call('DELETE', '/session');
    } finally {
      _token = null;
    }
  }

  Future<Map<String, dynamic>> workspace() => call('GET', '/workspace');
  Future<Map<String, dynamic>> detail(String id) =>
      call('GET', '/transfers/${Uri.encodeComponent(id)}');

  final Set<http.Client> _streams = {};

  /// Each stream owns its transport: cancelling a never-ending SSE response
  /// must abort that connection rather than await an impossible complete body.
  Stream<Map<String, dynamic>> watch(String id) {
    final streamClient = http.Client();
    _streams.add(streamClient);
    StreamSubscription<Map<String, dynamic>>? subscription;
    var cancelled = false;
    late StreamController<Map<String, dynamic>> controller;
    controller = StreamController<Map<String, dynamic>>(
      onListen: () async {
        try {
          final request = http.Request(
            'GET',
            _url('/transfers/${Uri.encodeComponent(id)}/stream'),
          );
          request.headers.addAll({...headers, 'Accept': 'text/event-stream'});
          final response = await streamClient.send(request);
          if (cancelled) return;
          if (response.statusCode != 200) {
            throw StateError('STREAM_HTTP_${response.statusCode}');
          }
          subscription =
              decodeEvents(
                response.stream
                    .transform(utf8.decoder)
                    .transform(const LineSplitter()),
              ).listen(
                (data) {
                  if (!cancelled && !controller.isClosed) controller.add(data);
                },
                onError: (Object error, StackTrace stack) {
                  if (!cancelled && !controller.isClosed) {
                    controller.addError(error, stack);
                  }
                },
                onDone: () {
                  if (!controller.isClosed) unawaited(controller.close());
                },
              );
        } catch (e, stack) {
          if (!cancelled && !controller.isClosed) {
            controller.addError(e, stack);
            unawaited(controller.close());
          }
        }
      },
      onCancel: () {
        cancelled = true;
        _streams.remove(streamClient);
        streamClient.close();
        unawaited(
          (subscription?.cancel() ?? Future<void>.value()).catchError(
            (Object _) {},
          ),
        );
      },
    );
    return controller.stream;
  }

  void close() {
    _token = null;
    for (final stream in _streams.toList()) {
      stream.close();
    }
    _streams.clear();
    transport.close();
  }
}

Stream<Map<String, dynamic>> decodeEvents(Stream<String> lines) async* {
  var event = '', data = <String>[];
  await for (final line in lines) {
    if (line.isEmpty) {
      if (event == 'session-expired') throw StateError('SESSION_EXPIRED');
      if (event == 'milestone' && data.isNotEmpty) {
        yield jsonDecode(data.join('\n')) as Map<String, dynamic>;
      }
      event = '';
      data = [];
    } else if (line.startsWith('event:')) {
      event = line.substring(6).trim();
    } else if (line.startsWith('data:')) {
      data.add(line.substring(5).trimLeft());
    }
  }
}

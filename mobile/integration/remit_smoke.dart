import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:remitstate_mobile/client.dart';

Future<void> main() async {
  final origin = Platform.environment['REMIT_TEST_ORIGIN'];
  if (origin == null) {
    throw StateError(
      'Use scripts/test-native-http.ts to bind a disposable actual server.',
    );
  }
  final sender = RemitClient(origin, allowInsecure: true);
  final ops = RemitClient(origin, allowInsecure: true);
  final other = RemitClient(origin, allowInsecure: true);
  stderr.writeln('NATIVE_HTTP_START');
  final checks = <String>[];
  void check(bool value, String name) {
    if (!value) throw StateError(name);
    checks.add(name);
  }

  Future<Map<String, dynamic>> create(String key) => sender.call(
    'POST',
    '/transfers',
    body: {
      'amount': 76000,
      'currency': 'RWF',
      'destination': 'UG',
      'recipient': 'Fictitious native recipient',
    },

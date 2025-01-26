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
    key: key,
  );
  Future<Map<String, dynamic>> step(
    Map<String, dynamic> t,
    String state,
    Map<String, dynamic> extra,
  ) => ops.call(
    'POST',
    '/transfers/${t['id']}/transition',
    body: {'expectedRevision': t['revision'], 'state': state, ...extra},
    key: 'native-${t['id']}-$state',
  );
  try {
    await sender.login('sam', 'demo-progress2023');
    stderr.writeln('NATIVE_SENDER_AUTHENTICATED');
    await ops.login('ops', 'demo-progress2023');
    await other.login('ines', 'demo-progress2023');
    var transfer = await create('native-create-success');
    final states = <String>[];
    final sub = sender.watch(transfer['id'] as String).listen((t) {
      states.add(t['state'] as String);
    });
    Future<void> observed(String value) async {
      final deadline = DateTime.now().add(const Duration(seconds: 8));
      while (!states.contains(value)) {
        if (DateTime.now().isAfter(deadline)) {
          throw StateError('Missing live native milestone: $value');
        }
        await Future<void>.delayed(const Duration(milliseconds: 30));
      }
    }

    try {

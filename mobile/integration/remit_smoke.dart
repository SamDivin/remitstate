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
      await observed('INITIATED');
      stderr.writeln('NATIVE_STREAM_CONNECTED');
      for (final state in ['FUNDED', 'DISPATCHED', 'SETTLED']) {
        transfer = await step(
          transfer,
          state,
          state == 'SETTLED' ? {'proof': 'SIM-NATIVE-PAYOUT-001'} : {},
        );
        await observed(state);
        stderr.writeln('NATIVE_OBSERVED_$state');
      }
      check(
        states.toSet().containsAll([
          'INITIATED',
          'FUNDED',
          'DISPATCHED',
          'SETTLED',
        ]),
        'Dart client receives real authenticated HTTP/SSE milestones, not injected fixtures',
      );
      check(
        transfer['proof'] == 'SIM-NATIVE-PAYOUT-001',
        'Native sender reads the committed payout reference',
      );
    } finally {
      await sub.cancel().timeout(const Duration(seconds: 2));
      stderr.writeln('NATIVE_STREAM_CANCELLED');
    }
    var failure = await create('native-create-failure');
    for (final state in ['FUNDED', 'DISPATCHED', 'FAILED']) {
      failure = await step(
        failure,
        state,
        state == 'FAILED' ? {'reason': 'Simulated native payout failure'} : {},
      );
    }
    await ops.call('POST', '/refund-dispatch', body: {});
    final refunded = await sender
        .watch(failure['id'] as String)
        .firstWhere((t) => t['state'] == 'REFUNDED')
        .timeout(const Duration(seconds: 8));
    check(
      refunded['refund']['reference'] == 'RF-${failure['id']}' &&
          int.parse('${refunded['refund']['amount']}') == 76000,
      'Native client reads deterministic same-principal refund evidence after real worker dispatch',
    );
    check(
      (await other.workspace())['transfers'].isEmpty as bool,
      'Native second sender sees no first-sender records',
    );
    await sender.logout();
    check(sender.token == null, 'Native logout clears the in-memory bearer');
    stdout.writeln(
      jsonEncode({
        'pass': true,
        'checks': checks,
        'boundary': 'Dart API/SSE client on host VM, real HTTP to disposable SQL/Nest backend. Not physical mobile hardware or live payment rails.',
      }),
    );
  } finally {
    sender.close();
    ops.close();
    other.close();
  }
}

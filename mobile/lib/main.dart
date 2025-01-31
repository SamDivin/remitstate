import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'client.dart';

void main() => runApp(const RemitApp());

class RemitApp extends StatelessWidget {
  const RemitApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'RemitState',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff542b32)),
      scaffoldBackgroundColor: const Color(0xfff4f1eb),
      useMaterial3: true,
    ),
    home: const SenderScreen(),
  );
}

class SenderScreen extends StatefulWidget {
  const SenderScreen({super.key});
  @override
  State<SenderScreen> createState() => _SenderScreenState();
}

class _SenderScreenState extends State<SenderScreen>
    with WidgetsBindingObserver {
  final origin = TextEditingController(
    text: const String.fromEnvironment('API_ORIGIN'),
  );
  final password = TextEditingController();
  final amount = TextEditingController(text: '125000');
  final recipient = TextEditingController(text: 'Demo recipient');
  String userId = 'sam',
      destination = 'KE',
      connection = 'Not connected',
      error = '';
  RemitClient? client;
  Map<String, dynamic>? user, transfer;
  List<dynamic> transfers = [];
  StreamSubscription<Map<String, dynamic>>? events;
  Timer? retry;
  bool busy = false;
  int generation = 0;
  String? pendingKey, pendingBody;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    generation++;
    retry?.cancel();
    events?.cancel();
    client?.close();
    for (final c in [origin, password, amount, recipient]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && user != null) {
      unawaited(
        guard(() async {
          await refresh();
          if (transfer != null) {
            watch(transfer!['id'] as String);
          }
        }),
      );
    }
    if (state == AppLifecycleState.paused) {
      generation++;
      events?.cancel();
      retry?.cancel();
    }
  }

  Future<void> guard(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = e.toString();
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
        });
      }
    }
  }

  Future<void> refresh() async {
    final w = await client!.workspace();
    if (mounted) {
      setState(() {
        transfers = w['transfers'] as List;
      });
    }
  }

  void watch(String id) {
    final current = ++generation;
    retry?.cancel();
    events?.cancel();
    setState(() {
      connection = 'Connecting to committed milestones';
    });
    void reconnect() {
      if (!mounted || current != generation || user == null) return;
      setState(() {
        connection = 'Reconnecting · last snapshot retained';
      });
      retry?.cancel();
      retry = Timer(const Duration(seconds: 2), () {
        if (mounted && current == generation) watch(id);
      });
    }

    events = client!
        .watch(id)
        .listen(
          (snapshot) {
            if (!mounted || current != generation) return;
            setState(() {
              transfer = snapshot;
              connection = 'Live · committed SQL snapshot';
            });
            unawaited(refresh().catchError((_) {}));
          },
          onError: (Object e) {
            if (e.toString().contains('SESSION_EXPIRED') ||
                e.toString().contains('STREAM_HTTP_401')) {
              if (mounted && current == generation) {
                setState(() {
                  error = 'Session expired. Sign in again.';
                  user = null;
                  transfer = null;
                  generation++;
                });
              }
              client?.close();
            } else {
              reconnect();
            }
          },
          onDone: reconnect,
          cancelOnError: true,
        );
  }

  Widget input(
    String title,
    TextEditingController c, {
    bool secret = false,
    bool numeric = false,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: TextField(
      controller: c,
      obscureText: secret,
      keyboardType: numeric ? TextInputType.number : TextInputType.text,
      decoration: InputDecoration(
        labelText: title,
        border: const OutlineInputBorder(),
      ),
    ),
  );
  Widget panel(List<Widget> children) => Card(
    child: Padding(
      padding: const EdgeInsets.all(22),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: children,
      ),
    ),
  );
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('RemitState'),
      actions: [
        if (user != null)
          TextButton(
            onPressed: busy
                ? null
                : () => guard(() async {
                    generation++;
                    retry?.cancel();
                    await events?.cancel();
                    final current = client;
                    setState(() {
                      user = null;
                      transfer = null;
                      transfers = [];
                      pendingKey = null;
                      pendingBody = null;
                    });
                    try {
                      await current?.logout();
                    } finally {
                      current?.close();
                      client = null;
                    }
                  }),
            child: const Text('Sign out'),
          ),
      ],
    ),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 700),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              const Text(
                'MONEY MOVES. UNCERTAINTY SHOULDN’T.',
                style: TextStyle(letterSpacing: 1.4, fontSize: 11),
              ),
              const SizedBox(height: 12),
              const Text(
                'A clear view of every milestone.',
                style: TextStyle(fontSize: 34, height: 1.1),
              ),
              const SizedBox(height: 18),
              const Text(
                'Synthetic rails only. No real funding, FX, bank payout or bank refund confirmation.',
              ),
              const SizedBox(height: 18),
              if (user == null)
                panel([
                  input('API origin · HTTPS outside development', origin),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: userId,
                    items: const [
                      DropdownMenuItem(
                        value: 'sam',
                        child: Text('Sam Divin · sender'),
                      ),
                      DropdownMenuItem(
                        value: 'ines',
                        child: Text('Inès Keza · separate sender'),
                      ),
                    ],
                    onChanged: busy
                        ? null
                        : (v) => setState(() {
                            userId = v!;
                          }),
                  ),
                  const SizedBox(height: 18),
                  input('Demo password', password, secret: true),
                  FilledButton(
                    onPressed: busy
                        ? null
                        : () => guard(() async {
                            final c = RemitClient(
                              origin.text.trim(),
                              allowInsecure: kDebugMode,
                            );
                            try {
                              final u = await c.login(userId, password.text);
                              client?.close();
                              client = c;
                              setState(() {
                                user = u;
                              });
                              password.clear();
                              await refresh();
                            } catch (_) {
                              c.close();
                              rethrow;
                            }
                          }),
                    child: const Text('Enter sender workspace'),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Session token remains in memory only. App restart requires sign-in.',
                  ),
                ])
              else ...[
                panel([
                  Text(
                    user!['name'] as String,
                    style: const TextStyle(fontSize: 22),
                  ),
                  const SizedBox(height: 18),
                  input('Principal · whole RWF', amount, numeric: true),
                  input('Fictitious recipient', recipient),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: destination,
                    items: ['KE', 'UG', 'TZ']
                        .map(
                          (x) => DropdownMenuItem(
                            value: x,
                            child: Text('RW → $x'),
                          ),
                        )
                        .toList(),
                    onChanged: busy
                        ? null
                        : (v) => setState(() {
                            destination = v!;
                          }),
                  ),
                  const SizedBox(height: 18),
                  FilledButton(
                    onPressed: busy
                        ? null
                        : () => guard(() async {
                            final value = int.tryParse(amount.text);
                            if (value == null ||
                                value < 1 ||
                                value > 1000000000) {
                              throw StateError(
                                'Use a whole RWF principal between 1 and 1,000,000,000.',
                              );
                            }
                            final body = {
                              'amount': value,
                              'currency': 'RWF',
                              'destination': destination,
                              'recipient': recipient.text.trim(),
                            };
                            final signature = body.toString();
                            if (pendingBody != signature) {
                              pendingBody = signature;
                              final random = Random.secure();
                              pendingKey = List.generate(
                                24,
                                (_) => random.nextInt(16).toRadixString(16),
                              ).join();
                            }
                            final t = await client!.call(
                              'POST',
                              '/transfers',
                              body: body,
                              key: pendingKey,
                            );
                            pendingKey = null;
                            pendingBody = null;
                            setState(() {
                              transfer = t;
                            });
                            await refresh();
                            watch(t['id'] as String);
                          }),
                    child: const Text('Record transfer intent'),
                  ),
                ]),
                ...transfers.map(
                  (t) => Card(
                    child: ListTile(
                      title: Text('${t['amount']} RWF · ${t['state']}'),
                      subtitle: Text(
                        'RW → ${t['destination']} / ${t['recipient']}',
                      ),
                      trailing: const Icon(Icons.arrow_outward),
                      onTap: () => guard(() async {
                        final snapshot = await client!.detail(
                          t['id'] as String,
                        );
                        setState(() {
                          transfer = snapshot;
                        });
                        watch(t['id'] as String);
                      }),
                    ),
                  ),
                ),
                if (transfer != null)
                  panel([
                    Text(
                      '${transfer!['state']}',
                      style: const TextStyle(fontSize: 27),
                    ),
                    Text(connection),
                    const Divider(height: 30),
                    SelectableText('Transfer ${transfer!['id']}'),
                    Text('Revision ${transfer!['revision']}'),
                    ...((transfer!['milestones'] as List).map(
                      (m) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: CircleAvatar(child: Text('${m['revision']}')),
                        title: Text(m['to_state'] as String),
                        subtitle: Text(
                          '${m['at']}\n${m['proof'] ?? m['reason'] ?? m['actor']}',
                        ),
                      ),
                    )),
                    if (transfer!['proof'] != null)
                      SelectableText(
                        'Simulated payout reference: ${transfer!['proof']}',
                      ),
                    if (transfer!['refund'] != null)
                      SelectableText(
                        'Internal refund credit: ${transfer!['refund']['amount']} RWF\n${transfer!['refund']['reference']}',
                      ),
                  ]),
              ],
              if (busy) const LinearProgressIndicator(),
              if (error.isNotEmpty)
                Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(
                      error,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
                ),
              const SizedBox(height: 18),
              const Text(
                'Sam Divin / Financial systems engineering',
                style: TextStyle(fontSize: 11),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:remitstate_mobile/main.dart';

void main() {
  testWidgets('sender sign-in renders at 360px without layout exceptions', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const RemitApp());
    await tester.pumpAndSettle();
    expect(find.text('Enter sender workspace'), findsOneWidget);
    expect(find.textContaining('Synthetic rails only.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}

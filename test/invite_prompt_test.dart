import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/theme.dart';
import 'package:postbox_game/widgets/invite_prompt.dart';

void main() {
  group('isInviteMoment', () {
    bool moment(int boxes, int points, {bool streak = false}) => isInviteMoment(
        claimedCount: boxes, pointsEarned: points, streakMilestone: streak);

    test('a rare find or a streak milestone', () {
      expect(moment(1, 7), isTrue);
      expect(moment(1, 2, streak: true), isTrue);
    });

    test('not an everyday claim, even of several boxes', () {
      expect(moment(1, 4), isFalse);
      expect(moment(4, 8), isFalse);
      expect(moment(0, 0), isFalse);
    });
  });

  group('InvitePrompt', () {
    late List<(String, String?, String)> shared;
    setUp(() => shared = []);

    Future<void> pump(WidgetTester tester,
        {required Future<String?> Function(String) loadCode,
        ThemeData? theme}) async {
      // A narrow phone, in the app's real theme: its full-width button
      // minimum has blanked cards before.
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: theme ?? AppTheme.light,
        home: Scaffold(
          body: SingleChildScrollView(
            child: InvitePrompt(
              uid: 'me',
              loadCode: loadCode,
              share: ({required uid, required code, required source}) async =>
                  shared.add((uid, code, source)),
            ),
          ),
        ),
      ));
    }

    testWidgets("shares the player's own invite, marked as from a claim",
        (tester) async {
      for (final theme in [AppTheme.light, AppTheme.dark]) {
        shared.clear();
        await pump(tester, loadCode: (_) async => 'ABCD2345', theme: theme);
        expect(tester.takeException(), isNull);
        await tester.tap(find.text('Invite a friend'));
        await tester.pumpAndSettle();
        expect(shared, [('me', 'ABCD2345', 'claim')]);
      }
    });

    testWidgets('still shares when the code cannot be fetched',
        (tester) async {
      await pump(tester, loadCode: (_) async => null);
      await tester.tap(find.text('Invite a friend'));
      await tester.pumpAndSettle();
      expect(shared, [('me', null, 'claim')]);
    });

    testWidgets('a second tap while loading does nothing', (tester) async {
      final code = Completer<String?>();
      await pump(tester, loadCode: (_) => code.future);
      await tester.tap(find.text('Invite a friend'));
      await tester.pump();
      await tester.tap(find.text('Invite a friend'));
      code.complete('ABCD2345');
      await tester.pumpAndSettle();
      expect(shared, hasLength(1));
    });

    testWidgets('a failure says so and can be tried again', (tester) async {
      await pump(tester, loadCode: (_) async => throw StateError('no'));
      await tester.tap(find.text('Invite a friend'));
      await tester.pumpAndSettle();
      expect(find.textContaining("Couldn't open the invite"), findsOneWidget);
      expect(
          tester
              .widget<TextButton>(find.byWidgetPredicate((w) => w is TextButton))
              .onPressed,
          isNotNull);
    });
  });
}

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/avatar/avatar_config.dart';
import 'package:postbox_game/avatar/postie_avatar.dart';
import 'package:postbox_game/friends_screen.dart';
import 'package:postbox_game/leaderboard_screen.dart';
import 'package:postbox_game/theme.dart';

void main() {
  const longName = 'Someone With A Remarkably Long Display Name Indeed';

  Future<void> pump(WidgetTester tester, Widget row, bool dark) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: dark ? AppTheme.dark : AppTheme.light,
      home: Scaffold(body: ListView(children: [row])),
    ));
    expect(tester.takeException(), isNull);
  }

  for (final dark in [false, true]) {
    for (final lifetime in [false, true]) {
      testWidgets(
          'leaderboard row fits a narrow phone (dark $dark, lifetime $lifetime)',
          (tester) async {
        await pump(
          tester,
          LeaderboardEntryTile(
            rank: 100,
            displayName: longName,
            avatar: AvatarConfig.defaultPostie(),
            entryUid: 'u1',
            isCurrentUser: true,
            isLifetime: lifetime,
            valueText:
                lifetime ? '1234 boxes (1.1%) · 5678 pts' : '123 pts',
          ),
          dark,
        );
        expect(find.byType(PostieAvatar), findsOneWidget);
        expect(find.text('100'), findsOneWidget);
      });
    }

    testWidgets('an Added you row shows the avatar (dark $dark)',
        (tester) async {
      await pump(
        tester,
        AddedYouTile(
          displayName: longName,
          avatar: AvatarConfig.defaultPostie(),
          addingBack: false,
          onAddBack: () {},
          onIgnore: () {},
        ),
        dark,
      );
      expect(find.byType(PostieAvatar), findsOneWidget);
    });
  }
}

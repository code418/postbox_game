import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/friends_screen.dart';
import 'package:postbox_game/services/ignored_adders_store.dart';
import 'package:postbox_game/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('IgnoredAddersStore', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    test('ignore, load and unignore round trip', () async {
      expect(await IgnoredAddersStore.load('me'), isEmpty);
      await IgnoredAddersStore.ignore('me', 'stranger');
      expect(await IgnoredAddersStore.load('me'), {'stranger'});
      await IgnoredAddersStore.unignore('me', 'stranger');
      expect(await IgnoredAddersStore.load('me'), isEmpty);
    });

    test("one account's ignores don't apply to another on the same device",
        () async {
      await IgnoredAddersStore.ignore('alice', 'stranger');
      expect(await IgnoredAddersStore.load('bob'), isEmpty);
    });

    test('ignoring the same player twice keeps one entry', () async {
      await IgnoredAddersStore.ignore('me', 'stranger');
      await IgnoredAddersStore.ignore('me', 'stranger');
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList(IgnoredAddersStore.keyFor('me')),
          ['stranger']);
    });

    test('past maxEntries the oldest ignore is dropped', () async {
      // Seed a full list directly rather than making 500 async calls.
      SharedPreferences.setMockInitialValues({
        IgnoredAddersStore.keyFor('me'): [
          for (var i = 0; i < IgnoredAddersStore.maxEntries; i++) 'u$i',
        ],
      });
      await IgnoredAddersStore.ignore('me', 'newest');
      final ignored = await IgnoredAddersStore.load('me');
      expect(ignored, hasLength(IgnoredAddersStore.maxEntries));
      expect(ignored, contains('newest'));
      expect(ignored, isNot(contains('u0')));
      expect(ignored, contains('u1'));
    });

    test('re-ignoring an old entry makes it the newest', () async {
      SharedPreferences.setMockInitialValues({
        IgnoredAddersStore.keyFor('me'): [
          for (var i = 0; i < IgnoredAddersStore.maxEntries; i++) 'u$i',
        ],
      });
      await IgnoredAddersStore.ignore('me', 'u0');
      await IgnoredAddersStore.ignore('me', 'newest');
      final ignored = await IgnoredAddersStore.load('me');
      expect(ignored, contains('u0'));
      expect(ignored, isNot(contains('u1')));
    });
  });

  group('addedYouPending', () {
    test('drops me, existing friends and ignored players, keeping order', () {
      expect(
        addedYouPending(
          ['c', 'me', 'friend', 'a', 'ignored', 'b'],
          me: 'me',
          friends: {'friend'},
          ignored: {'ignored'},
        ),
        ['c', 'a', 'b'],
      );
    });

    test('nothing to hide leaves the list as it is', () {
      expect(
        addedYouPending(['a', 'b'],
            me: null, friends: const {}, ignored: const {}),
        ['a', 'b'],
      );
    });
  });

  group('AddedYouTile', () {
    Finder addBack() => find
        .ancestor(
            of: find.text('Add back'),
            matching: find.bySubtype<ButtonStyleButton>())
        .first;

    // Under the real app theme, whose filled buttons have an infinite
    // minimum width (the default test theme hides that), on a narrow phone.
    // The theme is read inside the test, once the binding exists.
    for (final dark in [false, true]) {
      testWidgets(
          'Ignore and Add back both fit and work under the '
          '${dark ? 'dark' : 'light'} theme', (tester) async {
        tester.view.physicalSize = const Size(960, 1920);
        tester.view.devicePixelRatio = 3; // 320 x 640 logical
        addTearDown(tester.view.reset);
        var ignored = 0;
        var addedBack = 0;
        await tester.pumpWidget(MaterialApp(
          theme: dark ? AppTheme.dark : AppTheme.light,
          home: Scaffold(
            body: ListView(children: [
              AddedYouTile(
                displayName:
                    'Someone With A Remarkably Long Display Name Indeed',
                addingBack: false,
                onAddBack: () => addedBack++,
                onIgnore: () => ignored++,
              ),
            ]),
          ),
        ));
        expect(tester.takeException(), isNull);

        await tester.tap(find.byTooltip('Ignore'));
        await tester.tap(addBack());
        expect(ignored, 1);
        expect(addedBack, 1);
      });
    }

    testWidgets('shows "A player" when there is no display name',
        (tester) async {
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: AddedYouTile(
            displayName: '  ',
            addingBack: false,
            onAddBack: () {},
            onIgnore: () {},
          ),
        ),
      ));
      expect(find.text('A player'), findsOneWidget);
    });

    testWidgets('Add back is disabled while the add is in flight',
        (tester) async {
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: AddedYouTile(
            displayName: 'Pat',
            addingBack: true,
            onAddBack: () {},
            onIgnore: () {},
          ),
        ),
      ));
      expect(tester.widget<ButtonStyleButton>(addBack()).enabled, isFalse);
    });
  });
}

import 'package:material_ui/material_ui.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/services/notification_taps.dart';

void main() {
  setUp(NotificationTaps.take);

  group('NotificationTaps', () {
    test('parks a destination until it is taken, once', () {
      final before = NotificationTaps.signal.value;
      NotificationTaps.opened('scores');
      expect(NotificationTaps.signal.value, before + 1);
      expect(NotificationTaps.take(), NotificationTarget.scores);
      expect(NotificationTaps.take(), isNull);
    });

    test('the latest of two taps wins', () {
      NotificationTaps.opened('scores');
      NotificationTaps.opened('friends');
      expect(NotificationTaps.take(), NotificationTarget.friends);
    });

    test('ignores pushes without a destination it knows', () {
      final before = NotificationTaps.signal.value;
      for (final raw in [null, '', 'Claim', 'somewhere-new', 3]) {
        NotificationTaps.opened(raw);
      }
      expect(NotificationTaps.signal.value, before);
      expect(NotificationTaps.take(), isNull);
    });

    test('reads the payload of a banner the app drew itself', () {
      NotificationTaps.onLocalTap(const NotificationResponse(
        notificationResponseType: NotificationResponseType.selectedNotification,
        payload: 'claim',
      ));
      expect(NotificationTaps.take(), NotificationTarget.claim);
    });
  });

  group('popToHome', () {
    Future<NavigatorState> open(WidgetTester tester, List<Widget> pages) async {
      final key = GlobalKey<NavigatorState>();
      await tester.pumpWidget(
          MaterialApp(navigatorKey: key, home: const Text('home')));
      for (final page in pages) {
        key.currentState!.push(MaterialPageRoute<void>(builder: (_) => page));
        await tester.pumpAndSettle();
      }
      return key.currentState!;
    }

    testWidgets('closes ordinary screens', (tester) async {
      final nav =
          await open(tester, const [Text('settings'), Text('privacy')]);
      popToHome(nav);
      await tester.pumpAndSettle();
      expect(find.text('home'), findsOneWidget);
    });

    testWidgets('leaves a route in progress open', (tester) async {
      final nav = await open(tester, const [
        PopScope(canPop: false, child: Text('walking')),
        Text('on top'),
      ]);
      popToHome(nav);
      await tester.pumpAndSettle();
      expect(find.text('walking'), findsOneWidget);
      expect(find.text('on top'), findsNothing);
    });
  });
}

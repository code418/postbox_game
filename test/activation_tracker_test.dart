import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/services/activation_tracker.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('isFirstEverClaim', () {
    bool first(int unique, int lifetime, {int boxes = 1, int earned = 2}) =>
        isFirstEverClaim(
          {'uniquePostboxesClaimed': unique, 'lifetimePoints': lifetime},
          claimedCount: boxes,
          earnedPoints: earned,
        );

    test('is true for a first claim, of one box or several', () {
      expect(first(1, 2), isTrue);
      expect(first(3, 8, boxes: 3, earned: 8), isTrue);
    });

    test('is false once the player has other boxes', () {
      expect(first(2, 4), isFalse);
    });

    test('is false for the same single box claimed again another day', () {
      expect(first(1, 4), isFalse);
    });

    test('is false when the totals are missing', () {
      expect(isFirstEverClaim({}, claimedCount: 1, earnedPoints: 2), isFalse);
    });
  });

  group('ActivationTracker', () {
    setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));
    final day0 = DateTime(2027, 1, 4, 9);

    Future<int?> claim(String uid, {bool first = false, int day = 0}) =>
        ActivationTracker.recordClaim(uid,
            isFirst: first, now: day0.add(Duration(days: day)));

    test('reports the third claim once, with the days it took', () async {
      expect(await claim('a', first: true), isNull);
      expect(await claim('a', day: 1), isNull);
      expect(await claim('a', day: 4), 4);
      expect(await claim('a', day: 5), isNull);
    });

    test('never counts a player whose first claim was elsewhere', () async {
      for (var i = 0; i < 5; i++) {
        expect(await claim('old', day: i), isNull);
      }
    });

    test('keeps accounts on one device apart', () async {
      await claim('a', first: true);
      await claim('a', day: 1);
      await claim('b', first: true);
      expect(await claim('b', day: 1), isNull);
      expect(await claim('a', day: 2), 2);
    });

    test('a clock set back gives 0 days, not a negative number', () async {
      await claim('a', first: true, day: 3);
      await claim('a', day: 3);
      expect(await claim('a', day: 1), 0);
    });
  });
}

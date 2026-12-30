import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/services/install_referrer.dart';
import 'package:postbox_game/services/pending_invite_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('inviteCodeFromReferrer', () {
    test("reads the invite page's link, encoded or not", () {
      const plain = 'utm_source=invite&utm_medium=referral&invite_code=ABCD2345';
      expect(inviteCodeFromReferrer(plain), 'ABCD2345');
      expect(inviteCodeFromReferrer(Uri.encodeComponent(plain)), 'ABCD2345');
    });

    test('ignores every other way of installing', () {
      for (final other in [
        null,
        '',
        'utm_source=google-play&utm_medium=organic',
        'utm_source=invite&utm_medium=referral',
        'invite_code=NOPE',
        'invite_code=%ZZ',
        '%ZZ',
      ]) {
        expect(inviteCodeFromReferrer(other), isNull, reason: '$other');
      }
    });
  });

  group('InstallReferrer.checkOnce', () {
    const channel = MethodChannel(InstallReferrer.name);
    final now = DateTime(2027, 1, 10);
    late int asked;

    void playAnswers(Object? Function() answer) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
        expect(call.method, InstallReferrer.method);
        asked++;
        return answer();
      });
    }

    Map<String, Object> installed(Duration ago) => {
          'referrer': 'utm_source=invite&invite_code=ABCD2345',
          'installBeginSeconds':
              now.subtract(ago).millisecondsSinceEpoch ~/ 1000,
        };

    setUp(() {
      asked = 0;
      SharedPreferences.setMockInitialValues(<String, Object>{});
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
    });
    tearDown(() {
      debugDefaultTargetPlatformOverride = null;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, null);
    });

    test('parks the code from a fresh install, and asks only once', () async {
      playAnswers(() => installed(const Duration(minutes: 5)));
      await InstallReferrer.checkOnce(now: now);
      expect(await PendingInviteStore.take(now: now), 'ABCD2345');
      await InstallReferrer.checkOnce(now: now);
      expect(asked, 1);
      expect(await PendingInviteStore.take(now: now), isNull);
    });

    test('ignores an old install that has only now updated', () async {
      playAnswers(() => installed(const Duration(days: 30)));
      await InstallReferrer.checkOnce(now: now);
      expect(await PendingInviteStore.take(now: now), isNull);
    });

    test('leaves a link tapped since installing alone', () async {
      await PendingInviteStore.save('WXYZ6789', now: now);
      playAnswers(() => installed(const Duration(minutes: 5)));
      await InstallReferrer.checkOnce(now: now);
      expect(await PendingInviteStore.take(now: now), 'WXYZ6789');
    });

    test('asks again after a passing failure, not after a final one',
        () async {
      playAnswers(() => throw PlatformException(code: 'unavailable'));
      await InstallReferrer.checkOnce(now: now);
      await InstallReferrer.checkOnce(now: now);
      expect(asked, 2);
      playAnswers(
          () => throw PlatformException(code: InstallReferrer.unsupported));
      await InstallReferrer.checkOnce(now: now);
      await InstallReferrer.checkOnce(now: now);
      expect(asked, 3);
    });

    test('does nothing on iPhone', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      playAnswers(() => installed(Duration.zero));
      await InstallReferrer.checkOnce(now: now);
      expect(asked, 0);
    });
  });
}

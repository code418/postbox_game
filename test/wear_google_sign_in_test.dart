// Google sign-in on the Wear OS watch.
//
// History, because each fix here was invisible until a watch was in hand:
//
// 1. google_sign_in 7's `authenticate()` always runs Credential Manager's
//    "button flow" (GetSignInWithGoogleOption), which never finds a credential
//    on Wear OS. Crashlytics issue 5bca9fbc had every event on a watch, so
//    every watch sign-in from the May 2026 move off google_sign_in 6 failed.
// 2. Its replacement, `attemptLightweightAuthentication()`, asks for accounts
//    that already used the app first and only falls back to every account
//    when that first request quietly finds nothing. On a phone it does. On a
//    watch, Google shows a "Choose a sign in" picker with no accounts in it,
//    and leaving that picker is a cancellation, so the fallback never ran: a
//    player new to the app could not sign in at all, and nothing was logged.
//    Reproduced on a Wear OS 5 emulator with Play services 26.46 (Dec 2026).
// 3. Asking Credential Manager for every account lists it, but on that
//    emulator tapping Continue crashed Play services for every account and
//    option tried: its picker opens a consent screen that only phones have.
//
// So the watch uses the legacy Google Sign-In API over the
// `postbox_game/google_id_token` channel, and never touches google_sign_in's
// flows. These tests pin the Dart half; the Kotlin's sign-in options and
// status-code mapping are pinned by GoogleIdTokenChannelTest.kt.

import 'dart:async';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:postbox_game/services/crashlytics_helper.dart';
import 'package:postbox_game/user_repository.dart';

const _channel = MethodChannel('postbox_game/google_id_token');

/// The Firebase Auth web OAuth client: the audience Firebase checks the ID
/// token against. Copied by hand from google-services.json (client_type 3).
const _webClientId =
    '176793005702-7lgiqssuu8i9p5ijn031kbv0tqlptvfg.apps.googleusercontent.com';

/// Fails the test if anything reaches for google_sign_in's own flows: both
/// are broken on a watch (see the header).
class _NoGoogleSignInFlows extends Fake implements GoogleSignIn {
  @override
  Future<GoogleSignInAccount?>? attemptLightweightAuthentication({
    bool reportAllExceptions = false,
  }) =>
      fail('the watch must not use attemptLightweightAuthentication(): its '
          'first, returning-accounts-only request strands new players');

  @override
  Future<GoogleSignInAccount> authenticate({
    List<String> scopeHint = const [],
  }) =>
      fail('the watch must not use the button flow (authenticate())');

  @override
  Future<void> signOut() async {}
}

/// Records the credential Firebase is asked to sign in with.
class _RecordingAuth extends MockFirebaseAuth {
  _RecordingAuth() : super(mockUser: MockUser(uid: 'w1'));

  final credentials = <AuthCredential?>[];

  @override
  Future<UserCredential> signInWithCredential(AuthCredential? credential) {
    credentials.add(credential);
    return super.signInWithCredential(credential);
  }
}

class _FakeCrashlytics extends Fake implements FirebaseCrashlytics {
  final reasons = <Object?>[];

  @override
  Future<void> recordError(
    dynamic exception,
    StackTrace? stack, {
    dynamic reason,
    Iterable<Object> information = const [],
    bool? printDetails,
    bool fatal = false,
  }) async =>
      reasons.add(reason);
}

void main() {
  late _FakeCrashlytics crashlytics;
  late List<MethodCall> calls;

  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    setupFirebaseCoreMocks();
    await Firebase.initializeApp();
  });

  setUp(() {
    CrashlyticsHelper.resetForTest();
    crashlytics = _FakeCrashlytics();
    CrashlyticsHelper.instance = crashlytics;
    calls = [];
  });

  tearDown(() {
    CrashlyticsHelper.resetForTest();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(_channel, null);
  });

  /// Answers the native side with [reply], or throws [error] from it.
  void nativeAnswers({Object? reply, PlatformException? error}) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(_channel, (call) async {
      calls.add(call);
      if (error != null) throw error;
      return reply;
    });
  }

  UserRepository repo({MockFirebaseAuth? auth, bool isWatch = true}) =>
      UserRepository(
        firebaseAuth: auth ?? MockFirebaseAuth(mockUser: MockUser(uid: 'w1')),
        googleSignin: _NoGoogleSignInFlows(),
        firestore: FakeFirebaseFirestore(),
        isWeb: false,
        isWatch: isWatch,
      );

  test('signs in to Firebase with the ID token of the account picked',
      () async {
    final auth = _RecordingAuth();
    nativeAnswers(reply: {'idToken': 'watch-id-token'});

    final user = await repo(auth: auth).signInWithGoogleOnWatch();

    expect(user?.uid, 'w1');
    expect(calls, hasLength(1));
    expect(calls.single.method, 'getGoogleIdToken');
    expect(calls.single.arguments, {'serverClientId': _webClientId});
    expect(auth.credentials, hasLength(1));
    final credential = auth.credentials.single as OAuthCredential;
    expect(credential.providerId, 'google.com');
    expect(credential.idToken, 'watch-id-token');
    expect(crashlytics.reasons, isEmpty);
  });

  test('backing out of the picker returns to idle, and is recorded', () async {
    // Recorded because this is exactly how the stranded-new-player bug
    // looked from outside: lots of backing out, no errors. Backing out of
    // Wear's own add-account screen, on a watch with no Google account, is a
    // cancellation too.
    for (final code in ['canceled', 'interrupted']) {
      nativeAnswers(error: PlatformException(code: code));
      expect(await repo().signInWithGoogleOnWatch(), isNull, reason: code);
    }
    expect(crashlytics.reasons, [
      'google_sign_in_wear:canceled',
      'google_sign_in_wear:interrupted',
    ]);
  });

  test('a provider configuration failure keeps its own advice', () async {
    nativeAnswers(error: PlatformException(code: 'provider_configuration'));

    await expectLater(
      repo().signInWithGoogleOnWatch(),
      throwsA(isA<GoogleSignInException>().having((e) => e.code, 'code',
          GoogleSignInExceptionCode.providerConfigurationError)),
    );
    expect(crashlytics.reasons, ['google_sign_in_wear:provider_configuration']);
  });

  test('any other failure is rethrown as a generic one and recorded', () async {
    nativeAnswers(error: PlatformException(code: 'unknown', message: 'boom'));

    await expectLater(
      repo().signInWithGoogleOnWatch(),
      throwsA(isA<GoogleSignInException>()
          .having((e) => e.code, 'code', GoogleSignInExceptionCode.unknownError)
          .having(isNoGoogleAccountOnDevice, 'isNoGoogleAccountOnDevice',
              isFalse)),
    );
    expect(crashlytics.reasons, ['google_sign_in_wear:unknown']);
  });

  test('a reply without an ID token fails instead of signing in', () async {
    final auth = _RecordingAuth();
    nativeAnswers(reply: {'idToken': null});

    await expectLater(
      repo(auth: auth).signInWithGoogleOnWatch(),
      throwsA(isA<GoogleSignInException>().having(
          (e) => e.code, 'code', GoogleSignInExceptionCode.unknownError)),
    );
    expect(auth.credentials, isEmpty);
    expect(crashlytics.reasons, ['google_sign_in_wear:missing_token']);
  });

  group('signing out', () {
    // Google Sign-In remembers the account an app last signed in with and
    // hands it straight back next time, so without this a watch with two
    // accounts could never switch.
    test('on the watch, also forgets the Google account', () async {
      final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser());
      nativeAnswers(reply: true);

      await repo(auth: auth).signOut();

      expect(auth.currentUser, isNull);
      expect(calls.map((c) => c.method), ['signOut']);
    });

    test('on the phone, leaves the watch channel alone', () async {
      nativeAnswers(reply: true);

      await repo(isWatch: false).signOut();

      expect(calls, isEmpty);
    });

    testWidgets('a Google sign-out that never answers still signs out',
        (tester) async {
      final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser());
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(
              _channel, (call) => Completer<Object?>().future);

      var finished = false;
      unawaited(repo(auth: auth).signOut().then((_) => finished = true));
      await tester.pump(const Duration(seconds: 6));

      expect(finished, isTrue);
      expect(auth.currentUser, isNull);
      expect(crashlytics.reasons, ['google_sign_in_wear:sign_out_failed']);
    });
  });
}

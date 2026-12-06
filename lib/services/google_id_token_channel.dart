import 'package:flutter/services.dart';
import 'package:postbox_game/oauth_client_ids.dart';

/// Google sign-in for the Wear OS watch, through the legacy Google Sign-In API
/// rather than Credential Manager; see [UserRepository.signInWithGoogleOnWatch]
/// for why.
///
/// Answered by android/app/src/main/kotlin/.../GoogleIdTokenChannel.kt.
/// `test/cross_language_sync_test.dart` keeps the names and codes below in
/// step with it.
abstract final class GoogleIdTokenChannel {
  static const name = 'postbox_game/google_id_token';
  static const method = 'getGoogleIdToken';
  static const signOutMethod = 'signOut';

  /// [PlatformException.code]s the Kotlin sends when the request fails.
  /// Anything else (`unknown`) is a generic failure.
  static const canceled = 'canceled';
  static const interrupted = 'interrupted';
  static const providerConfiguration = 'provider_configuration';

  static const _channel = MethodChannel(name);

  /// The ID token of the account the player picks, minted for the Firebase
  /// Auth web client ([webClientId]) so `signInWithCredential` accepts it.
  /// Null only if the platform replied without one. Failures throw
  /// [PlatformException] with one of the codes above.
  static Future<String?> requestIdToken() async {
    final reply = await _channel.invokeMapMethod<String, Object?>(
      method,
      {'serverClientId': webClientId},
    );
    return reply?['idToken'] as String?;
  }

  /// Makes Google forget the account the watch last signed in with. Without
  /// it the next sign-in hands that account straight back, so a watch with
  /// two accounts could never switch.
  static Future<void> signOut() => _channel.invokeMethod<void>(signOutMethod);
}

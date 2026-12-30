import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:postbox_game/analytics_service.dart';
import 'package:postbox_game/deep_links.dart';
import 'package:postbox_game/services/pending_invite_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The query key web/invite.html puts the code under in the Play Store link.
const String kReferrerInviteKey = 'invite_code';

/// The invite code in a Play install [referrer]
/// (`utm_source=invite&utm_medium=referral&invite_code=ABCD2345`), or null.
/// Tolerates a referrer handed over still percent-encoded.
String? inviteCodeFromReferrer(String? referrer) {
  if (referrer == null || referrer.isEmpty) return null;
  try {
    final query =
        referrer.contains('=') ? referrer : Uri.decodeComponent(referrer);
    return normaliseInviteCode(Uri.splitQueryString(query)[kReferrerInviteKey]);
  } catch (_) {
    return null; // Malformed percent-encoding: anyone can write a referrer.
  }
}

/// Picks up the invite a new Android player installed the app from, so they
/// are asked to add the friend without having to find the link again. iOS
/// has no equivalent. Answered by InstallReferrerChannel.kt.
abstract final class InstallReferrer {
  static const name = 'postbox_game/install_referrer';
  static const method = 'getInstallReferrer';

  /// The [PlatformException.code] for a device that will never have an answer.
  static const unsupported = 'unsupported';

  static const _channel = MethodChannel(name);
  static const _keyChecked = 'install_referrer_checked';

  /// Reads the referrer, once per install, and parks any invite code it
  /// holds. Best-effort: on a passing failure it asks again next launch.
  static Future<void> checkOnce({DateTime? now}) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(_keyChecked) ?? false) return;
      final Map<String, Object?>? reply;
      try {
        reply = await _channel.invokeMapMethod<String, Object?>(method);
      } on PlatformException catch (e) {
        if (e.code == unsupported) await prefs.setBool(_keyChecked, true);
        return;
      }
      await prefs.setBool(_keyChecked, true);
      final code = inviteCodeFromReferrer(reply?['referrer'] as String?);
      if (code == null) return;
      // Play keeps the referrer for 90 days, so an existing player updating
      // to the first build that reads it could be shown a stale invite.
      final installed = DateTime.fromMillisecondsSinceEpoch(
          ((reply?['installBeginSeconds'] as num?)?.toInt() ?? 0) * 1000);
      if ((now ?? DateTime.now()).difference(installed) >
          PendingInviteStore.maxAge) {
        return;
      }
      // A link tapped since installing is the more recent choice.
      if (await PendingInviteStore.hasPending()) return;
      unawaited(Analytics.inviteLinkOpened(source: 'install'));
      await PendingInviteStore.save(code, now: now);
    } catch (_) {
      // Includes MissingPluginException. The link still works by hand.
    }
  }
}

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:postbox_game/analytics_service.dart';
import 'package:postbox_game/deep_links.dart';
import 'package:share_plus/share_plus.dart';

/// Play Store listing for the app, built from the Android applicationId.
const String _playStoreUrl =
    'https://play.google.com/store/apps/details?id=com.code418.postbox_game';

/// App Store listing, on the same `invite` campaign as web/invite.html. Keep the
/// /gb/ storefront: apps.apple.com 404s on desktop without one.
const String _appStoreUrl =
    'https://apps.apple.com/gb/app/the-postbox-game/id6819213888'
    '?pt=129562838&ct=invite&mt=8';

/// Builds the invite message shared via the OS share sheet.
///
/// With the sender's invite [code] it is one link: tapping it opens the app
/// (or the invite page, which picks the right store) and adds the two players
/// as friends both ways. The code is spelled out too, for anyone who installs
/// first and has to type it.
///
/// Without a code (offline, or the invite backend unreachable) it falls back
/// to the [uid] plus both store links, labelled. The recipient's phone is
/// unknown, so the sender's own store comes first ([platform], defaulting to
/// this device), since friends tend to share a platform.
String buildInviteMessage(String uid, {String? code, TargetPlatform? platform}) {
  if (code != null) {
    return "Join me on The Postbox Game! Hunt down Britain's historic "
        'postboxes, claim them for points and climb the leaderboards.\n\n'
        'Tap to add me as a friend: ${inviteUrlFor(code)}\n\n'
        'Or enter my invite code in Friends: ${formatInviteCode(code)}';
  }
  final ios = (platform ?? defaultTargetPlatform) == TargetPlatform.iOS;
  const iphone = 'iPhone: $_appStoreUrl';
  const android = 'Android: $_playStoreUrl';
  return "Join me on Postbox Game! Hunt down Britain's historic postboxes, "
      'claim them for points and climb the leaderboards.\n\n'
      'Add me as a friend with my UID: $uid\n\n'
      '${ios ? '$iphone\n$android' : '$android\n$iphone'}';
}

/// Opens the system share sheet with the player's own invite.
///
/// This is a private message to someone the player knows, unlike a share
/// card: accepting it makes the two friends both ways, so it must never be
/// put on anything public. [source] says which button it came from
/// (`friends`, `claim`), for the `share` event.
Future<void> shareInvite({
  required String uid,
  required String? code,
  required String source,
}) async {
  final result = await SharePlus.instance.share(
    ShareParams(
        text: buildInviteMessage(uid, code: code),
        subject: 'The Postbox Game'),
  );
  if (result.status == ShareResultStatus.success ||
      result.status == ShareResultStatus.unavailable) {
    unawaited(Analytics.share(
      contentType: 'invite',
      itemId: code != null ? 'invite_link' : 'uid',
      method: result.raw.isNotEmpty ? result.raw : 'unknown',
      source: source,
    ));
  }
}

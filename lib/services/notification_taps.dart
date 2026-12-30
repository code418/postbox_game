import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:postbox_game/analytics_service.dart';

/// Where a tapped notification takes the player. The names are the `target`
/// values the server puts in the push (`PushTarget` in
/// functions/src/_notifications.ts), pinned by cross_language_sync_test.dart.
enum NotificationTarget {
  claim,
  scores,
  friends,
  unpacked;

  /// Null for a missing or unknown name: a push from before targets existed,
  /// or from a newer server. The app then opens as it always did.
  static NotificationTarget? parse(Object? raw) {
    for (final t in values) {
      if (t.name == raw) return t;
    }
    return null;
  }
}

/// Holds the last notification tap until a signed-in Home can act on it.
///
/// A tap can start the app cold, or find it signed out, so like an invite
/// link (`PendingInviteStore`) the destination is parked and Home takes it
/// once it mounts. In memory only: unlike an invite, a tap that never got as
/// far as Home isn't worth honouring the next day.
class NotificationTaps {
  NotificationTaps._();

  /// The push data key, and the local notification's payload.
  static const String dataKey = 'target';

  static NotificationTarget? _pending;

  /// Bumped on every tap, so a Home that is already up can react.
  static final ValueNotifier<int> signal = ValueNotifier<int>(0);

  /// Starts listening for taps. Call once, from main(), before runApp: a tap
  /// that launched the app is only offered at startup.
  static Future<void> init() async {
    if (kIsWeb) return;
    try {
      // The app was in the background.
      FirebaseMessaging.onMessageOpenedApp
          .listen((m) => opened(m.data[dataKey]));
      // The tap launched the app.
      final launch = await FirebaseMessaging.instance.getInitialMessage();
      if (launch != null) opened(launch.data[dataKey]);
      // Same, for a banner this app drew itself (Android, app open).
      final local = await FlutterLocalNotificationsPlugin()
          .getNotificationAppLaunchDetails();
      if (local?.didNotificationLaunchApp ?? false) {
        opened(local?.notificationResponse?.payload);
      }
    } catch (_) {
      // Unsupported here: a tap just opens the app.
    }
  }

  /// A tap on a notification this app drew itself.
  static void onLocalTap(NotificationResponse response) =>
      opened(response.payload);

  static void opened(Object? raw) {
    final target = NotificationTarget.parse(raw);
    if (target == null) return;
    unawaited(Analytics.notificationOpened(target: target.name));
    _pending = target;
    signal.value++;
  }

  /// The parked destination, cleared so each tap is acted on once.
  static NotificationTarget? take() {
    final target = _pending;
    _pending = null;
    return target;
  }
}

/// Closes whatever is open above Home so the destination can be seen, but
/// stops at a screen that guards its own exit: a player walking a route
/// mustn't lose it to a tapped banner. (`popUntil` alone ignores the guard.)
void popToHome(NavigatorState navigator) => navigator.popUntil((route) =>
    route.isFirst ||
    route.popDisposition == RoutePopDisposition.doNotPop);

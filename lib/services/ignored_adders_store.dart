import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Players this account chose to ignore in the Friends tab's "Added you"
/// list, so they stop being offered as an add-back.
///
/// Kept on this device only. It must not go on `users/{uid}`, which every
/// signed-in player can read: the ignored player could see it there. The cost
/// is that an ignored player shows up again after a reinstall, on another
/// phone, or on the web app.
///
/// SharedPreferences is shared by every account on the device, so the list is
/// keyed by uid. Ignoring is a convenience: every method swallows storage
/// errors rather than throwing into the UI.
class IgnoredAddersStore {
  /// Oldest entries are dropped past this, so the list can't grow forever.
  static const int maxEntries = 500;

  @visibleForTesting
  static String keyFor(String uid) => 'ignored_adders_$uid';

  static Future<Set<String>> load(String uid) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return (prefs.getStringList(keyFor(uid)) ?? const []).toSet();
    } catch (_) {
      return <String>{};
    }
  }

  /// Adds [otherUid] as the newest entry (moving it there if already present).
  static Future<void> ignore(String uid, String otherUid) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = (prefs.getStringList(keyFor(uid)) ?? const <String>[])
          .where((u) => u != otherUid)
          .toList()
        ..add(otherUid);
      final kept = list.length > maxEntries
          ? list.sublist(list.length - maxEntries)
          : list;
      await prefs.setStringList(keyFor(uid), kept);
    } catch (_) {}
  }

  static Future<void> unignore(String uid, String otherUid) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList(keyFor(uid));
      if (list == null || !list.contains(otherUid)) return;
      await prefs.setStringList(
          keyFor(uid), list.where((u) => u != otherUid).toList());
    } catch (_) {}
  }
}

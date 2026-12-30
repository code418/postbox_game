import 'package:shared_preferences/shared_preferences.dart';

/// Whether the claim just made was the account's first ever, judged from the
/// `users/{uid}` totals read straight after it.
///
/// Both totals are needed. A player who keeps claiming the same single box
/// has one unique box for ever, so on uniques alone every day's claim looked
/// like a first; their lifetime points give the earlier claims away.
bool isFirstEverClaim(
  Map<String, dynamic> userDoc, {
  required int claimedCount,
  required int earnedPoints,
}) {
  final unique = (userDoc['uniquePostboxesClaimed'] as num?)?.toInt() ?? 0;
  final lifetime = (userDoc['lifetimePoints'] as num?)?.toInt() ?? 0;
  return unique > 0 && unique <= claimedCount && lifetime <= earnedPoints;
}

/// Counts a new player's claims up to the third, the point where trying the
/// game becomes playing it (docs/marketing-plan.md §13).
///
/// One scan is one claim, however many boxes it took. The count lives on this
/// device, keyed by account, and starts only at a first claim made here: a
/// player who was already past that is never counted, so an old account can't
/// turn up in the funnel as a new one. Claims made on a watch, in a car or
/// settled later from the offline outbox don't come through here.
class ActivationTracker {
  static const int target = 3;

  static String _countKey(String uid) => 'activation_claims_$uid';
  static String _startKey(String uid) => 'activation_first_claim_ms_$uid';

  /// Records one claim. Returns the days since the first claim when this was
  /// the third, and null every other time.
  static Future<int?> recordClaim(
    String uid, {
    required bool isFirst,
    DateTime? now,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final at = now ?? DateTime.now();
    if (isFirst) {
      await prefs.setInt(_countKey(uid), 1);
      await prefs.setInt(_startKey(uid), at.millisecondsSinceEpoch);
      return null;
    }
    final count = prefs.getInt(_countKey(uid));
    final startMs = prefs.getInt(_startKey(uid));
    if (count == null || startMs == null || count >= target) return null;
    await prefs.setInt(_countKey(uid), count + 1);
    if (count + 1 < target) return null;
    final days =
        at.difference(DateTime.fromMillisecondsSinceEpoch(startMs)).inDays;
    return days < 0 ? 0 : days;
  }
}

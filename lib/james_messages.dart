import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:postbox_game/remote_config_service.dart';

// ─────────────────────────────────────────────────────────────────────────────
// i18n NOTE (future)
// When adding localisation, replace JamesMessage.resolve() with an
// AppLocalizations lookup keyed by [key] (ARB-compatible camelCase names).
// Dynamic string functions (e.g. nearbyFound) become Intl.message() calls
// with named arguments. Until then, all strings live here as Dart literals.
// ─────────────────────────────────────────────────────────────────────────────

final _random = Random();

/// A fixed message or a pool of variant messages for Postman James.
///
/// Call [resolve] at display time to get a string. If multiple variants are
/// defined, one is chosen at random... keeping James from feeling repetitive.
/// The [key] is an ARB-compatible name reserved for the future i18n migration.
class JamesMessage {
  const JamesMessage(this.key, this._variants);

  final String key;
  final List<String> _variants;

  /// Returns the single string, or a randomly chosen variant.
  String resolve() => _variants.length == 1
      ? _variants.first
      : _variants[_random.nextInt(_variants.length)];
}

/// All Postman James messages... single source of truth.
///
/// Fixed messages use a one-element list; variant pools use multiple elements.
/// Dynamic messages (requiring runtime data) are plain static String functions.
abstract final class JamesMessages {
  JamesMessages._();

  // ── Navigation tab hints (fixed, one per tab) ───────────────────────────

  static const navNearby = JamesMessage(
    'jamesNavNearby',
    [
      "Nothing like a good wander. The compass shows roughly where postboxes "
          "are... no exact locations, mind.",
      "There is nothing, and I mean nothing, I like more than being on the "
          "lookout for postboxes. I love it.",
      "Impress your friends and loved ones by finding nearby postboxes!",
      "The excitement and anticipation of seeing one of those red beauties "
          "is overwhelming"
    ],
  );

  static const navClaim = JamesMessage(
    'jamesNavClaim',
    [
      "Found one? Get close and claim it. Rarer cyphers are worth more points.",
      "A postbox can only be claimed once a day. I do not make the rules I just "
          "enforce them",
      "Can you actually see a postbox? Not that I am saying you are a liar "
          "or anything"
    ],
  );

  static const navScores = JamesMessage(
    'jamesNavScores',
    [
      "Daily, weekly, monthly... see how you stack up against the competition. "
          "The only thing better than spotting postboxes is knowing you have "
          "spotted more than your friends",
      "You might be top, or even bottom, of the heap today. But there is always tomorrow",
      "There is no prize for second place... or first place for that matter"
    ],
  );

  static const navFriends = JamesMessage(
    'jamesNavFriends',
    [
      "Add friends by UID to see them here. You do not have to do this alone.",
      "Colour the map with your friends. Seize their territory!",
      "If you do not share the fun with your friends, maybe they'll stop looking "
          "at you like you are a crazy person",
      "Don't have any friends? Try hanging out with your local postie."
    ],
  );

  static const navHistory = JamesMessage(
    'jamesNavHistory',
    [
      "Admiring your handiwork, are we? Every pin is somewhere you've been.",
      "A walk down memory lane... or should I say, pillar-box lane.",
      "Today, this week, this month, all-time. See where you have roamed.",
      "Oh, such beautiful postboxes you have seen..."
    ],
  );

  static const navFriendsLeaderboard = JamesMessage(
    'jamesNavFriendsLeaderboard',
    [
      "See how you and your mates are getting on. Bit of friendly rivalry never hurt anyone.",
      "The only thing better than having friends is knowing you are better than all of them",
      "Playing The Postbox Game with friends has yet to have resulted in a single falling-out"
    ],
  );

  static const navLifetimeScores = JamesMessage(
    'jamesNavLifetimeScores',
    [
      "This is the all-time tally... unique postboxes ever claimed. "
          "Claiming the same box twice doesn't count, so get out and explore!",
      "There are over a hundred thousand postboxes out there, gotta spot them all!",
      "Let's face it, we are all just scraping the surface of what is out there"
    ],
  );

  static const navCountyLeaders = JamesMessage(
    'jamesNavCountyLeaders',
    [
      "See who is lording it over each county. Tap a region to see the local champion.",
      "Colour the country in your shade. Cornwall is up for grabs, last I checked.",
      "Each county belongs to whoever has claimed the most postboxes in it. Simple as that.",
      "Claiming the most postboxes in a county might make you seem like some sort "
          "of a god in the eyes of locals"
    ],
  );

  /// Returns the nav hint for tab [index] (0–4), or null for unknown indices.
  static JamesMessage? forTabIndex(int index) => switch (index) {
        0 => navNearby,
        1 => navClaim,
        2 => navScores,
        3 => navFriends,
        4 => navHistory,
        _ => null,
      };

  // ── Idle non-sequiturs (variant pool) ───────────────────────────────────

  static const idle = JamesMessage(
    'jamesIdle',
    [
      "You cannot send an email using a postbox. Send more letters!",
      "Evri? DPD? They can do one",
      "The first pillar boxes were painted green. Green! Can you imagine. Crazy.",
      "There are roughly 115,000 postboxes in the UK. You've got a fair way to go.",
      "Edward VIII was only king for 325 days. His cyphers are rarer for it.",
      "Some postboxes have had the same collection time for over a hundred years. "
          "Consistency... that's what I like.",
      "The correct term is 'pillar box'. Though 'postbox' will do. I'm not fussed.",
      "A postbox in Brixham is shaped like a lighthouse. Just thought you should know.",
      "Royal Mail red is officially called 'Pillar Box Red'. The colour is named "
          "after the thing. Marvellous.",
      "Sure, sex is great, but have you ever spotted a rare postbox?",
      "Have I ever told you how much I love postboxes?",
      "People say the internet will kill the need for postboxes. I feel personally "
          "attacked at that prospect."
    ],
  );

  // ── Nearby results ───────────────────────────────────────────────────────

  /// Dynamic: [count] postboxes found. Pass pluralised [box] ("postbox" / "postboxes").
  static String nearbyFound(int count, String box) =>
      "Right... $count $box in your area. Crack on!";

  static const nearbyNoneFound = JamesMessage(
    'jamesNearbyNoneFound',
    [
      "Arse... nothing nearby. Try a different area... postboxes are everywhere. "
          "Just not here.",
      "Oh sure, you are getting lots of fresh air, but how are you going to send a postcard?",
      "By my calculations you are in the middle of nowhere, try not being there.",
      "An area without postboxes tears me up inside."
    ],
  );

  // ── Nearby errors ────────────────────────────────────────────────────────

  static const nearbyErrorPermission = JamesMessage(
    'jamesNearbyErrorPermission',
    [
      "I'll need your location for this bit, I'm afraid. Worth it, I promise.",
      "Come on, let me know where you are, I won't tell the police.",
      "If you don't want to share your location, this might not be the game for you"
    ],
  );

  static const nearbyErrorGeneral = JamesMessage(
    'jamesNearbyErrorGeneral',
    [
      "Something went wrong there. Give it another go.",
      "An error occurred. I will contact tech support to get their arses in gear",
      "Someone has urinated in the proverbial postbox. Try again later"
    ],
  );

  // ── Offline / no network ─────────────────────────────────────────────────

  static const errorOffline = JamesMessage(
    'jamesErrorOffline',
    [
      "No signal out here. Find some Wi-Fi and give it another go.",
      "The line's gone quiet. We'll try again when the bars come back.",
      "Not a whisper of signal. Have you reflected on the fact you are trying to "
          "play in the middle of nowhere?",
      "I love the beauty of our postal service, but I need the connectivity "
          "of our mobile network right about now"
    ],
  );

  /// Shown when a claim is banked to the offline outbox (v1.5 offline play).
  static const offlineBanked = JamesMessage(
    'jamesOfflineBanked',
    [
      "In the satchel it goes... I'll post it the moment we're back in signal.",
      "Signed, sealed, not yet delivered. It'll post itself when the bars return.",
      "Mate, I'll make a note of it, and I'll see what I can do once we are back "
          "with civilisation"
    ],
  );

  /// Shown when the offline scan rescue serves results from the last scan.
  static const offlineFromLastScan = JamesMessage(
    'jamesOfflineFromLastScan',
    [
      "No signal, but I remember this spot from the last scan. Carry on.",
      "Here again? Looks like the mobile signal hasn't gotten any better..."
    ],
  );

  /// Dynamic: banked claims settled after reconnecting. [claimed] boxes,
  /// [points] points.
  static String offlineFlushed(int claimed, int points) {
    final box = claimed == 1 ? 'claim' : 'claims';
    return 'Post office rung up... $claimed banked $box delivered '
        'for $points points. Lovely.';
  }

  /// Shown when a banked claim was rejected at flush (expired, too far...).
  static const offlineFlushRejected = JamesMessage(
    'jamesOfflineFlushRejected',
    [
      "One of the banked claims didn't make it past the sorting office. "
          "The rest went through.",
      "Look, I tried, but some of the reported claims when you didn't have "
          "a signal didn't make the cut. You can't win them all, sometimes."
    ],
  );

  // ── Claim scan found nothing (30 m radius empty) ─────────────────────────

  static const claimScanEmpty = JamesMessage(
    'jamesClaimScanEmpty',
    [
      "Nothing within range. You need to be right next to a postbox.",
      "No postboxes in your immediate area. A few steps might make all the difference.",
      "I'm not detecting any postboxes here. Move closer and try again.",
      "Mate, I appreciate your enthusiasm but it looks like there is nothing here"
    ],
  );

  // ── Claim out-of-range ───────────────────────────────────────────────────

  static const claimOutOfRange = JamesMessage(
    'jamesClaimOutOfRange',
    [
      "Hmm, I can't see a postbox at your location. Move closer and try again.",
      "Sometimes the location I have might be a little off. Don't blame me, blame the "
          "freely available dataset I am stealing from.",
      "No postboxes nearby? Sounds crazy, no?"
    ],
  );

  // ── Claim success ────────────────────────────────────────────────────────

  static const claimSuccessRare = JamesMessage(
    'jamesClaimSuccessRare',
    [
      "Oh ho... a rare one! That's a find. Well done.",
      "Nice, big points",
      "You love to see it"
    ],
  );

  /// Opening the app with nothing claimed yet.
  static const firstScanNudge = JamesMessage(
    'jamesFirstScanNudge',
    [
      "No postboxes to your name yet? Let Nearby point you at one, then tap "
          "Claim when you're standing beside it.",
      "Your first postbox is out there somewhere. Nearby knows roughly "
          "which way... the rest is up to your legs.",
    ],
  );

  /// After the first claim ever: what to look for next, given the [cypher]
  /// just claimed (null when it isn't known), and why to come back tomorrow.
  static String firstClaimNext(String? cypher) {
    final next = switch (cypher) {
      'GR' || 'GVR' || 'GVIR' => 'a VR next, for Queen Victoria',
      _ => 'a GR next, for one of the Georges',
    };
    return "That's you off the mark! Keep an eye out for $next... and find "
        "one tomorrow too, that's how a streak starts.";
  }

  /// Dynamic: multiple postboxes claimed in a single scan.
  /// After a rare claim: points the player at the Share button.
  static const shareNudgeRare = JamesMessage(
    'jamesShareNudgeRare',
    [
      "A find like that deserves an audience. Give the Share button a prod.",
      "Go on, show it off. Nobody believes a rare one without a picture.",
      "Rare as hen's teeth, that. Worth telling your mates about.",
    ],
  );

  /// After a claim that lands on a streak milestone.
  static String shareNudgeStreak(int days) =>
      "$days days on the trot! That's worth a brag... hit Share.";

  // ── Postbox links (/postbox/CODE opened in the app) ──────────────────────

  /// The player is within claim range of the linked box.
  static const postboxLinkClaimable = JamesMessage(
    'jamesPostboxLinkClaimable',
    [
      "You're right there! Let's see if you know your cyphers.",
      "Found it. Or near enough. Over to you...",
      "Spot on. Have a good look at that cypher.",
    ],
  );

  /// Within 100 m but outside the claim radius (or GPS is being shy).
  static const postboxLinkVeryClose = JamesMessage(
    'jamesPostboxLinkVeryClose',
    [
      "Warm... very warm. Have a look around.",
      "It's close. Really close. Keep your eyes peeled for something red.",
      "You're nearly on top of it... unless my map's having a moment.",
    ],
  );

  /// 100 to 300 m away.
  static const postboxLinkShortWalk = JamesMessage(
    'jamesPostboxLinkShortWalk',
    [
      "Getting warmer. A short walk should do it.",
      "Not far now. A couple of minutes on foot, I reckon.",
    ],
  );

  /// 300 m to 1 km away.
  static const postboxLinkUnderKm = JamesMessage(
    'jamesPostboxLinkUnderKm',
    [
      "Lukewarm. It's under a kilometre away... which way is for you to find out.",
      "Within a kilometre. A proper little expedition.",
    ],
  );

  /// More than a kilometre away.
  static String postboxLinkFar(String? county) => county == null
      ? "Cold, I'm afraid. It's more than a kilometre from here."
      : "Cold, I'm afraid. It's more than a kilometre away, somewhere in $county.";

  /// The player already claimed it today.
  static const postboxLinkClaimedToday = JamesMessage(
    'jamesPostboxLinkClaimedToday',
    [
      "You've already had this one today. It'll still be there tomorrow... they're very loyal.",
      "Claimed it already! Come back tomorrow for another go.",
    ],
  );

  /// The link names no postbox we know.
  static const postboxLinkNotFound = JamesMessage(
    'jamesPostboxLinkNotFound',
    [
      "That link's gone astray. Return to sender, I'm afraid.",
      "I can't find that postbox. It may have been taken off the map.",
    ],
  );

  /// No location: we can describe the box but not say how near it is.
  static const postboxLinkNoLocation = JamesMessage(
    'jamesPostboxLinkNoLocation',
    [
      "I can tell you about it, but not how far away it is without your location.",
    ],
  );

  static String claimSuccessMulti(int count, int pts) =>
      "Blimey... $count at once! That's $pts points in one go. Impressive.";

  /// Variant pool... keeps repeated standard claims feeling fresh.
  static const claimSuccessStandard = JamesMessage(
    'jamesClaimSuccessStandard',
    [
      "How far did you go out of your way to claim this one?",
      "Claimed! Every one counts. Keep going.",
      "Nicely done. On to the next.",
      "That's another one in the bag.",
      "Don't rest now. Gotta claim them all!"
    ],
  );

  // ── Claim errors ─────────────────────────────────────────────────────────

  static const claimErrorAlreadyClaimed = JamesMessage(
    'jamesClaimErrorAlreadyClaimed',
    [
      "We've already had that one today. It'll reset tomorrow.",
      "Calm down, we've already claimed that one today.",
      "You know you do need to move around a bit to get different postboxes."
    ],
  );

  static const claimErrorOutOfRange = JamesMessage(
    'jamesClaimErrorOutOfRange',
    [
      "You're not quite close enough. A few steps closer should do it.",
      "You've got to be close, I couldn't sleep at night if I knew you "
          "were trying to cheat me."
    ],
  );

  static const claimErrorGeneral = JamesMessage(
    'jamesClaimErrorGeneral',
    [
      "Hmm, something went wrong there. Give it another go.",
      "Whoops, messed up there, try again.",
      "Bums! I don't know what happened, but it wasn't good."
    ],
  );

  static const claimErrorTooFast = JamesMessage(
    'jamesClaimErrorTooFast',
    [
      "Steady on, my old legs only go so fast. Slow down and try again.",
      "Blimey, you're shifting a bit quick for me. Catch your breath, then claim.",
      "Going a bit fast there, I hope you are sticking to the local speed limits."
    ],
  );

  // ── Quiz ─────────────────────────────────────────────────────────────────

  static const quizFailed = JamesMessage(
    'jamesQuizFailed',
    [
      "Next time, look at the postbox before jabbing your finger wildly at the screen",
      "Not quite. Have another look at the cipher on the postbox.",
      "Ooh, unlucky. The cipher is the emblem stamped on the front.",
      "That's not it. Each monarch had their own design... worth a second look.",
      "Wrong answer, I'm afraid. Don't worry, the postbox isn't going anywhere.",
    ],
  );

  // ── Problem reports ──────────────────────────────────────────────────────

  static const reportSent = JamesMessage(
    'jamesReportSent',
    [
      "OK, if you insist. I'll ask the boss.",
      "Report logged. I'll have a word with the sorting office.",
      "Noted, and passed up the chain. Cheers for keeping the records straight.",
      "Good spot. If it checks out we'll fix the data... and re-score your claims where it matters.",
    ],
  );

  // ── Route mode ───────────────────────────────────────────────────────────

  /// Fires when the user enters Live Route mode.
  static const routeStart = JamesMessage(
    'jamesRouteStart',
    [
      "Right then, off we trot.",
      "Best foot forward, eh?",
      "Don't dawdle, there are postboxes to claim.",
      "On your marks. Plenty out there, let's go.",
      "A fine day for a walk. Let's make it count.",
      "Right, I'll keep you company. Off we go.",
      "Step lively, the postboxes won't claim themselves.",
      "Ready when you are. Lead the way.",
    ],
  );

  /// Fires when an unclaimed postbox is within ~50 m (one-shot per postbox).
  static const routePostboxNearby = JamesMessage(
    'jamesRoutePostboxNearby',
    [
      "Oi, there's one within whistling distance.",
      "Look sharp, a claim is just around the corner.",
      "Eyes peeled, we're getting close.",
      "Hold on... there's one very nearby.",
      "Can you smell that? That's the scent of points.",
      "Nearly there, keep going.",
      "Just a smidge further. You've got this.",
      "Almost in range. Don't stop now.",
    ],
  );

  /// Returns a direction hint phrase for one of "ahead", "left", "right",
  /// "behind". Falls back to the "ahead" pool for unrecognised directions.
  static String routeHint(String direction) {
    final lists = <String, List<String>>{
      'ahead': [
        "Just keep ploughing on, mate.",
        "Bit further straight on.",
        "You're heading the right way. Carry on.",
        "Straight ahead. Simple as that.",
        "Keep going, you're on the right track.",
      ],
      'left': [
        "Veer leftward, if you've the time.",
        "Bear left a bit, I reckon.",
        "Slight left from where you're standing.",
        "Left a touch. Trust me on this one.",
        "Nudge left and you should be in luck.",
      ],
      'right': [
        "Right a bit, I reckon.",
        "Bear right from here.",
        "Try veering right, see how you get on.",
        "Bit to the right. Off you go.",
        "Right-ish. You'll figure it out.",
      ],
      'behind': [
        "You're past it. Backtrack if you fancy.",
        "It was behind you! Turn around.",
        "Looks like you overshot. Worth doubling back.",
        "Retrace your steps a little. It's back there.",
        "Behind you, I'm afraid. No shame in it.",
      ],
    };
    final pool = lists[direction];
    if (pool == null) {
      debugPrint(
          'JamesMessages.routeHint: unrecognised direction "$direction", defaulting to "ahead"');
      return routeHint('ahead');
    }
    return pool[_random.nextInt(pool.length)];
  }

  /// Fires when the user arrives at the destination.
  static const routeArrival = JamesMessage(
    'jamesRouteArrival',
    [
      "Tidy work, that.",
      "Well there you go.",
      "Right, that's a tidy round.",
      "Made it! Not bad at all.",
      "You got there in the end. Nicely done.",
      "Destination reached. I am quietly impressed.",
      "All the way there. Top effort.",
      "Finally!",
      "Job done. Time for a sit-down and a cup of tea, I'd say.",
    ],
  );

  // ── Your Postboxes Unpacked (annual recap) ───────────────────────────────

  /// One-time Home nudge when the recap becomes available.
  static String unpackedNudge(int year) =>
      "Psst... your $year Postboxes Unpacked is ready. Tap the banner at the top, or find it in the menu!";

  /// The recap's opening line. Around Christmas it nudges the player to get
  /// their friends' Christmas cards posted while there's still time:
  /// [christmas] says where the posting dates are (see
  /// `unpackedChristmasPost`), and [lastSecondClass] names the last
  /// second-class day, e.g. "Friday 18 December".
  static String unpackedIntro(
    int year, {
    ChristmasPost christmas = ChristmasPost.after,
    String lastSecondClass = 'Friday 18 December',
    String lastFirstClass = 'Monday 21 December',
  }) =>
      switch (christmas) {
        ChristmasPost.before =>
          "Last second-class post for Christmas is $lastSecondClass, so "
              "get those cards to your friends written! Now, let's unpack your $year.",
        ChristmasPost.firstClass =>
          "Second-class post has been and gone, so any Christmas cards for "
              "your friends still on the mantelpiece need a first-class stamp "
              "by $lastFirstClass. Chop chop! Now, let's unpack your $year.",
        ChristmasPost.lastMinute =>
          "Cutting it fine for Christmas cards now... I'd hand-deliver them, "
              "if I were you. Right, let's unpack your $year.",
        ChristmasPost.after =>
          "Right then. Kettle's on. Let's unpack your $year, shall we?",
      };

  /// The totals card: a penny per postbox, so 142 boxes is £1.42.
  static String unpackedTotals(int boxes) =>
      "Cor! If I had a penny for every postbox you claimed, I would have "
      "${pennies(boxes)}";

  /// [n] pence as it's said: "a penny", "42p", "£1", "£1.42", "£1,234.56".
  @visibleForTesting
  static String pennies(int n) {
    if (n == 1) return 'a penny';
    if (n < 100) return '${n}p';
    final pounds = (n ~/ 100)
        .toString()
        .replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
    final pence = n % 100;
    return pence == 0
        ? '£$pounds'
        : '£$pounds.${pence.toString().padLeft(2, '0')}';
  }

  /// The "Rarest find" line, matched to how rare the cypher really is: the
  /// player's best find of the year can still be a common Elizabeth II, and
  /// the line plays that down rather than calling it rare.
  static String unpackedRarest(String monarch) => switch (monarch) {
        'EIIR' => _unpackedRarestCommon.resolve(),
        'VR' => _unpackedRarestVictorian.resolve(),
        'EVIIR' => _unpackedRarestEdwardian.resolve(),
        'CIIIR' => _unpackedRarestCharles.resolve(),
        'EVIIIR' => _unpackedRarestEdwardVIII.resolve(),
        // The Georges and the Scottish Crown.
        _ => _unpackedRarestUncommon.resolve(),
      };

  static const _unpackedRarestCommon = JamesMessage(
    'jamesUnpackedRarestCommon',
    [
      "Elizabeth II, eh? Not exactly rare... there's one on every other "
          "corner. Find me something older next year!",
      "Not the rarest of the rare, I'll grant you. Her late Majesty is on "
          "half the postboxes in the land.",
      "A fine box, but hardly a rarity. Next year, hunt down a Victorian!",
    ],
  );

  static const _unpackedRarestUncommon = JamesMessage(
    'jamesUnpackedRarestUncommon',
    [
      "A cut above the usual, that. Not every street has one.",
      "Getting warmer! A proper bit of history, that one.",
    ],
  );

  static const _unpackedRarestVictorian = JamesMessage(
    'jamesUnpackedRarestVictorian',
    [
      "A Victorian! Now THAT one I'd have framed.",
      "Ooh, a proper antique. Mind the paintwork.",
    ],
  );

  static const _unpackedRarestEdwardian = JamesMessage(
    'jamesUnpackedRarestEdwardian',
    [
      "Edward VII? Rare as a second-class stamp arriving on time.",
      "Edwardian! They don't make them like that any more. Literally.",
    ],
  );

  static const _unpackedRarestCharles = JamesMessage(
    'jamesUnpackedRarestCharles',
    [
      "A Charles III! Fresh paint and everything. There aren't many of "
          "those about yet.",
    ],
  );

  static const _unpackedRarestEdwardVIII = JamesMessage(
    'jamesUnpackedRarestEdwardVIII',
    [
      "Edward VIII! He was king for less than a year, so his boxes are as "
          "rare as they come. Frame it!",
    ],
  );

  static const unpackedMonarchs = JamesMessage(
    'jamesUnpackedMonarchs',
    [
      "Quite the royal procession you've had.",
      "A monarch for every mood, eh?",
    ],
  );

  /// The roll-call when the player found just the one cypher.
  static const unpackedMonarchsOne =
      "Just the one monarch so far. Loyal, I'll give you that.";

  static String unpackedBusiestMonth(String month) =>
      "$month, eh? Something in the air. Or the post.";

  static String unpackedStreak(int days) => days >= 7
      ? "$days days on the trot. I've had holidays shorter than that."
      : "$days days running. Not bad... next year, a fortnight?";

  static String unpackedWeekday(String day) =>
      day == 'Saturday' || day == 'Sunday'
          ? "${day}s! The postboxes don't get a day off, and neither do you."
          : "${day}s, eh? Taking the long way round to work, I'll bet.";

  /// The weekday card when two or more days tie for the most points.
  static const unpackedWeekdayTie = "A dead heat! No favourites for you, then.";

  static String unpackedTopScorer({required bool everyone}) => everyone
      ? "Top of the whole lot! Somebody fetch the bunting."
      : "Top of the pile among your friends. Don't let it go to your head.";

  /// The award card, by the player's place (0 = gold).
  static String unpackedAward(int place) => switch (place) {
        0 => "Gold! I'd shake your hand, but mine are full of letters.",
        1 =>
          "Silver. Very respectable. Someone out there walks even more than you, mind.",
        2 => "Bronze! On the podium, and that's what counts.",
        _ =>
          "Not on the podium this year. Plenty of postboxes out there, though... chop chop!",
      };

  /// The award card for its namesake, when he takes gold against the
  /// whole game.
  static const unpackedAwardNamesake =
      "Gold, on the award with your name on it! And nobody can say it was fixed.";

  /// The favourite-postbox card, by how many days the box was claimed.
  static String unpackedFavourite(int days) =>
      "$days ${days == 1 ? 'claim' : 'claims'}! There are many slots out "
      "there, but this one is yours.";

  static String unpackedCounty(String county) =>
      "$county! You practically own the place now.";

  static const unpackedCommunity = JamesMessage(
    'jamesUnpackedCommunity',
    [
      "Brings a tear to my eye to see so many claimed. I couldn't do any of "
          "this without you, and when I say 'this' I mean 'not much in the "
          "scheme of things'"
    ],
  );

  static const unpackedOutro = JamesMessage(
    'jamesUnpackedOutro',
    [
      "Same time next year? I'll bring biscuits.",
      "How can you unpack a postbox? Listen, don't lecture me about mixed "
          "metaphors alright?",
    ],
  );

  // ── Intro dialogue ───────────────────────────────────────────────────────

  static const _introStep2Classic = JamesMessage(
    'jamesIntroStep2',
    ['Ah, you found one!\nWhat you see here is a perfectly ordinary postbox.'],
  );

  static const _introStep2Cheeky = JamesMessage(
    'jamesIntroStep2Cheeky',
    ['Oi oi... look who it is.\nNow that, my friend, is a proper postbox.'],
  );

  /// First-launch greeting. The variant is driven by the
  /// `james_welcome_variant` Remote Config flag — defaults to the classic
  /// copy. Future variants can be added without changing call sites.
  static JamesMessage get introStep2 {
    final variant = RemoteConfigService.instance.jamesWelcomeVariant;
    return variant == RemoteConfigService.welcomeVariantCheeky
        ? _introStep2Cheeky
        : _introStep2Classic;
  }

  static const introStep3 = JamesMessage(
    'jamesIntroStep3',
    ['Do you know what I see?'],
  );
}

/// Where today sits against the Christmas posting dates, for
/// [JamesMessages.unpackedIntro].
enum ChristmasPost {
  /// On or before the last second-class day.
  before,

  /// After it, up to the last first-class day (21 December in 2026).
  firstClass,

  /// After that, up to Christmas Eve: hand-deliver them.
  lastMinute,

  /// Christmas Day onwards (and the rest of the year).
  after,
}

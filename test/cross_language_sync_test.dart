// Cross-language guards for constants that are hand-duplicated across the
// Flutter (Dart), Cloud Functions (TypeScript), and importer (JavaScript)
// sources, kept aligned only by "MUST match" / "keep in sync" comments. Each
// pair/triple below is parsed straight from source and asserted equal so a
// drift fails CI instead of silently shipping mismatched behaviour:
//
//   1. Display-name profanity block-list + length bounds
//        - lib/validators.dart                (_blockedWords, min/maxDisplayNameChars)
//        - functions/src/_profanityFilter.ts  (BLOCKED_WORDS, MIN/MAX_DISPLAY_NAME_CHARS)
//      The Flutter validator is the gate before the updateDisplayName callable
//      re-checks server-side; a drift lets a player pick a name the client
//      accepts but the server rejects (or vice versa).
//
//   2. Recognised royal-cypher (monarch) key-set, duplicated THREE ways
//        - lib/monarch_info.dart              (MonarchInfo.all)
//        - functions/src/_getPoints.ts        (KNOWN_MONARCHS)
//        - functions/import_postboxes.js      (VALID_CIPHERS)
//      A monarch added to one but not the others would, e.g., import boxes the
//      client can't render in the quiz pool, or score a cypher the server
//      doesn't recognise. The per-value getPoints tests on each side pin the
//      *values* but nothing currently cross-checks the *key-set*.
//
//   3. Problem-report caps: max photos, max note length, max reference length
//        - lib/reports/report_repository.dart (maxPhotos, maxNoteChars, maxReferenceChars)
//        - functions/src/reports.ts           (MAX_PHOTOS, NOTE_MAX, REFERENCE_MAX)
//      Each pair is annotated "MUST match" in the source, but a numeric drift
//      between the client-side gate and the server-side validator silently
//      leaves users hitting "submission failed" only after the upload (e.g.
//      they pick 4 photos because client said `maxPhotos == 4`, server then
//      rejects). Asserted equal here so the comment can't go stale.
//
// Plain VM tests (use dart:io) — `flutter test` runs with the package root as
// the working directory, so the relative paths resolve.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/app_preferences.dart';
import 'package:postbox_game/deep_links.dart';
import 'package:postbox_game/monarch_info.dart';
import 'package:postbox_game/remote_config_service.dart';
import 'package:postbox_game/services/notification_taps.dart';
import 'package:postbox_game/services/google_id_token_channel.dart';
import 'package:postbox_game/services/home_widget_service.dart';
import 'package:postbox_game/services/install_referrer.dart';
import 'package:postbox_game/unpacked/unpacked_stats.dart';
import 'package:postbox_game/widgets/share_card.dart';

/// Extracts the string literals from the first `[ ... ]` array literal that
/// follows [anchor] in [source]. Handles both single- and double-quoted entries
/// and tolerates trailing commas / newlines / interleaved comments.
Set<String> _extractArrayLiterals(String source, String anchor) {
  final anchorIdx = source.indexOf(anchor);
  expect(anchorIdx, isNonNegative, reason: 'anchor not found: $anchor');
  final open = source.indexOf('[', anchorIdx);
  final close = source.indexOf(']', open);
  expect(open, isNonNegative, reason: 'no [ after anchor: $anchor');
  expect(close, greaterThan(open), reason: 'no ] after anchor: $anchor');
  final body = source.substring(open + 1, close);
  // Match 'word' or "word" — these constants are all simple ASCII with no
  // embedded quotes, so a non-greedy quoted-run match is enough.
  final re = RegExp(r'''(['"])([^'"]+)\1''');
  return re.allMatches(body).map((m) => m.group(2)!).toSet();
}

/// Extracts the integer assigned to the first `<name> = <int>` occurrence.
int _extractIntConst(String source, String name) {
  final re = RegExp('$name\\s*=\\s*(\\d+)');
  final m = re.firstMatch(source);
  expect(m, isNotNull, reason: 'int const not found: $name');
  return int.parse(m!.group(1)!);
}

/// Parses a Dart `{ 'KEY': N, ... }` int-valued map literal that follows
/// [anchor] into a `Map<String,int>`. Reads up to the closing `};`.
Map<String, int> _parseDartIntMap(String source, String anchor) {
  final idx = source.indexOf(anchor);
  expect(idx, isNonNegative, reason: 'anchor not found: $anchor');
  final open = source.indexOf('{', idx);
  final close = source.indexOf('};', open);
  expect(open, isNonNegative, reason: 'no { after anchor: $anchor');
  expect(close, greaterThan(open), reason: 'no }; after anchor: $anchor');
  final body = source.substring(open + 1, close);
  final re = RegExp(r'''['"]([^'"]+)['"]\s*:\s*(\d+)''');
  final out = <String, int>{};
  for (final m in re.allMatches(body)) {
    out[m.group(1)!] = int.parse(m.group(2)!);
  }
  return out;
}

/// Parses the `getPoints` switch in _getPoints.ts into a cipher→points map plus
/// the `default:` value. Handles fall-through `case` groups (several cases
/// sharing one `return`). Returns `(explicitCases, defaultValue)`.
({Map<String, int> cases, int defaultValue}) _parseTsGetPoints(String source) {
  final fnIdx = source.indexOf('function getPoints');
  expect(fnIdx, isNonNegative, reason: 'getPoints not found in _getPoints.ts');
  // Bound the scan to the function body (ends at the next top-level export).
  final endIdx = source.indexOf('KNOWN_MONARCHS', fnIdx);
  final body = source.substring(fnIdx, endIdx > fnIdx ? endIdx : source.length);

  final tokenRe =
      RegExp(r'case\s+"([^"]+)"\s*:|default\s*:|return\s+(\d+)\s*;');
  final pending = <String>[];
  final cases = <String, int>{};
  var inDefault = false;
  var defaultValue = -1;
  for (final m in tokenRe.allMatches(body)) {
    final caseKey = m.group(1);
    final returnVal = m.group(2);
    if (caseKey != null) {
      pending.add(caseKey);
    } else if (returnVal != null) {
      final v = int.parse(returnVal);
      if (inDefault) {
        defaultValue = v;
        inDefault = false;
      } else {
        for (final k in pending) {
          cases[k] = v;
        }
        pending.clear();
      }
    } else {
      // matched `default:`
      inDefault = true;
    }
  }
  expect(defaultValue, isNonNegative,
      reason: 'getPoints default return not parsed');
  return (cases: cases, defaultValue: defaultValue);
}

void main() {
  late String validatorsDart;
  late String profanityTs;
  late String monarchInfoDart;
  late String getPointsTs;
  late String importJs;
  late String reportRepoDart;
  late String reportsTs;
  late String homeWidgetDart;
  late String widgetProviderKt;

  setUpAll(() {
    validatorsDart = File('lib/validators.dart').readAsStringSync();
    profanityTs = File('functions/src/_profanityFilter.ts').readAsStringSync();
    monarchInfoDart = File('lib/monarch_info.dart').readAsStringSync();
    getPointsTs = File('functions/src/_getPoints.ts').readAsStringSync();
    importJs = File('functions/import_postboxes.js').readAsStringSync();
    reportRepoDart =
        File('lib/reports/report_repository.dart').readAsStringSync();
    reportsTs = File('functions/src/reports.ts').readAsStringSync();
    homeWidgetDart =
        File('lib/services/home_widget_service.dart').readAsStringSync();
    widgetProviderKt = File(
            'android/app/src/main/kotlin/com/code418/postbox_game/PostboxWidgetProvider.kt')
        .readAsStringSync();
  });

  group('profanity block-list stays in sync across languages', () {
    test('Dart _blockedWords == TS BLOCKED_WORDS', () {
      final dartWords = _extractArrayLiterals(validatorsDart, '_blockedWords');
      final tsWords = _extractArrayLiterals(profanityTs, 'BLOCKED_WORDS');

      // Sanity: parsing actually found a list (guards against a future refactor
      // that renames the constant and silently makes this test vacuous).
      expect(dartWords.length, greaterThan(10),
          reason: 'parsed too few Dart block-words — extraction likely broke');
      expect(tsWords.length, greaterThan(10),
          reason: 'parsed too few TS block-words — extraction likely broke');

      final onlyInDart = dartWords.difference(tsWords);
      final onlyInTs = tsWords.difference(dartWords);
      expect(onlyInDart, isEmpty,
          reason: 'words in lib/validators.dart but missing from '
              'functions/src/_profanityFilter.ts: $onlyInDart');
      expect(onlyInTs, isEmpty,
          reason: 'words in functions/src/_profanityFilter.ts but missing from '
              'lib/validators.dart: $onlyInTs');
    });
  });

  group('display-name length bounds stay in sync', () {
    test('min length matches', () {
      expect(
        _extractIntConst(validatorsDart, 'minDisplayNameChars'),
        equals(_extractIntConst(profanityTs, 'MIN_DISPLAY_NAME_CHARS')),
      );
    });

    test('max length matches', () {
      expect(
        _extractIntConst(validatorsDart, 'maxDisplayNameChars'),
        equals(_extractIntConst(profanityTs, 'MAX_DISPLAY_NAME_CHARS')),
      );
    });
  });

  group('recognised monarch key-set stays in sync across all three sources',
      () {
    test('MonarchInfo.all == KNOWN_MONARCHS == VALID_CIPHERS', () {
      final clientSet =
          _extractArrayLiterals(monarchInfoDart, 'List<String> all');
      final serverSet = _extractArrayLiterals(getPointsTs, 'KNOWN_MONARCHS');
      // VALID_CIPHERS is a `new Set([ ... ])` — the array literal sits inside
      // the Set() call, so the first `[` after the anchor is still its open.
      final importerSet = _extractArrayLiterals(importJs, 'VALID_CIPHERS');

      // Sanity guards against an extraction that silently parsed nothing.
      expect(clientSet.length, greaterThan(5),
          reason: 'parsed too few client monarchs — extraction likely broke');
      expect(serverSet.length, greaterThan(5),
          reason: 'parsed too few server monarchs — extraction likely broke');
      expect(importerSet.length, greaterThan(5),
          reason: 'parsed too few importer monarchs — extraction likely broke');

      expect(serverSet, equals(clientSet),
          reason: 'KNOWN_MONARCHS (functions/src/_getPoints.ts) differs from '
              'MonarchInfo.all (lib/monarch_info.dart). '
              'only-in-server=${serverSet.difference(clientSet)} '
              'only-in-client=${clientSet.difference(serverSet)}');
      expect(importerSet, equals(clientSet),
          reason: 'VALID_CIPHERS (functions/import_postboxes.js) differs from '
              'MonarchInfo.all (lib/monarch_info.dart). '
              'only-in-importer=${importerSet.difference(clientSet)} '
              'only-in-client=${clientSet.difference(importerSet)}');
    });
  });

  group('review dashboard cypher plates stay in sync', () {
    // admin_dashboard/src/monarchs.ts copies the cypher list for the review
    // dashboard's picker. Its order binds the number keys 1-9, so it can hold
    // at most nine cyphers (plain is 0).
    test('CYPHERS keys == KNOWN_MONARCHS, and fit on keys 1-9', () {
      final source =
          File('admin_dashboard/src/monarchs.ts').readAsStringSync();
      final start = source.indexOf('export const CYPHERS');
      expect(start, isNonNegative, reason: 'CYPHERS not found in monarchs.ts');
      final end = source.indexOf('];', start);
      final keys = RegExp(r'key:\s*"([^"]+)"')
          .allMatches(source.substring(start, end))
          .map((m) => m.group(1)!)
          .toList();
      final serverSet = _extractArrayLiterals(getPointsTs, 'KNOWN_MONARCHS');

      expect(keys.length, greaterThan(5),
          reason: 'parsed too few dashboard cyphers — extraction likely broke');
      expect(keys.toSet().length, keys.length,
          reason: 'admin_dashboard/src/monarchs.ts lists a cypher twice');
      expect(keys.toSet(), equals(serverSet),
          reason: 'admin_dashboard/src/monarchs.ts CYPHERS differs from '
              'KNOWN_MONARCHS (functions/src/_getPoints.ts). '
              'only-in-dashboard=${keys.toSet().difference(serverSet)} '
              'only-in-server=${serverSet.difference(keys.toSet())}');
      expect(keys.length, lessThanOrEqualTo(9),
          reason: 'the dashboard binds cyphers to number keys 1-9; a tenth '
              'needs another way to pick it');
    });
  });

  group('monarch point VALUES stay in sync across client/server', () {
    // The key-set test above pins WHICH ciphers exist; this pins what each is
    // WORTH. MonarchInfo.points (lib/monarch_info.dart) is the player-facing
    // mapping the UI shows ("VR = 7 pts"); getPoints (functions/src/_getPoints.ts)
    // is what startScoring actually awards. They're hand-duplicated and kept
    // aligned only by a "must stay in sync with _getPoints.ts" comment — a
    // one-sided rebalance (e.g. VR 7->8 on the server) would silently make the
    // client advertise a different score than the server grants.
    test('MonarchInfo.points[cipher] == getPoints(cipher) for every cipher',
        () {
      final dartPoints =
          _parseDartIntMap(monarchInfoDart, 'Map<String, int> points');
      final ts = _parseTsGetPoints(getPointsTs);
      final clientSet =
          _extractArrayLiterals(monarchInfoDart, 'List<String> all');

      // Sanity: parsing actually found the mappings.
      expect(dartPoints.length, greaterThan(5),
          reason: 'parsed too few Dart point values — extraction likely broke');
      expect(ts.cases.length, greaterThan(3),
          reason: 'parsed too few TS case values — extraction likely broke');

      // Every recognised cipher must map to the same value on both sides. The
      // TS side uses an explicit case where present, else its `default:`.
      for (final cipher in clientSet) {
        final dartVal = dartPoints[cipher];
        expect(dartVal, isNotNull,
            reason: 'MonarchInfo.points is missing a value for $cipher');
        final tsVal = ts.cases[cipher] ?? ts.defaultValue;
        expect(dartVal, equals(tsVal),
            reason: 'points drift for $cipher: '
                'Dart MonarchInfo.points=$dartVal vs TS getPoints=$tsVal');
      }

      // The unknown-cipher fallback must also agree (Dart `points[c] ?? 2`).
      expect(ts.defaultValue, equals(2),
          reason: 'TS getPoints default drifted from the documented 2');
    });
  });

  group('problem-report caps stay in sync across client/server', () {
    // The Dart side gates the picker/text-field; the TS side is the
    // authoritative validator at submitReport. A drift produces the worst
    // possible UX: the user picks photos / types a note that the client
    // happily accepts, then the report fails server-side after the upload
    // already burned their time and storage quota.

    test('maxPhotos (Dart) == MAX_PHOTOS (TS)', () {
      expect(
        _extractIntConst(reportRepoDart, 'maxPhotos'),
        equals(_extractIntConst(reportsTs, 'MAX_PHOTOS')),
      );
    });

    test('maxNoteChars (Dart) == NOTE_MAX (TS)', () {
      expect(
        _extractIntConst(reportRepoDart, 'maxNoteChars'),
        equals(_extractIntConst(reportsTs, 'NOTE_MAX')),
      );
    });

    test('maxReferenceChars (Dart) == REFERENCE_MAX (TS)', () {
      expect(
        _extractIntConst(reportRepoDart, 'maxReferenceChars'),
        equals(_extractIntConst(reportsTs, 'REFERENCE_MAX')),
      );
    });
  });

  group('storage photo-size cap stays in sync', () {
    // storage.rules accepts request.resource.size < N bytes for uploads under
    // report_photos/{uid}/. The Dart picker drops files where bytes.length >=
    // maxPhotoBytes, using the same N. A drift means the user picks a photo
    // the picker accepts but the upload then fails on a storage-rule reject.
    test('maxPhotoBytes (Dart) == storage.rules size cap', () {
      final dartM = RegExp(r'maxPhotoBytes\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024')
          .firstMatch(reportRepoDart);
      expect(dartM, isNotNull, reason: 'maxPhotoBytes pattern not found');
      final dartMb = int.parse(dartM!.group(1)!);

      final storageRules = File('storage.rules').readAsStringSync();
      final rulesM = RegExp(r'size\s*<\s*(\d+)\s*\*\s*1024\s*\*\s*1024')
          .firstMatch(storageRules);
      expect(rulesM, isNotNull, reason: 'storage.rules size cap not found');
      final rulesMb = int.parse(rulesM!.group(1)!);

      expect(dartMb, equals(rulesMb),
          reason:
              'maxPhotoBytes=${dartMb}MB drifted from storage.rules=${rulesMb}MB');
    });
  });

  group('home-widget SharedPreferences keys stay in sync (Dart↔Kotlin)', () {
    // HomeWidgetService (Dart) WRITES the widget's data under these string
    // keys; PostboxWidgetProvider.kt READS them back to render the home-screen
    // widget. The `home_widget` package bridges the two purely by string key,
    // so a drift makes the native widget silently fall back to its defaults
    // (0 points, signed-out) even when the user has data — and the widget has
    // no automated UI test to catch it. Pin the key VALUES equal here.
    test('HomeWidgetService.key* == PostboxWidgetProvider KEY_* values', () {
      // Dart: `static const String keyFoo = 'value';`
      final dartKeys =
          RegExp(r'''static const String key\w+\s*=\s*['"]([^'"]+)['"]''')
              .allMatches(homeWidgetDart)
              .map((m) => m.group(1)!)
              .toSet();
      // Kotlin: `const val KEY_FOO = "value"`
      final ktKeys = RegExp(r'''const val KEY_\w+\s*=\s*"([^"]+)"''')
          .allMatches(widgetProviderKt)
          .map((m) => m.group(1)!)
          .toSet();

      // Sanity: extraction found keys on each side (guards against a future
      // rename that makes this test vacuous). Dart writes nine: the six stats
      // plus the three London dates the native side re-checks freshness
      // against, since the widget (hourly) and the Wear tile redraw long
      // after the last write if the app hasn't been opened today.
      expect(dartKeys.length, equals(9),
          reason: 'expected 9 Dart widget keys, parsed $dartKeys');
      expect(ktKeys.length, equals(9),
          reason: 'expected 9 Kotlin widget keys, parsed $ktKeys');

      // The phone widget reads every key Dart writes, dates included: without
      // them its hourly redraw would show yesterday's points as today's.
      expect(ktKeys, equals(dartKeys),
          reason: 'widget key drift between '
              'lib/services/home_widget_service.dart and '
              'PostboxWidgetProvider.kt — '
              'only-in-Kotlin=${ktKeys.difference(dartKeys)}, '
              'only-in-Dart=${dartKeys.difference(ktKeys)}');
    });

    test('WearPrefs.kt reads exactly the keys HomeWidgetService writes', () {
      // The Wear tile and complications consume the SAME store through
      // HomeWidgetPlugin.getData, including the daily date keys (they show no
      // weekly figure, so they skip weekStart). A drift here is invisible at build time and shows up as a
      // tile permanently reading "0 pts today / No streak".
      final dartKeys =
          RegExp(r'''static const String key\w+\s*=\s*['"]([^'"]+)['"]''')
              .allMatches(homeWidgetDart)
              .map((m) => m.group(1)!)
              .toSet();
      final wearPrefs = File(
        'android/app/src/wear/kotlin/com/code418/postbox_game/wear/WearPrefs.kt',
      ).readAsStringSync();
      final wearKeys = RegExp(r'''const val KEY_\w+\s*=\s*"([^"]+)"''')
          .allMatches(wearPrefs)
          .map((m) => m.group(1)!)
          .toSet();

      expect(wearKeys.length, equals(7),
          reason: 'expected 7 Wear keys, parsed $wearKeys');
      expect(dartKeys.containsAll(wearKeys), isTrue,
          reason: 'WearPrefs.kt reads keys Dart never writes: '
              '${wearKeys.difference(dartKeys)}');
      // The dates exist precisely so the native side can re-check freshness.
      for (final key in <String>[
        HomeWidgetService.keyDailyDate,
        HomeWidgetService.keyLastClaimDate,
      ]) {
        expect(wearKeys, contains(key),
            reason: 'WearPrefs.kt must read "$key" or the tile will present '
                "yesterday's points as today's");
      }
    });

    test('the wear push targets the receiver that actually exists', () {
      // HomeWidgetService.wearReceiverName is resolved by Class.forName at
      // runtime, so a package or class rename fails silently — the tile simply
      // stops updating promptly.
      final parts = HomeWidgetService.wearReceiverName.split('.');
      final className = parts.last;
      final path =
          'android/app/src/wear/kotlin/${parts.sublist(0, parts.length - 1).join('/')}/$className.kt';
      expect(File(path).existsSync(), isTrue,
          reason: 'HomeWidgetService.wearReceiverName points at '
              '${HomeWidgetService.wearReceiverName}, but $path does not exist');
      expect(File(path).readAsStringSync(), contains('class $className'),
          reason: '$path does not declare $className');

      // And it must be declared in the wear manifest, or the broadcast is
      // delivered to nothing.
      final manifest =
          File('android/app/src/wear/AndroidManifest.xml').readAsStringSync();
      expect(manifest, contains('.wear.$className'),
          reason:
              'wear AndroidManifest.xml is missing the $className receiver');
    });
  });

  group('wear deep links stay in sync (Dart↔Kotlin)', () {
    // Same contract as the phone widget's DEEP_LINK, extended to the watch:
    // the tile trampoline and the complications both hand the app a
    // postbox://claim URI, which lib/deep_links.dart has to accept or the tap
    // silently opens the app without scanning.
    final sources = RegExp(r"'(\w+)',")
        .allMatches(
          RegExp(r'kClaimDeepLinkSources = <String>\{([^}]*)\}')
                  .firstMatch(File('lib/deep_links.dart').readAsStringSync())
                  ?.group(1) ??
              '',
        )
        .map((m) => m.group(1)!)
        .toSet();

    test('Dart declares the sources the Kotlin actually sends', () {
      expect(sources, containsAll(<String>['widget', 'tile', 'complication']),
          reason: 'parsed kClaimDeepLinkSources = $sources');
    });

    test('every Kotlin DEEP_LINK literal is accepted by the Dart parser', () {
      const files = <String, String>{
        'android/app/src/main/kotlin/com/code418/postbox_game/PostboxWidgetProvider.kt':
            'widget',
        'android/app/src/wear/kotlin/com/code418/postbox_game/wear/WearTileLaunchActivity.kt':
            'tile',
        'android/app/src/wear/kotlin/com/code418/postbox_game/wear/PostboxComplicationServices.kt':
            'complication',
      };
      files.forEach((path, expectedSource) {
        final kt = File(path).readAsStringSync();
        final m = RegExp(r'DEEP_LINK\s*=\s*"([^"]+)"').firstMatch(kt);
        expect(m, isNotNull, reason: 'DEEP_LINK constant not found in $path');
        final uri = Uri.parse(m!.group(1)!);
        expect(isClaimDeepLink(uri), isTrue,
            reason: 'lib/deep_links.dart rejects "${m.group(1)}" from $path; '
                'the tap would open the app without scanning');
        expect(uri.queryParameters['source'], equals(expectedSource),
            reason: '$path should identify itself as source=$expectedSource '
                'so the entry points stay distinguishable in analytics');
      });
    });
  });

  group('install referrer stays in sync (Dart↔Kotlin↔web)', () {
    final kt = File('android/app/src/main/kotlin/com/code418/postbox_game/'
            'InstallReferrerChannel.kt')
        .readAsStringSync();

    test('channel, method and final error code match', () {
      expect(kt, contains('const val CHANNEL = "${InstallReferrer.name}"'));
      expect(kt, contains('const val METHOD = "${InstallReferrer.method}"'));
      expect(kt, contains('-> "${InstallReferrer.unsupported}"'));
    });

    test('the invite page writes the key the app reads', () {
      expect(File('web/invite.html').readAsStringSync(),
          contains('&$kReferrerInviteKey='));
    });
  });

  group('Google ID token channel stays in sync (Dart↔Kotlin)', () {
    // The watch signs in through this channel. A name that drifts on either
    // side fails only on the wrist (MissingPluginException), and a renamed
    // error code turns a cancel into "Sign-in failed".
    final kt = File('android/app/src/main/kotlin/com/code418/postbox_game/'
            'GoogleIdTokenChannel.kt')
        .readAsStringSync();
    String ktConst(String name) =>
        RegExp('const val $name = "([^"]+)"').firstMatch(kt)?.group(1) ??
        '<$name not found>';

    test('channel and method names match', () {
      expect(ktConst('CHANNEL'), GoogleIdTokenChannel.name);
      expect(ktConst('METHOD'), GoogleIdTokenChannel.method);
      expect(ktConst('SIGN_OUT'), GoogleIdTokenChannel.signOutMethod);
    });

    test('Kotlin sends exactly the error codes Dart handles', () {
      final body = RegExp(r'fun errorCode\([^)]*\)[^{]*\{([^}]*)\}')
              .firstMatch(kt)
              ?.group(1) ??
          '';
      final codes = RegExp(r'->\s*"([^"]+)"')
          .allMatches(body)
          .map((m) => m.group(1)!)
          .toSet();
      expect(codes, {
        GoogleIdTokenChannel.canceled,
        GoogleIdTokenChannel.interrupted,
        GoogleIdTokenChannel.providerConfiguration,
        'unknown',
      });
    });
  });

  group('notification targets stay in sync', () {
    // A name only one side knows makes a tap open the wrong screen silently.
    test('NotificationTarget (Dart) == PUSH_TARGETS (TS)', () {
      final ts = File('functions/src/_notifications.ts').readAsStringSync();
      final body = RegExp(r'PUSH_TARGETS = \[([^\]]*)\]').firstMatch(ts);
      expect(body, isNotNull, reason: 'PUSH_TARGETS not found');
      final names = RegExp('"([^"]+)"')
          .allMatches(body!.group(1)!)
          .map((m) => m.group(1)!)
          .toSet();
      expect(names, NotificationTarget.values.map((t) => t.name).toSet());
    });

    test('every target but the recap is one of Home\'s tabs', () {
      final home = File('lib/home.dart').readAsStringSync();
      final tabs = RegExp(r'_tabNames = \[([^\]]*)\]').firstMatch(home)!;
      for (final t in NotificationTarget.values) {
        if (t == NotificationTarget.unpacked) continue;
        expect(tabs.group(1), contains("'${t.name}'"));
      }
    });
  });

  group('leaderboard size stays in sync', () {
    // The client only says "outside the top N" when a board is full; below
    // that, a missing player simply hasn't scored. A drift would mislabel one
    // or the other.
    test('kLeaderboardSize (Dart) == both merge limits (TS)', () {
      final dart = File('lib/leaderboard_screen.dart').readAsStringSync();
      final dartM =
          RegExp(r'const int kLeaderboardSize\s*=\s*(\d+)').firstMatch(dart);
      expect(dartM, isNotNull, reason: 'kLeaderboardSize not found');
      final ts =
          File('functions/src/_leaderboardUtils.ts').readAsStringSync();
      final limits = RegExp(r'limit\s*=\s*(\d+)')
          .allMatches(ts)
          .map((m) => int.parse(m.group(1)!))
          .toList();
      expect(limits, hasLength(2),
          reason: 'expected the period and lifetime merge limits');
      for (final l in limits) {
        expect(l, int.parse(dartM!.group(1)!));
      }
    });
  });

  group('claim radius stays in sync', () {
    // The Dart side controls the nearby-scan + claim-distance UI; the TS side
    // controls the server-authoritative geohash lookup. A drift means the
    // user can stand inside the client's claim ring but the server refuses
    // (or vice versa: server lets users claim outside the visualised ring).
    //
    // Mirrors the explicit "Must match" comment in startScoring.ts.
    test('AppPreferences.claimRadiusMeters == CLAIM_RADIUS_METERS', () {
      final appPrefsDart = File('lib/app_preferences.dart').readAsStringSync();
      final startScoringTs =
          File('functions/src/startScoring.ts').readAsStringSync();
      // Dart side is a `double` literal — match either form (30 or 30.0).
      final dartM = RegExp(r'claimRadiusMeters\s*=\s*(\d+(?:\.\d+)?)')
          .firstMatch(appPrefsDart);
      expect(dartM, isNotNull, reason: 'claimRadiusMeters not found in Dart');
      final dart = double.parse(dartM!.group(1)!);
      final ts = _extractIntConst(startScoringTs, 'CLAIM_RADIUS_METERS');
      expect(dart, equals(ts.toDouble()));
    });
  });

  group('Remote Config game-balance defaults stay in sync', () {
    // v1.4: claim_radius_meters + points_by_monarch are Remote-Config-driven,
    // but the hard-coded constants remain the canonical fallback. The RC
    // *defaults* must therefore equal those constants (ship first with defaults
    // == current code), and the server safety bounds (_config.ts) must match
    // the client's (RemoteConfigService) so a value the client accepts isn't
    // rejected server-side (or vice versa).

    test('RC points_by_monarch default JSON == MonarchInfo.points', () {
      final decoded =
          (jsonDecode(RemoteConfigService.defaultPointsByMonarchJson)
                  as Map<String, dynamic>)
              .map((k, v) => MapEntry(k, v as int));
      expect(decoded, equals(MonarchInfo.points));
    });

    test('RC claim_radius_meters default == AppPreferences.claimRadiusMeters',
        () {
      expect(
        RemoteConfigService.defaults[RemoteConfigService.keyClaimRadiusMeters],
        equals(AppPreferences.claimRadiusMeters),
      );
    });

    test('server _config.ts fallback + safety bounds match the Dart client',
        () {
      final configTs = File('functions/src/_config.ts').readAsStringSync();
      expect(_extractIntConst(configTs, 'DEFAULT_CLAIM_RADIUS_METERS'),
          equals(AppPreferences.claimRadiusMeters.toInt()));
      expect(_extractIntConst(configTs, 'MIN_CLAIM_RADIUS_METERS'),
          equals(RemoteConfigService.minClaimRadiusMeters.toInt()));
      expect(_extractIntConst(configTs, 'MAX_CLAIM_RADIUS_METERS'),
          equals(RemoteConfigService.maxClaimRadiusMeters.toInt()));
      expect(_extractIntConst(configTs, 'MIN_MONARCH_POINTS'),
          equals(RemoteConfigService.minMonarchPoints));
      expect(_extractIntConst(configTs, 'MAX_MONARCH_POINTS'),
          equals(RemoteConfigService.maxMonarchPoints));
    });
  });

  group('Remote Config template file stays deployable and in sync', () {
    // remoteconfig.template.json is what `firebase deploy --only remoteconfig`
    // publishes as the CLIENT template. Two failure modes guarded here, both
    // of which actually bit during v1.4:
    //
    //   1. A parameter exists in RemoteConfigService.defaults but not in the
    //      template, so the key never reaches production and the client
    //      silently serves its in-app default forever. Nothing errors — which
    //      is exactly how claim_radius_meters / points_by_monarch reached the
    //      v1.4 ship gate absent from both templates.
    //   2. A description grows past the Remote Config API's 256-char limit and
    //      the deploy dies with 400 DESCRIPTION_EXCEEDS_MAXIMUM_SIZE — at
    //      deploy time, against production, instead of in CI.
    //
    // IMPORTANT: only the game-balance pair is asserted equal to the code
    // defaults (the v1.4 ship gate requires publishing them with values equal
    // to code). The kill switches deliberately DIVERGE: the Dart default is
    // the safe in-app fallback (false = feature visible), while the template
    // mirrors live production state (kill_switch_route_mode is currently true,
    // hiding Route Mode from everyone outside the Admin audience). Do not
    // "fix" a future failure here by equating those — that would silently
    // re-enable Route Mode for all users on the next deploy.

    /// Remote Config API cap on any `description` field.
    const maxDescriptionChars = 256;

    late Map<String, dynamic> params;
    late Map<String, dynamic> template;

    setUpAll(() {
      template =
          jsonDecode(File('remoteconfig.template.json').readAsStringSync())
              as Map<String, dynamic>;
      params = template['parameters'] as Map<String, dynamic>;
    });

    /// The literal default value string for [key], or null if the parameter is
    /// absent or uses `useInAppDefault`.
    String? defaultValueOf(String key) {
      final param = params[key] as Map<String, dynamic>?;
      final defaultValue = param?['defaultValue'] as Map<String, dynamic>?;
      return defaultValue?['value'] as String?;
    }

    test('every RemoteConfigService.defaults key exists in the template', () {
      // Sanity: guard against a parse that silently found nothing.
      expect(params.length, greaterThan(3),
          reason: 'parsed too few template parameters — extraction likely '
              'broke or the template was truncated');

      final codeKeys = RemoteConfigService.defaults.keys.toSet();
      final missing = codeKeys.difference(params.keys.toSet());
      expect(missing, isEmpty,
          reason: 'keys declared in RemoteConfigService.defaults but absent '
              'from remoteconfig.template.json: $missing. The client will '
              'serve its in-app default for these forever — no error, just a '
              'parameter that never reaches production.');
    });

    test('template claim_radius_meters default == the code default', () {
      final raw = defaultValueOf(RemoteConfigService.keyClaimRadiusMeters);
      expect(raw, isNotNull,
          reason: 'claim_radius_meters has no literal defaultValue');
      expect(double.parse(raw!), equals(AppPreferences.claimRadiusMeters),
          reason: 'the published default must start equal to the code default');

      // functions/src/_config.ts reads this via getValue().asNumber(), so the
      // declared valueType has to be NUMBER for the server half to work.
      expect(
        (params[RemoteConfigService.keyClaimRadiusMeters]
            as Map<String, dynamic>)['valueType'],
        equals('NUMBER'),
      );
    });

    test('template points_by_monarch default == MonarchInfo.points', () {
      final raw = defaultValueOf(RemoteConfigService.keyPointsByMonarch);
      expect(raw, isNotNull,
          reason: 'points_by_monarch has no literal defaultValue');
      final decoded = (jsonDecode(raw!) as Map<String, dynamic>)
          .map((k, v) => MapEntry(k, v as int));
      expect(decoded, equals(MonarchInfo.points),
          reason:
              'the published points default drifted from MonarchInfo.points '
              '— publishing this template would re-score the game');

      // Read server-side via getValue().asString(), which returns the raw JSON.
      expect(
        (params[RemoteConfigService.keyPointsByMonarch]
            as Map<String, dynamic>)['valueType'],
        equals('JSON'),
      );
    });

    test('no description exceeds the Remote Config 256-char limit', () {
      final overLong = <String, int>{};
      for (final entry in params.entries) {
        final description =
            (entry.value as Map<String, dynamic>)['description'] as String?;
        if (description != null && description.length > maxDescriptionChars) {
          overLong[entry.key] = description.length;
        }
      }
      final versionDescription = (template['version']
          as Map<String, dynamic>?)?['description'] as String?;
      if (versionDescription != null &&
          versionDescription.length > maxDescriptionChars) {
        overLong['version.description'] = versionDescription.length;
      }

      expect(overLong, isEmpty,
          reason: 'descriptions longer than $maxDescriptionChars chars will '
              'fail the deploy with 400 DESCRIPTION_EXCEEDS_MAXIMUM_SIZE: '
              '$overLong');
    });
  });

  group('every startScoring call site sends an attemptId', () {
    // startScoring is the app's only non-idempotent write, and it is made
    // idempotent SOLELY by the client passing an attemptId whose stored
    // response the server replays (functions/src/_attempts.ts). Without one, a
    // dropped RESPONSE means the claim is recorded but the user is shown a
    // failure, and the follow-up attempt lands in the already-claimed
    // fast-path — so the points are earned and never seen.
    //
    // Wear shipped exactly that bug: it called startScoring with no attemptId
    // while the phone sheet had carried one since v1.5. Both surfaces are
    // checked from source here because the native edge has no widget tests
    // (see the Wear/Car blind spot) and this is precisely where client/server
    // contract drift has bitten before.
    const callSites = <String>[
      'lib/widgets/claim_quiz_sheet.dart',
      'lib/wear/wear_claim_page.dart',
    ];

    for (final path in callSites) {
      test('$path passes attemptId to startScoring', () {
        final source = File(path).readAsStringSync();
        expect(source, contains("httpsCallable('startScoring')"),
            reason: '$path no longer calls startScoring; update this guard');
        expect(source, contains("'attemptId'"),
            reason: 'the startScoring call in $path must send an attemptId, '
                'or a dropped response silently costs the user their claim');
      });
    }

    test('the Android Auto (Kotlin) call site passes attemptId too', () {
      // The car surface is Kotlin in the off-Play `auto` flavour and has no
      // Dart tests at all, so it is checked from here like the region pin in
      // firebase_functions_region_test.dart.
      const path =
          'android/app/src/auto/kotlin/com/code418/postbox_game/car/ClaimAction.kt';
      final source = File(path).readAsStringSync();
      expect(source, contains('getHttpsCallable("startScoring")'),
          reason: '$path no longer calls startScoring; update this guard');
      expect(source, contains('"attemptId"'),
          reason: 'a car loses signal constantly, so a dropped response here '
              'is the MOST likely place to lose a claim, not the least');
    });

    test('the server still accepts and replays attemptId', () {
      final attempts = File('functions/src/_attempts.ts').readAsStringSync();
      expect(attempts, contains('validateAttemptId'));
      expect(attempts, contains('"replay"'),
          reason: 'the replay path is what makes a client retry safe');
    });
  });

  group('every backend collection has an explicit firestore.rules block', () {
    // Firestore denies unmatched paths by default, so a missing block is not
    // itself a hole — but this file deliberately names EVERY collection with
    // the reasoning for its access level, and two (offlineFlushQuotas,
    // retention) were added without one. That convention is what makes the
    // rules reviewable, and it is the thing that stops a genuinely
    // client-facing collection shipping with no considered rule at all.
    //
    // Parsed from the Cloud Functions source so a new collection fails here
    // rather than at the next security review.
    late final Set<String> backendCollections;
    late final String rules;

    setUpAll(() {
      final dir = Directory('functions/src');
      final pattern =
          RegExp(r'''\.collection\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']''');
      backendCollections = {
        for (final entity in dir.listSync())
          if (entity is File && entity.path.endsWith('.ts'))
            ...pattern
                .allMatches(entity.readAsStringSync())
                .map((m) => m.group(1)!),
      };
      rules = File('firestore.rules').readAsStringSync();
    });

    test('parsed at least the collections we know about', () {
      // Guard the guard: if the regex ever stops matching, the loop below
      // would vacuously pass.
      expect(backendCollections,
          containsAll(<String>['claims', 'users', 'postbox']));
      expect(backendCollections.length, greaterThanOrEqualTo(12));
    });

    test('each one appears in firestore.rules', () {
      final missing = backendCollections
          .where((c) => !rules.contains('/$c/'))
          .toList()
        ..sort();
      expect(missing, isEmpty,
          reason: 'these collections are written by Cloud Functions but have '
              'no match block in firestore.rules, so nobody has decided '
              'whether clients may read them: $missing');
    });
  });

  group('maintenance mode reaches every claim surface', () {
    // MaintenanceGuard's own doc: "Server-side enforcement is deliberately out
    // of scope — this is the only gate". startScoring has no server-side
    // maintenance check (only flushOfflineClaims re-checks, precisely because
    // it cannot rely on a client). So every client that can claim MUST both
    // initialise Remote Config and consult the guard, or a maintenance window
    // meant to stop writes doesn't.
    test('startScoring still has no server-side maintenance check', () {
      // If this ever gains one, the client-side gates below stop being the
      // only defence and this group can be relaxed.
      final core = File('functions/src/_claimCore.ts').readAsStringSync();
      final scoring = File('functions/src/startScoring.ts').readAsStringSync();
      expect(core.contains('maintenanceMode'), isFalse);
      expect(scoring.contains('maintenanceMode'), isFalse);
    });

    test('flushOfflineClaims does re-check it server-side', () {
      expect(File('functions/src/flushOfflineClaims.ts').readAsStringSync(),
          contains('maintenanceMode'));
    });

    for (final entry in const {
      'lib/main.dart': 'phone',
      'lib/main_wear.dart': 'wear',
    }.entries) {
      test('${entry.value} entry point initialises Remote Config', () {
        expect(File(entry.key).readAsStringSync(),
            contains('RemoteConfigService.instance.init()'),
            reason: 'without init() every flag reads its type-default, so '
                'maintenance mode and the kill switches are inert on '
                '${entry.value}');
      });
    }

    for (final path in const [
      'lib/widgets/claim_quiz_sheet.dart',
      'lib/wear/wear_claim_page.dart',
    ]) {
      test('$path gates claiming on maintenance mode', () {
        expect(File(path).readAsStringSync(), contains('MaintenanceGuard'),
            reason: 'a claim surface with no maintenance gate can write into '
                'a database that is mid-migration');
      });
    }

    test('the Android Auto claim path gates on maintenance too', () {
      // The car can't reach MaintenanceGuard (no Dart engine in that runtime),
      // so it reads the same Remote Config key directly. Assert the key string
      // matches the Dart constant — a rename on either side would silently
      // un-gate the car.
      final source = File(
        'android/app/src/auto/kotlin/com/code418/postbox_game/car/ClaimAction.kt',
      ).readAsStringSync();
      expect(source, contains('maintenanceModeOn()'));
      expect(source, contains('"${RemoteConfigService.keyMaintenanceMode}"'),
          reason: 'the car reads the maintenance flag by raw key; it must '
              'match RemoteConfigService.keyMaintenanceMode');
    });
  });

  group('annual recap ("Unpacked") facts shared with the Cloud Functions', () {
    // The recap's availability window lives in functions/src/_unpacked.ts
    // (written onto each summary doc) and as the app's fallback when a summary
    // lacks the fields. The Remote Config keys are read by the app AND, for
    // the launch push, by functions/src/buildUnpacked.ts from the client
    // template (the key names live in functions/src/_config.ts, so the review
    // dashboard can read them without loading the schedulers): a key renamed
    // on one side would leave the push off forever.
    late String unpackedTs;
    late String configTs;
    late Map<String, dynamic> templateParams;

    setUpAll(() {
      unpackedTs = File('functions/src/_unpacked.ts').readAsStringSync();
      configTs = File('functions/src/_config.ts').readAsStringSync();
      templateParams = (jsonDecode(
              File('remoteconfig.template.json').readAsStringSync())
          as Map<String, dynamic>)['parameters'] as Map<String, dynamic>;
    });

    test('the window fallback matches unpackedWindow', () {
      final from = RegExp(r'availableFrom: `\$\{year\}-(\d\d-\d\d)`')
          .firstMatch(unpackedTs)
          ?.group(1);
      final until =
          RegExp(r'availableUntil: `\$\{year \+ 1\}-(\d\d-\d\d)`')
              .firstMatch(unpackedTs)
              ?.group(1);
      expect(from, isNotNull, reason: 'availableFrom not found in _unpacked.ts');
      expect(until, isNotNull,
          reason: 'availableUntil not found in _unpacked.ts');

      final dart = UnpackedSummary.fromMap(const {}, year: 2026);
      expect(dart.availableFrom, '2026-$from');
      expect(dart.availableUntil, '2027-$until');
    });

    test('the launch push reads the same keys the app and template use', () {
      String tsKey(String name) {
        final v = RegExp('export const $name = "([^"]+)"')
            .firstMatch(configTs)
            ?.group(1);
        expect(v, isNotNull, reason: '$name not found in _config.ts');
        return v!;
      }

      final enabled = tsKey('KEY_UNPACKED_ENABLED');
      final notify = tsKey('KEY_UNPACKED_NOTIFY_ENABLED');
      expect(enabled, RemoteConfigService.keyUnpackedEnabled);
      for (final key in [enabled, notify]) {
        expect(templateParams.containsKey(key), isTrue,
            reason: '$key is read by unpackedLaunchNotify but is missing from '
                'remoteconfig.template.json, so the push could never be '
                'switched on');
      }
    });
  });

  group('postbox links stay in sync (Dart, TypeScript, web page, config)', () {
    late String publicTs;
    late String pageHtml;

    setUpAll(() {
      publicTs = File('functions/src/_postboxPublic.ts').readAsStringSync();
      pageHtml = File('web/postbox.html').readAsStringSync();
    });

    test('the link-code pattern is the same literal in all three', () {
      final dart = kPostboxLinkCodePattern.pattern;
      final ts = RegExp(r'export const POSTBOX_LINK_CODE_RE = /(.+)/;')
          .firstMatch(publicTs)
          ?.group(1);
      final js = RegExp(r'const CODE_PATTERN = /(.+)/;')
          .firstMatch(pageHtml)
          ?.group(1);
      expect(ts, dart);
      expect(js, dart);
      // Never the invite length, so the two codes can't be confused.
      expect(normalisePostboxLinkCode('ABCD2345'), isNull);
      expect(normaliseInviteCode('ABCDEFGHJK'), isNull);
    });

    test("the page's src sanitiser is get.html's, and Dart's", () {
      String sanitiser(String html) => RegExp(
              r"raw\.toLowerCase\(\)\.replace\(/\[\^a-z0-9_-\]/g, ''\)\.slice\(0, 40\)")
          .stringMatch(html)!;
      expect(sanitiser(pageHtml),
          sanitiser(File('web/get.html').readAsStringSync()));
      expect(sanitisePostboxSrc('Reddit_Postboxes!!'), 'reddit_postboxes');
    });

    test('monarch labels match MonarchInfo.labels', () {
      final block = RegExp(r'MONARCH_LABELS[^=]*= \{([^}]*)\}')
          .firstMatch(publicTs)!
          .group(1)!;
      final ts = {
        for (final m in RegExp(r'(\w+): "([^"]*)"').allMatches(block))
          m.group(1)!: m.group(2)!,
      };
      expect(ts, MonarchInfo.labels);
    });

    test('cypher phrases match the share card', () {
      final block = RegExp(r'CYPHER_PHRASES[^=]*= \{([^}]*)\}')
          .firstMatch(publicTs)!
          .group(1)!;
      final ts = {
        for (final m in RegExp(r'(\w+): "([^"]*)"').allMatches(block))
          m.group(1)!: m.group(2)!,
      };
      for (final cypher in MonarchInfo.all) {
        expect(ts[cypher] ?? 'a', cypherPhrase(cypher), reason: cypher);
      }
    });

    test('county names drop the same ONS suffixes', () {
      final ts = RegExp(r'export const COUNTY_SUFFIX_RE = /(.+)/;')
          .firstMatch(publicTs)
          ?.group(1);
      final dart = RegExp(r"RegExp\(r'([^']+)'\)").firstMatch(
          File('lib/unpacked/unpacked_stats.dart')
              .readAsStringSync()
              .split('String countyDisplayName')[1])?.group(1);
      expect(ts, dart);
      expect(countyDisplayName('Bristol, City of'), 'Bristol');
    });

    test('Hosting sends /api/postbox to the function, /postbox to the page',
        () {
      final hosting =
          jsonDecode(File('firebase.json').readAsStringSync())['hosting'];
      final rewrites = (hosting['rewrites'] as List).cast<Map>();
      int indexOf(String source) =>
          rewrites.indexWhere((r) => r['source'] == source);
      final api = rewrites[indexOf('/api/postbox/**')];
      final region = RegExp(r'FUNCTION_REGION = "([^"]+)"')
          .firstMatch(File('functions/src/_region.ts').readAsStringSync())!
          .group(1);
      expect(api['function'], {'functionId': 'postboxInfo', 'region': region});
      expect(rewrites[indexOf('/postbox/**')]['destination'], '/postbox.html');
      // Both before the Flutter app's fallback, which matches any path
      // without a dot.
      final fallback =
          rewrites.indexWhere((r) => r['destination'] == '/index.html');
      expect(fallback, isNonNegative);
      expect(indexOf('/api/postbox/**'), lessThan(fallback));
      expect(indexOf('/postbox/**'), lessThan(fallback));
      expect(File('functions/src/index.ts').readAsStringSync(),
          contains('postboxInfo,'));
    });

    test('both phone-side manifests accept invite and postbox links', () {
      for (final path in [
        'android/app/src/phone/AndroidManifest.xml',
        'android/app/src/auto/AndroidManifest.xml',
      ]) {
        final xml = File(path).readAsStringSync();
        final prefixes = RegExp(r'android:pathPrefix="([^"]+)"')
            .allMatches(xml)
            .map((m) => m.group(1)!)
            .toSet();
        expect(prefixes, {'/invite/', '/postbox/'}, reason: path);
        final hosts = RegExp(r'android:host="([^"]+)"')
            .allMatches(xml)
            .map((m) => m.group(1)!)
            .toSet();
        expect(hosts, containsAll(['invite', 'postbox']), reason: path);
        // Every https path the app claims is one a parser accepts.
        for (final prefix in prefixes) {
          final code = prefix == '/invite/' ? 'ABCD2345' : 'ABCDEFGHJK';
          final uri = Uri.parse('https://$kInviteHost$prefix$code');
          expect(parseInviteLink(uri) != null || parsePostboxLink(uri) != null,
              isTrue,
              reason: '$path claims $prefix but no parser accepts $uri');
        }
      }
    });

    test('every path the iOS association file claims has a parser', () {
      final aasa = jsonDecode(
          File('web/.well-known/apple-app-site-association')
              .readAsStringSync());
      final components = [
        for (final d in aasa['applinks']['details'] as List)
          for (final c in d['components'] as List) c['/'] as String,
      ];
      expect(components, isNotEmpty);
      for (final pattern in components) {
        final sample = pattern
            .replaceFirst('/invite/*', '/invite/ABCD2345')
            .replaceFirst('/postbox/*', '/postbox/ABCDEFGHJK');
        final uri = Uri.parse('https://$kInviteHost$sample');
        expect(parseInviteLink(uri) != null || parsePostboxLink(uri) != null,
            isTrue,
            reason: 'the AASA claims $pattern but no parser accepts $uri');
      }
    });
  });
}

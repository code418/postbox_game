import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/home.dart';
import 'package:postbox_game/james_messages.dart';

void main() {
  test('the first-scan nudge is for players with nothing claimed', () {
    expect(hasNeverClaimed(null), isTrue);
    expect(hasNeverClaimed({'displayName': 'A'}), isTrue);
    expect(hasNeverClaimed({'uniquePostboxesClaimed': 1}), isFalse);
  });

  test('the next cypher is never the one just claimed', () {
    expect(JamesMessages.firstClaimNext('EIIR'), contains('a GR next'));
    expect(JamesMessages.firstClaimNext(null), contains('a GR next'));
    for (final george in ['GR', 'GVR', 'GVIR']) {
      expect(JamesMessages.firstClaimNext(george), contains('a VR next'));
    }
  });

  test('the guide speaks in house style', () {
    final lines = [
      for (var i = 0; i < 20; i++) JamesMessages.firstScanNudge.resolve(),
      JamesMessages.firstClaimNext('EIIR'),
      JamesMessages.firstClaimNext('GR'),
    ];
    for (final line in lines) {
      expect(line, isNot(contains('\u2014')));
    }
  });

  test('Settings and the server use the same switch for the nudges', () {
    expect(File('functions/src/firstWeekNudge.ts').readAsStringSync(),
        contains('prefs?.firstWeek !== false'));
    expect(File('lib/settings_screen.dart').readAsStringSync(),
        contains("_setNotifPref('firstWeek', v)"));
  });
}

import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/avatar/avatar_config.dart';

void main() {
  test('toMap and tryFromMap round-trip', () {
    final rng = Random(7);
    for (var i = 0; i < 50; i++) {
      final cfg = AvatarConfig.random(rng);
      expect(AvatarConfig.tryFromMap(cfg.toMap()), cfg);
    }
  });

  test('the default avatar uses real ids, not fallbacks', () {
    final map = AvatarConfig.defaultPostie().toMap();
    expect(map['hat'], 'postman');
    expect(map['hair'], 'side');
    expect(map['bg'], 'navy');
  });

  test('nothing recognisable gives null, so initials show', () {
    for (final raw in [null, 'x', 3, [], {}, {'skin': 'nope'}, {'other': 'x'}]) {
      expect(AvatarConfig.tryFromMap(raw), isNull, reason: '$raw');
    }
  });

  test("another player's malformed map never throws", () {
    for (final bad in [double.nan, double.infinity, 1, true, null, [], {}]) {
      final cfg = AvatarConfig.tryFromMap({'skin': 'tan', 'hat': bad});
      expect(cfg![AvatarSlot.skin].id, 'tan');
      expect(cfg[AvatarSlot.hat].id, 'none');
    }
  });

  test('an unknown part falls back to the first option, keeping the rest', () {
    final cfg = AvatarConfig.tryFromMap({'hat': 'from-a-newer-app', 'skin': 'deep'})!;
    expect(cfg[AvatarSlot.hat], AvatarSlot.hat.options.first);
    expect(cfg[AvatarSlot.skin].id, 'deep');
  });

  test('cycle wraps both ways', () {
    final cfg = AvatarConfig.fromIds(const {});
    final back = cfg.cycle(AvatarSlot.hat, -1);
    expect(back[AvatarSlot.hat], AvatarSlot.hat.options.last);
    expect(back.cycle(AvatarSlot.hat, 1), cfg);
    expect(back.hashCode == cfg.hashCode, isFalse);
  });
}

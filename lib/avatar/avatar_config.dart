import 'dart:math';

import 'avatar_parts.dart';

/// One slot the user can pick from in the avatar creator. [key] is the field
/// name in the saved map, and also the art folder's name for drawn slots. The
/// keys are repeated in firestore.rules and functions/src/_leaderboardUtils.ts
/// (pinned by test/cross_language_sync_test.dart).
enum AvatarSlot {
  background('bg', 'Background', avatarBackgrounds),
  skin('skin', 'Skin Tone', avatarSkin),
  head('head', 'Head Shape', avatarHeads),
  hair('hair', 'Hair Style', avatarHair),
  hairColor('hairColor', 'Hair Colour', avatarHairColors),
  eyes('eyes', 'Eyes', avatarEyes),
  nose('nose', 'Nose', avatarNoses),
  facial('facial', 'Facial Hair', avatarFacial),
  glasses('glasses', 'Glasses', avatarGlasses),
  hat('hat', 'Hat', avatarHats);

  final String key;
  final String label;
  final List<AvatarOption> options;
  const AvatarSlot(this.key, this.label, this.options);

  AvatarOption? byId(Object? id) {
    for (final option in options) {
      if (option.id == id) return option;
    }
    return null;
  }
}

/// A player's avatar: one option per slot, saved by id.
class AvatarConfig {
  final Map<AvatarSlot, AvatarOption> _options;

  const AvatarConfig._(this._options);

  /// Missing and unknown ids become the slot's first option.
  factory AvatarConfig.fromIds(Map<AvatarSlot, String> ids) => AvatarConfig._({
        for (final slot in AvatarSlot.values)
          slot: slot.byId(ids[slot]) ?? slot.options.first,
      });

  /// The starting point for a player with no avatar yet.
  factory AvatarConfig.defaultPostie() => AvatarConfig.fromIds(const {
        AvatarSlot.background: 'navy',
        AvatarSlot.skin: 'peach',
        AvatarSlot.head: 'oval',
        AvatarSlot.hair: 'side',
        AvatarSlot.hairColor: 'brown',
        AvatarSlot.eyes: 'happy',
        AvatarSlot.nose: 'button',
        AvatarSlot.facial: 'none',
        AvatarSlot.glasses: 'none',
        AvatarSlot.hat: 'postman',
      });

  factory AvatarConfig.random([Random? rng]) {
    final r = rng ?? Random();
    return AvatarConfig._({
      for (final slot in AvatarSlot.values)
        // Half of all shuffles go hatless, so hair gets seen too.
        slot: slot == AvatarSlot.hat && r.nextBool()
            ? slot.options.first
            : slot.options[r.nextInt(slot.options.length)],
    });
  }

  /// Parse from Firestore `users/{uid}.avatar`. Never throws: other players'
  /// maps are untrusted, and one bad avatar must not break a whole list. Null
  /// when nothing in it is recognised, so the caller shows initials.
  static AvatarConfig? tryFromMap(Object? raw) {
    if (raw is! Map) return null;
    final ids = <AvatarSlot, String>{};
    for (final slot in AvatarSlot.values) {
      final option = slot.byId(raw[slot.key]);
      if (option != null) ids[slot] = option.id;
    }
    return ids.isEmpty ? null : AvatarConfig.fromIds(ids);
  }

  Map<String, String> toMap() =>
      {for (final slot in AvatarSlot.values) slot.key: this[slot].id};

  AvatarOption operator [](AvatarSlot slot) => _options[slot]!;

  /// The colour option of a colour slot.
  AvatarColorOption colorOf(AvatarSlot slot) =>
      this[slot] as AvatarColorOption;

  int indexOf(AvatarSlot slot) => slot.options.indexOf(this[slot]);

  AvatarConfig cycle(AvatarSlot slot, int direction) {
    final next = (indexOf(slot) + direction) % slot.options.length;
    return AvatarConfig._({..._options, slot: slot.options[next]});
  }

  @override
  bool operator ==(Object other) =>
      other is AvatarConfig &&
      AvatarSlot.values.every((slot) => other[slot].id == this[slot].id);

  @override
  int get hashCode =>
      Object.hashAll([for (final slot in AvatarSlot.values) this[slot].id]);
}

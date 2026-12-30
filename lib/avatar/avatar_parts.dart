// The catalogue of Postie avatar parts: ids and names only.
//
// The drawings are SVG files, one per part, at assets/avatar/<slot>/<id>.svg.
// They are templates meant to be redrawn by hand: overwrite the file and
// rebuild, with no change here. See assets/avatar/README.md.
//
// Ids are saved in players' avatars, so never rename or reuse one. Order is
// only the order the creator cycles through, and is free to change. The first
// option of each slot is what an unknown id falls back to.

/// One choice in an avatar slot.
class AvatarOption {
  final String id;
  final String name;

  /// Whether the option has a drawing. False for "none" options and colours.
  final bool hasArt;

  const AvatarOption(this.id, this.name, {this.hasArt = true});
}

/// A colour choice, as opaque ARGB.
class AvatarColorOption extends AvatarOption {
  final int color;

  /// Darker companion tone (skin only).
  final int? shade;

  const AvatarColorOption(super.id, super.name, this.color, [this.shade])
      : super(hasArt: false);
}

const List<AvatarColorOption> avatarBackgrounds = [
  AvatarColorOption('red', 'Pillar Box', 0xFFC8102E),
  AvatarColorOption('navy', 'Royal Navy', 0xFF0A1931),
  AvatarColorOption('gold', 'Gold', 0xFFFFB400),
  AvatarColorOption('parch', 'Parchment', 0xFFFFF8F0),
  AvatarColorOption('mint', 'Sorting', 0xFFA8D4BC),
  AvatarColorOption('dusk', 'Dusk', 0xFF6B7BA8),
  AvatarColorOption('stamp', 'Stamp Blue', 0xFF005EB8),
  AvatarColorOption('hedge', 'Hedgerow', 0xFF4A7848),
];

const List<AvatarColorOption> avatarSkin = [
  AvatarColorOption('fair', 'Fair', 0xFFFFD9C4, 0xFFE8B79A),
  AvatarColorOption('peach', 'Peach', 0xFFFFC9A8, 0xFFE8A582),
  AvatarColorOption('tan', 'Tan', 0xFFD9A178, 0xFFB8825C),
  AvatarColorOption('olive', 'Olive', 0xFFC89070, 0xFFA47050),
  AvatarColorOption('brown', 'Brown', 0xFF9A6645, 0xFF764A30),
  AvatarColorOption('deep', 'Deep', 0xFF5E3A22, 0xFF3E2413),
  AvatarColorOption('mint', 'Mint', 0xFFB8E6C9, 0xFF8DC9A3),
  AvatarColorOption('lilac', 'Lilac', 0xFFD4B8E8, 0xFFB094CC),
];

const List<AvatarColorOption> avatarHairColors = [
  AvatarColorOption('black', 'Black', 0xFF1A1A1A),
  AvatarColorOption('brown', 'Brown', 0xFF6B4226),
  AvatarColorOption('chestnut', 'Chestnut', 0xFF8B5A2B),
  AvatarColorOption('blond', 'Blond', 0xFFE8C174),
  AvatarColorOption('ginger', 'Ginger', 0xFFC86428),
  AvatarColorOption('grey', 'Grey', 0xFFA8A8A8),
  AvatarColorOption('white', 'White', 0xFFF0ECE4),
  AvatarColorOption('blue', 'Blue', 0xFF3F6FB8),
];

const List<AvatarOption> avatarHeads = [
  AvatarOption('oval', 'Oval'),
  AvatarOption('round', 'Round'),
  AvatarOption('square', 'Square'),
  AvatarOption('long', 'Long'),
  AvatarOption('heart', 'Heart'),
  AvatarOption('chubby', 'Chubby'),
  AvatarOption('narrow', 'Narrow'),
  AvatarOption('pointed', 'Pointed'),
];

const List<AvatarOption> avatarHair = [
  AvatarOption('bald', 'Bald', hasArt: false),
  AvatarOption('crop', 'Short Crop'),
  AvatarOption('side', 'Side Parting'),
  AvatarOption('quiff', 'Quiff'),
  AvatarOption('curly', 'Curly'),
  AvatarOption('long', 'Long'),
  AvatarOption('mohawk', 'Mohawk'),
  AvatarOption('bun', 'Top Bun'),
];

const List<AvatarOption> avatarEyes = [
  AvatarOption('dots', 'Dots'),
  AvatarOption('round', 'Round'),
  AvatarOption('happy', 'Happy'),
  AvatarOption('sleepy', 'Sleepy'),
  AvatarOption('wide', 'Wide'),
  AvatarOption('wink', 'Wink'),
  AvatarOption('side', 'Looking Aside'),
  AvatarOption('stern', 'Stern'),
];

const List<AvatarOption> avatarNoses = [
  AvatarOption('button', 'Button'),
  AvatarOption('long', 'Long'),
  AvatarOption('wide', 'Wide'),
  AvatarOption('pointy', 'Pointy'),
  AvatarOption('hook', 'Hooked'),
  AvatarOption('small', 'Small'),
  AvatarOption('round', 'Round'),
  AvatarOption('snub', 'Snub'),
];

const List<AvatarOption> avatarFacial = [
  AvatarOption('none', 'Clean Shaven', hasArt: false),
  AvatarOption('mustache', 'Moustache'),
  AvatarOption('handlebar', 'Handlebar'),
  AvatarOption('goatee', 'Goatee'),
  AvatarOption('chinstrap', 'Chin Strap'),
  AvatarOption('fullbeard', 'Full Beard'),
  AvatarOption('stubble', 'Stubble'),
  AvatarOption('soulpatch', 'Soul Patch'),
];

const List<AvatarOption> avatarGlasses = [
  AvatarOption('none', 'None', hasArt: false),
  AvatarOption('round', 'Round'),
  AvatarOption('square', 'Square'),
  AvatarOption('aviator', 'Aviator'),
  AvatarOption('halfmoon', 'Half-Moon'),
  AvatarOption('shades', 'Dark Shades'),
  AvatarOption('monocle', 'Monocle'),
  AvatarOption('eyepatch', 'Eye Patch'),
];

const List<AvatarOption> avatarHats = [
  AvatarOption('none', 'No Hat', hasArt: false),
  AvatarOption('postman', 'Postman Cap'),
  AvatarOption('beanie', 'Beanie'),
  AvatarOption('bowler', 'Bowler'),
  AvatarOption('flatcap', 'Flat Cap'),
  AvatarOption('helmet', 'Bike Helmet'),
  AvatarOption('crown', 'Crown'),
  AvatarOption('tophat', 'Top Hat'),
];

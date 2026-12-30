import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'avatar_config.dart';

/// Every part file is drawn on this square canvas.
const double kAvatarCanvas = 200;

/// Placeholder colours in the part files, swapped for the player's choices.
/// Documented for artists in assets/avatar/README.md.
const int kSkinPlaceholder = 0x00FF00;
const int kSkinShadePlaceholder = 0x00CC00;
const int kHairPlaceholder = 0xFF00FF;

String _path(String folder, String id) => 'assets/avatar/$folder/$id.svg';

/// The part files that make up [config], back to front.
List<String> avatarLayers(AvatarConfig config) {
  String? part(AvatarSlot slot) =>
      config[slot].hasArt ? _path(slot.key, config[slot].id) : null;
  return <String?>[
    _path('base', 'body'),
    part(AvatarSlot.head),
    _path('base', 'cheeks'),
    part(AvatarSlot.facial),
    _path('base', 'mouth'),
    part(AvatarSlot.nose),
    _path('base', 'brows'),
    part(AvatarSlot.eyes),
    part(AvatarSlot.hair),
    part(AvatarSlot.glasses),
    part(AvatarSlot.hat),
  ].nonNulls.toList();
}

/// Swaps the placeholder colours, keeping any transparency. Every other colour
/// is drawn as it is in the file.
@immutable
class AvatarColorMapper extends ColorMapper {
  final int skin;
  final int skinShade;
  final int hair;

  const AvatarColorMapper({
    required this.skin,
    required this.skinShade,
    required this.hair,
  });

  factory AvatarColorMapper.of(AvatarConfig config) {
    final skin = config.colorOf(AvatarSlot.skin);
    return AvatarColorMapper(
      skin: skin.color,
      skinShade: skin.shade ?? skin.color,
      hair: config.colorOf(AvatarSlot.hairColor).color,
    );
  }

  @override
  Color substitute(
      String? id, String elementName, String attributeName, Color color) {
    final argb = color.toARGB32();
    final replacement = switch (argb & 0xFFFFFF) {
      kSkinPlaceholder => skin,
      kSkinShadePlaceholder => skinShade,
      kHairPlaceholder => hair,
      _ => null,
    };
    if (replacement == null) return color;
    return Color((argb & 0xFF000000) | (replacement & 0xFFFFFF));
  }

  @override
  bool operator ==(Object other) =>
      other is AvatarColorMapper &&
      other.skin == skin &&
      other.skinShade == skinShade &&
      other.hair == hair;

  @override
  int get hashCode => Object.hash(skin, skinShade, hair);
}

/// Composes part files into one picture per avatar and remembers the recent
/// ones, so a face appears whole and scrolling a list doesn't reload it.
class AvatarArt {
  AvatarArt._();

  static const int _maxCached = 200;
  static final Map<AvatarConfig, ui.Picture> _cache = {};
  static final Map<AvatarConfig, Future<ui.Picture>> _loading = {};

  /// The picture for [config] if it is already composed.
  static ui.Picture? cached(AvatarConfig config) {
    final picture = _cache.remove(config);
    if (picture != null) _cache[config] = picture; // most recently used last
    return picture;
  }

  /// Composes [config] on a [kAvatarCanvas] square. Fails if a part file is
  /// missing or can't be parsed.
  static Future<ui.Picture> load(AvatarConfig config) {
    final ready = cached(config);
    if (ready != null) return Future.value(ready);
    return _loading[config] ??=
        // A block body: remove() returns this very future, and whenComplete
        // would wait for it forever.
        _compose(config).whenComplete(() {
      _loading.remove(config);
    });
  }

  static Future<ui.Picture> _compose(AvatarConfig config) async {
    final mapper = AvatarColorMapper.of(config);
    final layers = await Future.wait([
      for (final path in avatarLayers(config))
        vg.loadPicture(SvgAssetLoader(path, colorMapper: mapper), null),
    ]);
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    for (final layer in layers) {
      canvas.save();
      // Drawing programs may write a physical size (mm); fit it to the canvas.
      canvas.scale(kAvatarCanvas / layer.size.width,
          kAvatarCanvas / layer.size.height);
      canvas.drawPicture(layer.picture);
      canvas.restore();
    }
    final picture = recorder.endRecording();
    for (final layer in layers) {
      layer.picture.dispose();
    }
    _cache[config] = picture;
    // Evicted pictures may still be on screen, so leave them to the collector
    // instead of disposing them.
    if (_cache.length > _maxCached) _cache.remove(_cache.keys.first);
    return picture;
  }
}

import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/avatar/avatar_art.dart';
import 'package:postbox_game/avatar/avatar_config.dart';
import 'package:postbox_game/avatar/postie_avatar.dart';

/// Checks the hand-editable art in assets/avatar, so a redraw the app can't use
/// fails here with a reason instead of showing up as a missing face.
void main() {
  const baseParts = ['body', 'cheeks', 'mouth', 'brows'];
  final drawnSlots =
      AvatarSlot.values.where((s) => s.options.any((o) => o.hasArt)).toList();
  final expected = {
    for (final id in baseParts) 'assets/avatar/base/$id.svg',
    for (final slot in drawnSlots)
      for (final o in slot.options)
        if (o.hasArt) 'assets/avatar/${slot.key}/${o.id}.svg',
  };

  test('every catalogue part has a file, and every file a catalogue entry', () {
    final onDisk = Directory('assets/avatar')
        .listSync(recursive: true)
        .whereType<File>()
        .map((f) => f.path.replaceAll(r'\', '/'))
        .where((p) => !p.endsWith('README.md'))
        .toSet();
    expect(expected.difference(onDisk), isEmpty, reason: 'files missing');
    expect(onDisk.difference(expected), isEmpty,
        reason: 'files with no entry in lib/avatar/avatar_parts.dart');
  });

  test('ids are unique in a slot and fit the rules and server limits', () {
    for (final slot in AvatarSlot.values) {
      final ids = [for (final o in slot.options) o.id];
      expect(ids.toSet().length, ids.length, reason: slot.key);
      for (final id in ids) {
        expect(id, matches(r'^[A-Za-z0-9_-]{1,32}$'));
      }
    }
  });

  group('art file', () {
    for (final path in expected) {
      testWidgets(path, (tester) async {
        final svg = File(path).readAsStringSync();
        expect(svg, matches(RegExp(r'''viewBox=["']0 0 200 200["']''')),
            reason: '$path: the canvas must stay 200 x 200');
        for (final tag in ['style', 'image', 'text', 'filter', 'foreignObject']) {
          expect(svg, isNot(matches(RegExp('<(svg:)?$tag[\\s>/]'))),
              reason: "$path: the app can't draw <$tag>. "
                  'See assets/avatar/README.md, "Saving".');
        }
        await tester.runAsync(() async {
          final info = await vg.loadPicture(SvgAssetLoader(path), null);
          expect(info.size.aspectRatio, 1, reason: '$path: must be square');
        });
      });
    }
  });

  test('recoloured parts use their placeholder colour', () {
    void uses(String folder, String colour) {
      for (final p in expected.where((p) => p.contains('/$folder/'))) {
        expect(File(p).readAsStringSync().toUpperCase(), contains(colour),
            reason: '$p: would ignore the colour the player picked');
      }
    }

    uses('head', '#00FF00');
    uses('hair', '#FF00FF');
    uses('facial', '#FF00FF');
  });

  test('the colour mapper swaps only placeholders and keeps transparency', () {
    const mapper = AvatarColorMapper(
        skin: 0xFF112233, skinShade: 0xFF445566, hair: 0xFF778899);
    Color map(int c) => mapper.substitute(null, 'path', 'fill', Color(c));
    expect(map(0xFF00FF00), const Color(0xFF112233));
    expect(map(0xFF00CC00), const Color(0xFF445566));
    expect(map(0x80FF00FF), const Color(0x80778899));
    expect(map(0xFFC8102E), const Color(0xFFC8102E));
  });

  Future<Color> pixel(ui.Picture picture, int x, int y) async {
    final image = await picture.toImage(200, 200);
    final data = (await image.toByteData())!;
    final i = (y * 200 + x) * 4;
    return Color.fromARGB(data.getUint8(i + 3), data.getUint8(i),
        data.getUint8(i + 1), data.getUint8(i + 2));
  }

  testWidgets('a composed avatar takes the chosen skin colour', (tester) async {
    await tester.runAsync(() async {
      for (final skin in AvatarSlot.skin.options) {
        final cfg = AvatarConfig.fromIds({AvatarSlot.skin: skin.id});
        final face = await pixel(await AvatarArt.load(cfg), 100, 97);
        expect(face.toARGB32(), cfg.colorOf(AvatarSlot.skin).color,
            reason: skin.id);
      }
      expect(AvatarArt.cached(AvatarConfig.fromIds(const {})), isNotNull);
    });
  });

  testWidgets('PostieAvatar shows initials without a config', (tester) async {
    await tester.pumpWidget(const MaterialApp(
        home: PostieAvatar(config: null, size: 40, fallbackName: 'Ann Lee')));
    expect(find.text('AL'), findsOneWidget);
  });
}

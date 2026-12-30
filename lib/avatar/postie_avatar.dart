import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import '../display_name_utils.dart';
import '../theme.dart';
import 'avatar_art.dart';
import 'avatar_config.dart';

/// A circular avatar drawn from an [AvatarConfig].
///
/// With no [config], or if its art can't be drawn, shows [InitialsAvatar].
class PostieAvatar extends StatefulWidget {
  final AvatarConfig? config;
  final double size;
  final String? fallbackName;

  const PostieAvatar({
    super.key,
    required this.config,
    required this.size,
    this.fallbackName,
  });

  @override
  State<PostieAvatar> createState() => _PostieAvatarState();
}

class _PostieAvatarState extends State<PostieAvatar> {
  ui.Picture? _picture;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _resolve();
  }

  @override
  void didUpdateWidget(PostieAvatar old) {
    super.didUpdateWidget(old);
    if (old.config != widget.config) _resolve();
  }

  /// Uses the composed picture at once when there is one. Otherwise the
  /// previous picture stays up while the new one loads.
  void _resolve() {
    _failed = false;
    final config = widget.config;
    if (config == null) {
      _picture = null;
      return;
    }
    final ready = AvatarArt.cached(config);
    if (ready != null) {
      _picture = ready;
      return;
    }
    AvatarArt.load(config).then((picture) {
      if (mounted && widget.config == config) {
        setState(() => _picture = picture);
      }
    }, onError: (Object e) {
      debugPrint('avatar art failed to load: $e');
      if (mounted && widget.config == config) setState(() => _failed = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final config = widget.config;
    if (config == null || _failed) {
      return InitialsAvatar(name: widget.fallbackName ?? '', size: widget.size);
    }
    return CustomPaint(
      size: Size.square(widget.size),
      painter: _AvatarPainter(
        picture: _picture,
        background: Color(config.colorOf(AvatarSlot.background).color),
      ),
    );
  }
}

class _AvatarPainter extends CustomPainter {
  final ui.Picture? picture;
  final Color background;

  const _AvatarPainter({required this.picture, required this.background});

  @override
  void paint(Canvas canvas, Size size) {
    const centre = Offset(kAvatarCanvas / 2, kAvatarCanvas / 2);
    const radius = kAvatarCanvas / 2 - 1;
    canvas.scale(size.width / kAvatarCanvas);
    canvas.drawCircle(centre, radius, Paint()..color = background);
    final picture = this.picture;
    if (picture != null) {
      canvas.save();
      canvas.clipPath(Path()
        ..addOval(Rect.fromCircle(center: centre, radius: radius)));
      canvas.drawPicture(picture);
      canvas.restore();
    }
    canvas.drawCircle(
      centre,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = const Color(0xFF1A1A1A),
    );
  }

  @override
  bool shouldRepaint(_AvatarPainter old) =>
      old.picture != picture || old.background != background;
}

/// Coloured circle with up-to-2-letter initials. Default fallback when a user
/// hasn't customised an avatar.
class InitialsAvatar extends StatelessWidget {
  final String name;
  final double size;
  final Color? backgroundColor;

  const InitialsAvatar({
    super.key,
    required this.name,
    required this.size,
    this.backgroundColor,
  });

  @override
  Widget build(BuildContext context) {
    return CircleAvatar(
      radius: size / 2,
      backgroundColor: backgroundColor ?? postalRed,
      child: Text(
        initialsFor(name),
        style: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.bold,
          fontSize: size * 0.36,
        ),
      ),
    );
  }
}

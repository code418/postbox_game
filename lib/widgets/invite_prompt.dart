import 'package:material_ui/material_ui.dart';
import 'package:postbox_game/services/invite_service.dart';
import 'package:postbox_game/services/invite_share.dart';
import 'package:postbox_game/theme.dart';

/// Whether a claim was good enough to ask the player to bring a friend: a
/// rare find (7 points or more a box, as the share nudge has it) or a streak
/// milestone. Not every claim, or the ask becomes wallpaper.
bool isInviteMoment({
  required int claimedCount,
  required int pointsEarned,
  required bool streakMilestone,
}) =>
    streakMilestone || (claimedCount > 0 && pointsEarned / claimedCount >= 7);

/// "Invite a friend", inline on the claim success sheet. Not a dialog: a
/// claim already has at most one of those (notifications, then rating).
class InvitePrompt extends StatefulWidget {
  const InvitePrompt({
    super.key,
    required this.uid,
    this.loadCode = InviteService.myCode,
    this.share = shareInvite,
  });

  final String uid;

  /// Seams for tests.
  final Future<String?> Function(String uid) loadCode;
  final Future<void> Function({
    required String uid,
    required String? code,
    required String source,
  }) share;

  @override
  State<InvitePrompt> createState() => _InvitePromptState();
}

class _InvitePromptState extends State<InvitePrompt> {
  bool _busy = false;

  Future<void> _invite() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      // Fetched on the tap, not when the card appears: most claims never
      // use it. Without a code the message falls back to the player's UID.
      final code = await widget.loadCode(widget.uid);
      if (!mounted) return;
      await widget.share(uid: widget.uid, code: code, source: 'claim');
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text("Couldn't open the invite. Please try again.")));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          children: [
            Text(
              'Postboxes are better with a rival',
              style: theme.textTheme.titleSmall
                  ?.copyWith(fontWeight: FontWeight.w600),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              "Send a friend your invite and you'll see each other on the "
              'friends leaderboard.',
              style: theme.textTheme.bodySmall,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.sm),
            TextButton.icon(
              onPressed: _busy ? null : _invite,
              icon: _busy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.person_add_alt_1_outlined),
              label: const Text('Invite a friend'),
            ),
          ],
        ),
      ),
    );
  }
}

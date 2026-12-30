import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../maintenance_guard.dart';
import '../theme.dart';
import 'avatar_config.dart';
import 'avatar_parts.dart';
import 'postie_avatar.dart';

/// "Your Postie Profile" — the avatar workshop.
///
/// Reads users/{uid}.avatar on open, lets the user cycle / randomise parts,
/// and saves back to Firestore. Display sites (friends list, leaderboards,
/// profile) read from the same field and re-render.
class AvatarCreatorScreen extends StatefulWidget {
  const AvatarCreatorScreen({super.key, this.firestore, this.uid});

  /// Overrides for tests.
  final FirebaseFirestore? firestore;
  final String? uid;

  static Route<void> route() =>
      MaterialPageRoute(builder: (_) => const AvatarCreatorScreen());

  @override
  State<AvatarCreatorScreen> createState() => _AvatarCreatorScreenState();
}

class _AvatarCreatorScreenState extends State<AvatarCreatorScreen> {
  AvatarConfig? _saved; // Last persisted version; null until loaded / first save.
  late AvatarConfig _draft;
  bool _loading = true;
  bool _saving = false;
  String? _loadError;

  FirebaseFirestore get _firestore =>
      widget.firestore ?? FirebaseFirestore.instance;

  String? get _uid => widget.uid ?? FirebaseAuth.instance.currentUser?.uid;

  @override
  void initState() {
    super.initState();
    _draft = AvatarConfig.defaultPostie();
    _load();
  }

  Future<void> _load() async {
    final uid = _uid;
    if (uid == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    try {
      final doc = await _firestore
          .collection('users')
          .doc(uid)
          .get();
      final stored = AvatarConfig.tryFromMap(doc.data()?['avatar']);
      if (!mounted) return;
      setState(() {
        _saved = stored;
        // Surface the saved avatar (if any) so the user starts editing what
        // they already have rather than a fresh default.
        _draft = stored ?? AvatarConfig.defaultPostie();
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadError = 'Could not load your avatar.';
          _loading = false;
        });
      }
    }
  }

  void _retryLoad() {
    setState(() {
      _loadError = null;
      _loading = true;
    });
    _load();
  }

  Future<void> _save() async {
    final uid = _uid;
    if (uid == null ||
        MaintenanceGuard.blocked(context, actionLabel: 'save your avatar')) {
      return;
    }
    final draft = _draft;
    setState(() => _saving = true);
    try {
      // update() replaces the whole map. A merging set() would keep stray keys,
      // which the rules reject.
      await _firestore
          .collection('users')
          .doc(uid)
          .update({'avatar': draft.toMap()})
          .timeout(const Duration(seconds: 8));
      if (!mounted) return;
      setState(() => _saved = draft);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text(
                'Avatar saved. Leaderboards update with your next claim.')),
      );
    } on TimeoutException {
      // Offline, a write only completes once the server confirms it. Firestore
      // has queued it, so don't keep the player waiting.
      if (!mounted) return;
      setState(() => _saved = draft);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text(
                "No signal. Your avatar will save when you're back online.")),
      );
    } on FirebaseException catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not save your avatar. Please try again.')),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _randomise() {
    HapticFeedback.lightImpact();
    setState(() => _draft = AvatarConfig.random());
  }

  void _cycle(AvatarSlot slot, int direction) {
    setState(() => _draft = _draft.cycle(slot, direction));
  }

  void _revert() {
    final saved = _saved;
    if (saved != null) setState(() => _draft = saved);
  }

  @override
  Widget build(BuildContext context) {
    final hasUnsavedChanges = _saved != null && _saved != _draft;
    final isFirstSave = _saved == null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Your Postie'),
        actions: [
          IconButton(
            icon: const Icon(Icons.shuffle),
            tooltip: 'Surprise me',
            onPressed: _loading || _saving || _loadError != null
                ? null
                : _randomise,
          ),
        ],
      ),
      body: _loading
          ? const Padding(
              padding: EdgeInsets.only(bottom: kJamesStripClearance),
              child: Center(child: CircularProgressIndicator(color: postalRed)),
            )
          : _loadError != null
              ? Padding(
                  padding: const EdgeInsets.only(bottom: kJamesStripClearance),
                  child: Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.error_outline,
                            size: 48,
                            color: Theme.of(context).colorScheme.onSurfaceVariant),
                        const SizedBox(height: AppSpacing.md),
                        Text(_loadError!,
                            style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: AppSpacing.md),
                        TextButton(
                          onPressed: _retryLoad,
                          child: const Text('Try again'),
                        ),
                      ],
                    ),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(AppSpacing.md,
                      AppSpacing.md, AppSpacing.md, kJamesStripClearance + 16),
                  children: [
                    _StageCard(config: _draft),
                    const SizedBox(height: AppSpacing.md),
                    Card(
                      margin: EdgeInsets.zero,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.sm),
                        child: Column(
                          children: [
                            for (final slot in AvatarSlot.values)
                              _SlotRow(
                                slot: slot,
                                config: _draft,
                                onPrev: () => _cycle(slot, -1),
                                onNext: () => _cycle(slot, 1),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (hasUnsavedChanges)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: OutlinedButton.icon(
                          onPressed: _saving ? null : _revert,
                          icon: const Icon(Icons.undo, size: 18),
                          label: const Text('Discard changes'),
                        ),
                      ),
                    FilledButton(
                      onPressed: _saving || (!isFirstSave && !hasUnsavedChanges)
                          ? null
                          : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                color: Colors.white,
                                strokeWidth: 2,
                              ),
                            )
                          : Text(isFirstSave ? 'Set as my avatar' : 'Save changes'),
                    ),
                  ],
                ),
    );
  }
}

class _StageCard extends StatelessWidget {
  final AvatarConfig config;
  const _StageCard({required this.config});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
            AppSpacing.md, AppSpacing.lg, AppSpacing.md, AppSpacing.md),
        child: Column(
          children: [
            PostieAvatar(config: config, size: 220),
            const SizedBox(height: AppSpacing.md),
            Text(
              'Tap arrows to cycle each part, or shuffle the lot.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SlotRow extends StatelessWidget {
  final AvatarSlot slot;
  final AvatarConfig config;
  final VoidCallback onPrev;
  final VoidCallback onNext;

  const _SlotRow({
    required this.slot,
    required this.config,
    required this.onPrev,
    required this.onNext,
  });

  @override
  Widget build(BuildContext context) {
    final option = config[slot];
    final swatch = option is AvatarColorOption ? Color(option.color) : null;
    return Padding(
      padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md, vertical: AppSpacing.xs),
      child: Row(
        children: [
          SizedBox(
            width: 96,
            child: Text(
              slot.label,
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.6,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.chevron_left),
            onPressed: onPrev,
            visualDensity: VisualDensity.compact,
            tooltip: 'Previous ${slot.label}',
          ),
          Expanded(
            child: Row(
              children: [
                if (swatch != null) ...[
                  Container(
                    width: 16,
                    height: 16,
                    decoration: BoxDecoration(
                      color: swatch,
                      shape: BoxShape.circle,
                      border: Border.all(color: const Color(0xFF1A1A1A), width: 1.2),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                ],
                Expanded(
                  child: Text(
                    option.name,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Text(
                  '${config.indexOf(slot) + 1}/${slot.options.length}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                ),
              ],
            ),
          ),
          IconButton(
            icon: const Icon(Icons.chevron_right),
            onPressed: onNext,
            visualDensity: VisualDensity.compact,
            tooltip: 'Next ${slot.label}',
          ),
        ],
      ),
    );
  }
}

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart' show setEquals;
import 'package:material_ui/material_ui.dart';
import 'package:postbox_game/avatar/avatar_config.dart';
import 'package:postbox_game/avatar/postie_avatar.dart';
import 'package:postbox_game/county_heatmap.dart';
import 'package:postbox_game/james_controller.dart';
import 'package:postbox_game/james_messages.dart';
import 'package:postbox_game/london_date.dart';
import 'package:postbox_game/services/crashlytics_helper.dart';
import 'package:postbox_game/services/perf_service.dart';
import 'package:postbox_game/theme.dart';
import 'package:postbox_game/user_profile_page.dart';
import 'package:postbox_game/widgets/stale_data_chip.dart';

/// How many entries the server keeps on each board: mirrors the `limit = 100`
/// default in functions/src/_leaderboardUtils.ts (pinned by
/// test/cross_language_sync_test.dart).
const int kLeaderboardSize = 100;

/// The line under a board the signed-in player isn't on.
///
/// Boards leave out zero scores, so a player missing from a board that isn't
/// full hasn't scored this period; only on a full board are they genuinely
/// "outside the top N". Telling someone who hasn't claimed today that they're
/// outside the top 4 of a 4-entry board was simply wrong.
String notOnBoardText(String period, int shown) {
  if (shown >= kLeaderboardSize) {
    return period == 'lifetime'
        ? 'You\'re outside the top $shown — keep exploring!'
        : 'You\'re outside the top $shown — keep claiming to climb!';
  }
  return switch (period) {
    'daily' => 'No points today yet — claim a postbox to get on the board!',
    'weekly' =>
      'No points this week yet — claim a postbox to get on the board!',
    'monthly' =>
      'No points this month yet — claim a postbox to get on the board!',
    _ => 'Claim your first postbox to get on the board!',
  };
}

/// Leaderboard with Daily, Weekly, Monthly, Lifetime tabs.
/// Reads from Firestore leaderboards/{period}; backend aggregates via Cloud Function.
class LeaderboardScreen extends StatefulWidget {
  const LeaderboardScreen({super.key});

  @override
  State<LeaderboardScreen> createState() => _LeaderboardScreenState();
}

class _LeaderboardScreenState extends State<LeaderboardScreen>
    with SingleTickerProviderStateMixin {
  static const List<String> _periods = [
    'daily',
    'weekly',
    'monthly',
    'lifetime',
    'counties',
  ];
  bool _friendsOnly = true;
  late final TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _periods.length, vsync: this);
    _tabController.addListener(_onTabChanged);
  }

  @override
  void dispose() {
    _tabController.removeListener(_onTabChanged);
    _tabController.dispose();
    super.dispose();
  }

  void _onTabChanged() {
    if (_tabController.indexIsChanging) return;
    if (!mounted) return;
    final period = _periods[_tabController.index];
    if (period == 'lifetime') {
      JamesController.of(context)
          ?.show(JamesMessages.navLifetimeScores.resolve());
    } else if (period == 'counties') {
      JamesController.of(context)
          ?.show(JamesMessages.navCountyLeaders.resolve());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          color: Theme.of(context).colorScheme.surface,
          child: TabBar(
            controller: _tabController,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: _periods
                .map((p) => Tab(text: _tabLabel(p)))
                .toList(),
          ),
        ),
        // Friends-only toggle row. Applies to every tab, including the Map
        // (county heatmap): on = leader among you + your friends, off = global.
        Padding(
          padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md, vertical: AppSpacing.xs),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Friends only',
                  style: Theme.of(context).textTheme.bodyMedium),
              Switch(
                value: _friendsOnly,
                activeThumbColor: postalRed,
                onChanged: (v) {
                  setState(() => _friendsOnly = v);
                  if (v) {
                    JamesController.of(context)
                        ?.show(JamesMessages.navFriendsLeaderboard.resolve());
                  }
                },
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: TabBarView(
            controller: _tabController,
            children: _periods.map<Widget>((period) {
              if (period == 'counties') {
                // The heatmap honours the same friends-only toggle: on colours
                // each county by the leader among you + your friends, off by the
                // global leader.
                return CountyHeatmap(friendsOnly: _friendsOnly);
              }
              if (_friendsOnly) {
                return _FriendsPeriodList(
                  key: ValueKey('friends_$period'),
                  period: period,
                );
              }
              return _LeaderboardList(
                key: ValueKey('global_$period'),
                period: period,
              );
            }).toList(),
          ),
        ),
      ],
    );
  }
}

class _LeaderboardList extends StatefulWidget {
  final String period;

  const _LeaderboardList({super.key, required this.period});

  @override
  State<_LeaderboardList> createState() => _LeaderboardListState();
}

class _LeaderboardListState extends State<_LeaderboardList>
    with AutomaticKeepAliveClientMixin {
  late final Stream<DocumentSnapshot<Map<String, dynamic>>> _stream;
  final String? _currentUid = FirebaseAuth.instance.currentUser?.uid;
  int? _totalPostboxes;

  // Time-to-initial-display trace: started in initState, stopped on the frame
  // that first paints real (or empty) data — captures stream latency + build.
  Future<TraceHandle>? _renderTrace;
  bool _renderTraceDone = false;

  @override
  bool get wantKeepAlive => true;

  bool get _isLifetime => widget.period == 'lifetime';

  @override
  void initState() {
    super.initState();
    _renderTrace = PerfService.start(PerfTraces.leaderboardRender,
        attributes: {PerfTraces.attrPeriod: widget.period});
    // includeMetadataChanges: the "Offline — showing saved data" chip reads
    // metadata.isFromCache. With persistence on, the first snapshot comes
    // from the local cache; if the server then confirms IDENTICAL data, only
    // the metadata changes, and a plain listener is never told. The chip then
    // stayed up while online until the data itself next changed.
    _stream = FirebaseFirestore.instance
        .collection('leaderboards')
        .doc(widget.period)
        .snapshots(includeMetadataChanges: true);
    if (_isLifetime) _loadTotalPostboxes();
  }

  /// One-shot: records the row count and stops the render trace after the next
  /// frame paints. Safe to call from build(); no-ops after the first call.
  void _finishRenderTrace(int rowCount) {
    if (_renderTraceDone) return;
    _renderTraceDone = true;
    final pending = _renderTrace;
    if (pending == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final handle = await pending;
      handle.setMetric(PerfTraces.metricRowCount, rowCount);
      await handle.stop();
    });
  }

  Future<void> _loadTotalPostboxes() async {
    try {
      final doc = await FirebaseFirestore.instance
          .collection('meta')
          .doc('stats')
          .get();
      final total = (doc.data()?['totalPostboxes'] as num?)?.toInt();
      if (mounted && total != null && total > 0) {
        setState(() => _totalPostboxes = total);
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: _stream,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          _finishRenderTrace(0);
          CrashlyticsHelper.recordHandled(
              snapshot.error ?? 'leaderboard snapshot error',
              snapshot.stackTrace,
              reason: 'leaderboard_snapshot:${widget.period}',
              dedupeKey: 'leaderboard_snapshot:${widget.period}');
          return Padding(
            padding: const EdgeInsets.only(bottom: kJamesStripClearance),
            child: Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.error_outline, size: 48,
                      color: Theme.of(context).colorScheme.onSurfaceVariant),
                  const SizedBox(height: AppSpacing.md),
                  Text('Could not load leaderboard',
                      style: Theme.of(context).textTheme.titleMedium),
                ],
              ),
            ),
          );
        }
        if (!snapshot.hasData) {
          return const Padding(
            padding: EdgeInsets.only(bottom: kJamesStripClearance),
            child: Center(child: CircularProgressIndicator(color: postalRed)),
          );
        }
        final data = snapshot.data!.data();
        // Discard entries if the stored periodKey is stale (e.g.
        // newDayScoreboard failed or hasn't yet run at midnight London).
        // Without this, yesterday's rankings would linger on Daily until the
        // first claim of today triggers the server-side periodKey reset.
        final storedPeriodKey = data?['periodKey'] as String?;
        final expectedKey = expectedPeriodKey(widget.period, todayLondon());
        final keyMatches =
            expectedKey == null || storedPeriodKey == expectedKey;
        final entries = keyMatches
            ? (data?['entries'] as List<dynamic>? ?? [])
            : const <dynamic>[];
        _finishRenderTrace(entries.length);
        if (entries.isEmpty) {
          return Padding(
            padding: const EdgeInsets.only(bottom: kJamesStripClearance),
            child: Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.leaderboard_outlined, size: 72,
                      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.2)),
                  const SizedBox(height: AppSpacing.md),
                  Text('No rankings yet',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                          )),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    _isLifetime
                        ? 'Start claiming postboxes to appear here.'
                        : 'No rankings yet — start claiming postboxes to appear here.',
                    style: Theme.of(context)
                        .textTheme
                        .bodySmall
                        ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          );
        }
        final currentUserInList = _currentUid != null &&
            entries.any((e) =>
                e is Map && e['uid'] == _currentUid);
        // Only show the not-on-the-board footer when authenticated but not
        // in the list; omit it for unauthenticated viewers.
        final showFooter = _currentUid != null && !currentUserInList;
        final rangeText = _periodRangeText(widget.period);
        final showRange = rangeText != null;
        // v1.5 offline play: persistence serves this stream from the local
        // cache while offline — right behaviour, but say so.
        final fromCache = snapshot.data!.metadata.isFromCache;

        return Column(children: [
          StaleDataChip(visible: fromCache),
          Expanded(
              child: RefreshIndicator(
          color: postalRed,
          onRefresh: () async {
            // Stream auto-refreshes; this gives user tactile feedback
            await Future.delayed(const Duration(milliseconds: 400));
          },
          child: ListView.builder(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(
                top: AppSpacing.sm, bottom: 100),
            // Extra items at the end: outside-top-N footer then period range.
            itemCount: entries.length +
                (showFooter ? 1 : 0) +
                (showRange ? 1 : 0),
            itemBuilder: (context, index) {
              if (showRange && index == entries.length + (showFooter ? 1 : 0)) {
                return _PeriodRangeFooter(text: rangeText);
              }
              // Footer row: authenticated user is outside the displayed entries.
              if (showFooter && index == entries.length) {
                return Padding(
                  padding: const EdgeInsets.fromLTRB(
                      AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.lg),
                  child: Text(
                    notOnBoardText(widget.period, entries.length),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                  ),
                );
              }

              final e = (entries[index] is Map<String, dynamic>
                  ? entries[index] as Map<String, dynamic>
                  : const <String, dynamic>{});
              final rank = index + 1;
              final displayName = e['displayName'] as String? ?? 'Unknown';
              final entryUid = e['uid'] as String?;
              final isCurrentUser = entryUid != null && entryUid == _currentUid;

              // Lifetime-specific fields
              final uniqueBoxes = _isLifetime
                  ? ((e['uniquePostboxesClaimed'] is num)
                      ? (e['uniquePostboxesClaimed'] as num).toInt()
                      : 0)
                  : 0;
              final totalPoints = _isLifetime
                  ? ((e['totalPoints'] is num)
                      ? (e['totalPoints'] as num).toInt()
                      : 0)
                  : 0;

              // Standard period fields
              final points = !_isLifetime
                  ? ((e['points'] is num) ? (e['points'] as num).toInt() : 0)
                  : 0;

              final pctText = (_isLifetime &&
                      _totalPostboxes != null &&
                      _totalPostboxes! > 0)
                  ? ' (${(uniqueBoxes / _totalPostboxes! * 100).toStringAsFixed(3)}%)'
                  : '';
              final trailingText = _isLifetime
                  ? '$uniqueBoxes ${uniqueBoxes == 1 ? 'box' : 'boxes'}$pctText · $totalPoints pts'
                  : '$points pts';

              return LeaderboardEntryTile(
                rank: rank,
                displayName: displayName,
                avatar: AvatarConfig.tryFromMap(e['avatar']),
                entryUid: entryUid,
                isCurrentUser: isCurrentUser,
                isLifetime: _isLifetime,
                valueText: trailingText,
                scored: _isLifetime
                    ? (uniqueBoxes > 0 || totalPoints > 0)
                    : points > 0,
              );
            },
          ),
        )),
        ]);
      },
    );
  }
}

/// Leaderboard tab showing the current user alongside their friends,
/// ranked by the given period's score. Fetches scores from user documents
/// directly so all friends are visible regardless of global ranking.
class _FriendsPeriodList extends StatefulWidget {
  final String period;
  const _FriendsPeriodList({super.key, required this.period});

  @override
  State<_FriendsPeriodList> createState() => _FriendsPeriodListState();
}

class _FriendsPeriodListState extends State<_FriendsPeriodList>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  /// users/{uid} field that holds this period's running score. lifetime uses
  /// uniquePostboxesClaimed (per Lifetime tab's primary sort key — totalPoints
  /// is the tiebreak, applied separately in the sort comparator below).
  /// Must match the server-side field names written by startScoring.
  static String _scoreFieldFor(String period) => switch (period) {
        'daily' => 'dailyPoints',
        'weekly' => 'weeklyPoints',
        'monthly' => 'monthlyPoints',
        _ => 'uniquePostboxesClaimed', // lifetime
      };

  final String? _currentUid = FirebaseAuth.instance.currentUser?.uid;

  int? _totalPostboxes;

  // Time-to-initial-display trace (see the global list above): started in
  // initState, stopped on the first frame that paints data.
  Future<TraceHandle>? _renderTrace;
  bool _renderTraceDone = false;

  // Stream cached here so that setState (e.g. pull-to-refresh) doesn't
  // recreate the stream and cause StreamBuilder to flash a loading indicator.
  Stream<DocumentSnapshot<Map<String, dynamic>>>? _userStream;

  // Cached fetch future and the key values it was built from.
  // Set inside build() — safe because _scoreFuture is only consumed by
  // the FutureBuilder and never drives setState directly.
  Future<List<Map<String, dynamic>>>? _scoreFuture;
  Set<String> _lastFriendUids = const {};
  // Track the current user's own period scores so that the Friends
  // leaderboard auto-refreshes after the user claims a postbox.
  int _lastPeriodScore = -1;
  int _lastSecondaryScore = -1;

  @override
  void initState() {
    super.initState();
    _renderTrace = PerfService.start(PerfTraces.leaderboardRender,
        attributes: {PerfTraces.attrPeriod: widget.period});
    if (_currentUid != null) {
      _userStream = FirebaseFirestore.instance
          .collection('users')
          .doc(_currentUid)
          .snapshots();
    }
    if (widget.period == 'lifetime') _loadTotalPostboxes();
  }

  void _finishRenderTrace(int rowCount) {
    if (_renderTraceDone) return;
    _renderTraceDone = true;
    final pending = _renderTrace;
    if (pending == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final handle = await pending;
      handle.setMetric(PerfTraces.metricRowCount, rowCount);
      await handle.stop();
    });
  }

  Future<void> _loadTotalPostboxes() async {
    try {
      final doc = await FirebaseFirestore.instance
          .collection('meta')
          .doc('stats')
          .get();
      final total = (doc.data()?['totalPostboxes'] as num?)?.toInt();
      if (mounted && total != null && total > 0) {
        setState(() => _totalPostboxes = total);
      }
    } catch (_) {}
  }

  Future<List<Map<String, dynamic>>> _fetchScores(Set<String> friendUids) async {
    final visibleUids = <String>{
      if (_currentUid != null) _currentUid!,
      ...friendUids,
    }.toList();

    // Firestore's whereIn supports up to 30 values, so split visibleUids into
    // groups of 30 and fire all batches in parallel rather than sequentially —
    // a 200-friend list would otherwise pay 7× round-trip latency.
    const batchSize = 30;
    final batches = <List<String>>[];
    for (var i = 0; i < visibleUids.length; i += batchSize) {
      batches.add(visibleUids.sublist(
          i, (i + batchSize).clamp(0, visibleUids.length)));
    }
    final allDocs = <QueryDocumentSnapshot<Map<String, dynamic>>>[];
    final perBatch = await Future.wait(batches.map((batch) async {
      try {
        final snap = await FirebaseFirestore.instance
            .collection('users')
            .where(FieldPath.documentId, whereIn: batch)
            .get();
        return snap.docs;
      } catch (_) {
        return const <QueryDocumentSnapshot<Map<String, dynamic>>>[];
      }
    }));
    for (final docs in perBatch) {
      allDocs.addAll(docs);
    }

    final isLifetime = widget.period == 'lifetime';
    final scoreField = _scoreFieldFor(widget.period);

    // Zero out stale stored totals from a prior period — e.g. a friend who
    // claimed yesterday still has dailyPoints>0 (the per-user midnight sweep
    // was removed for race-safety; see newDayScoreboard.ts), which would
    // otherwise inflate today's friends leaderboard.
    //
    // Use the per-period marker written by startScoring's lifetime transaction
    // (dailyDate / weekStart / monthStart) rather than lastClaimDate, because
    // lastClaimDate is committed in a separate streak transaction: there's a
    // brief ordering window where dailyPoints is already fresh but
    // lastClaimDate still shows the previous period, which would incorrectly
    // zero a just-claimed score. Fall back to lastClaimDate for accounts that
    // haven't claimed since the per-period markers were introduced.
    // Lifetime fields are cumulative and never need zeroing.
    final today = todayLondon();
    final String? periodStart;
    final String markerField;
    switch (widget.period) {
      case 'daily':
        periodStart = today;
        markerField = 'dailyDate';
      case 'weekly':
        periodStart = weekStartLondon(today);
        markerField = 'weekStart';
      case 'monthly':
        periodStart = monthStartLondon(today);
        markerField = 'monthStart';
      default:
        periodStart = null;
        markerField = '';
    }

    int scoreFor(Map<String, dynamic> data) {
      final stored = (data[scoreField] as num?)?.toInt() ?? 0;
      if (periodStart == null) return stored;
      final marker = data[markerField] as String?;
      if (marker != null) return marker == periodStart ? stored : 0;
      // Legacy fallback for accounts that claimed before the per-period
      // markers were written.
      final lastClaim = data['lastClaimDate'] as String?;
      if (lastClaim == null || lastClaim.compareTo(periodStart) < 0) return 0;
      return stored;
    }

    final entries = allDocs
        .where((d) => d.exists)
        .map((d) => <String, dynamic>{
              'uid': d.id,
              'displayName': d.data()['displayName'] as String? ?? 'Unknown',
              'avatar': d.data()['avatar'],
              'score': scoreFor(d.data()),
              'uniquePostboxesClaimed':
                  (d.data()['uniquePostboxesClaimed'] as num?)?.toInt() ?? 0,
              'totalPoints':
                  (d.data()['lifetimePoints'] as num?)?.toInt() ?? 0,
            })
        .toList();

    // Match the server's mergeLifetimeEntries / mergePeriodEntries: break
    // every tier on uid ascending so two friends with the same score don't
    // visibly reshuffle on every refresh (Dart's sort is stable but the
    // _fetchScores result order depends on whereIn-batch iteration, which is
    // not order-preserving across rebuilds).
    int byUid(Map<String, dynamic> a, Map<String, dynamic> b) =>
        (a['uid'] as String).compareTo(b['uid'] as String);
    if (isLifetime) {
      entries.sort((a, b) {
        final ua = a['uniquePostboxesClaimed'] as int;
        final ub = b['uniquePostboxesClaimed'] as int;
        if (ub != ua) return ub - ua;
        final ta = a['totalPoints'] as int;
        final tb = b['totalPoints'] as int;
        if (tb != ta) return tb - ta;
        return byUid(a, b);
      });
    } else {
      entries.sort((a, b) {
        final sa = a['score'] as int;
        final sb = b['score'] as int;
        if (sb != sa) return sb - sa;
        return byUid(a, b);
      });
    }
    return entries;
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_currentUid == null || _userStream == null) {
      _finishRenderTrace(0);
      return const Padding(
        padding: EdgeInsets.only(bottom: kJamesStripClearance),
        child: Center(child: CircularProgressIndicator(color: postalRed)),
      );
    }

    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: _userStream,
      builder: (context, userSnap) {
        if (userSnap.hasError) {
          CrashlyticsHelper.recordHandled(
              userSnap.error ?? 'friends user snapshot error',
              userSnap.stackTrace,
              reason: 'leaderboard_friends_user:${widget.period}',
              dedupeKey: 'leaderboard_friends_user:${widget.period}');
          return Padding(
            padding: const EdgeInsets.only(bottom: kJamesStripClearance),
            child: Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.error_outline,
                      size: 48,
                      color: Theme.of(context).colorScheme.onSurfaceVariant),
                  const SizedBox(height: AppSpacing.md),
                  Text('Could not load friends',
                      style: Theme.of(context).textTheme.titleMedium),
                ],
              ),
            ),
          );
        }
        if (!userSnap.hasData) {
          return const Padding(
            padding: EdgeInsets.only(bottom: kJamesStripClearance),
            child: Center(child: CircularProgressIndicator(color: postalRed)),
          );
        }

        final userData = userSnap.data!.data();
        final friendUids = (userData?['friends'] as List<dynamic>?)
                ?.whereType<String>()
                .toSet() ??
            <String>{};

        // Trigger a new fetch when the friends list changes OR when the
        // current user's own period scores change (e.g. after claiming).
        final scoreField = _scoreFieldFor(widget.period);
        final myPeriodScore = (userData?[scoreField] as num?)?.toInt() ?? 0;
        final mySecondaryScore =
            (userData?['lifetimePoints'] as num?)?.toInt() ?? 0;
        final friendsChanged = !setEquals(_lastFriendUids, friendUids);
        final scoresChanged = myPeriodScore != _lastPeriodScore ||
            mySecondaryScore != _lastSecondaryScore;
        if (friendsChanged || scoresChanged) {
          _lastFriendUids = friendUids;
          _lastPeriodScore = myPeriodScore;
          _lastSecondaryScore = mySecondaryScore;
          _scoreFuture = _fetchScores(friendUids);
        }

        return FutureBuilder<List<Map<String, dynamic>>>(
          future: _scoreFuture,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting &&
                snap.data == null) {
              return const Padding(
                padding: EdgeInsets.only(bottom: kJamesStripClearance),
                child: Center(child: CircularProgressIndicator(color: postalRed)),
              );
            }
            if (snap.hasError) {
              _finishRenderTrace(0);
              CrashlyticsHelper.recordHandled(
                  snap.error ?? 'friends scores error', snap.stackTrace,
                  reason: 'leaderboard_friends_scores:${widget.period}',
                  dedupeKey: 'leaderboard_friends_scores:${widget.period}');
              return Padding(
                padding: const EdgeInsets.only(bottom: kJamesStripClearance),
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.error_outline,
                          size: 48,
                          color: Theme.of(context).colorScheme.onSurfaceVariant),
                      const SizedBox(height: AppSpacing.md),
                      Text('Could not load leaderboard',
                          style: Theme.of(context).textTheme.titleMedium),
                    ],
                  ),
                ),
              );
            }

            final entries = snap.data!;
            _finishRenderTrace(entries.length);

            if (entries.isEmpty) {
              return Padding(
                padding: const EdgeInsets.only(bottom: kJamesStripClearance),
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.group_outlined,
                            size: 48,
                            color: Theme.of(context).colorScheme.onSurfaceVariant),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          'No scores yet',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          'Add friends from the Friends tab to see how you compare.',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                color: Theme.of(context)
                                    .colorScheme
                                    .onSurfaceVariant,
                              ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }

            final rangeText = _periodRangeText(widget.period);
            final showRange = rangeText != null;
            return RefreshIndicator(
              color: postalRed,
              onRefresh: () {
                setState(() {
                  _scoreFuture = _fetchScores(_lastFriendUids);
                });
                return _scoreFuture!;
              },
              child: ListView.builder(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.only(
                    top: AppSpacing.sm, bottom: 100),
                itemCount: entries.length + (showRange ? 1 : 0),
                itemBuilder: (context, index) {
                  if (showRange && index == entries.length) {
                    return _PeriodRangeFooter(text: rangeText);
                  }
                  final e = entries[index];
                  final rank = index + 1;
                  final displayName = e['displayName'] as String? ?? 'Unknown';
                  final entryUid = e['uid'] as String?;
                  final isCurrentUser = entryUid != null && entryUid == _currentUid;
                  final isLifetime = widget.period == 'lifetime';

                  final String trailingText;
                  if (isLifetime) {
                    final uniqueBoxes = e['uniquePostboxesClaimed'] as int;
                    final totalPoints = e['totalPoints'] as int;
                    final pctText = (_totalPostboxes != null && _totalPostboxes! > 0)
                        ? ' (${(uniqueBoxes / _totalPostboxes! * 100).toStringAsFixed(3)}%)'
                        : '';
                    trailingText =
                        '$uniqueBoxes ${uniqueBoxes == 1 ? 'box' : 'boxes'}$pctText · $totalPoints pts';
                  } else {
                    final score = e['score'] as int;
                    trailingText = '$score pts';
                  }

                  return LeaderboardEntryTile(
                    rank: rank,
                    displayName: displayName,
                    avatar: AvatarConfig.tryFromMap(e['avatar']),
                    entryUid: entryUid,
                    isCurrentUser: isCurrentUser,
                    isLifetime: isLifetime,
                    valueText: trailingText,
                    // Unlike the global lists, this one shows every friend
                    // whether or not they've claimed, so a medal has to be
                    // earned rather than merely landed on.
                    scored: isLifetime
                        ? ((e['uniquePostboxesClaimed'] as int) > 0 ||
                            (e['totalPoints'] as int) > 0)
                        : (e['score'] as int) > 0,
                  );
                },
              ),
            );
          },
        );
      },
    );
  }

}

/// Rank indicator shared by every leaderboard row: trophy icons for the top
/// three, a numbered avatar otherwise.
///
/// [scored] guards the medals. The global lists never need it — the server's
/// mergePeriodEntries omits zero-point entries entirely — but the friends-only
/// list deliberately shows EVERY friend regardless of ranking, so on a quiet
/// day the top three can all be on nothing. Handing a bronze trophy to someone
/// who hasn't claimed is daft on its own, and worse than daft when several
/// friends are tied on zero: the tie breaks on uid, so the medal goes to
/// whoever happens to sort first.
Widget _rankBadge(BuildContext context, int rank, {bool scored = true}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  final brandText = dark ? AppColors.brandTextDark : AppColors.brandTextLight;
  switch (scored ? rank : 0) {
    case 1:
      return const Icon(Icons.emoji_events, color: postalGold, size: 32);
    case 2:
      return Icon(Icons.emoji_events,
          color: dark ? AppColors.mutedTextDark : AppColors.mutedTextLight,
          size: 32);
    case 3:
      return Icon(Icons.emoji_events,
          color: dark ? const Color(0xFFD9A26A) : const Color(0xFF8C5A2B),
          size: 32);
    default:
      return CircleAvatar(
        radius: 16,
        backgroundColor: brandText.withValues(alpha: dark ? 0.18 : 0.12),
        child: Text(
          '$rank',
          style: TextStyle(
              color: brandText, fontSize: 13, fontWeight: FontWeight.w600),
        ),
      );
  }
}

/// A single leaderboard row, shared by the global and friends-only lists.
///
/// Lifetime entries carry a long stats string ("N boxes (x%) · M pts"). On a
/// portrait phone that competes for width with the name, so for lifetime the
/// stats drop to their own row (`subtitle`); period tabs keep the short
/// "X pts" value in `trailing`.
@visibleForTesting
class LeaderboardEntryTile extends StatelessWidget {
  const LeaderboardEntryTile({
    super.key,
    required this.rank,
    required this.displayName,
    required this.entryUid,
    required this.isCurrentUser,
    required this.isLifetime,
    required this.valueText,
    this.scored = true,
    this.avatar,
  });

  final int rank;
  final String displayName;

  /// The player's Postie avatar; null falls back to their initials.
  final AvatarConfig? avatar;
  final String? entryUid;
  final bool isCurrentUser;
  final bool isLifetime;

  /// Lifetime: the full stats line (shown on row 2). Period: "X pts" (trailing).
  final String valueText;

  /// False when this entry has nothing on the board yet — suppresses the
  /// top-three medal. See [_rankBadge].
  final bool scored;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final brandText = dark ? AppColors.brandTextDark : AppColors.brandTextLight;
    final valueStyle = Theme.of(context).textTheme.titleSmall?.copyWith(
          color: isCurrentUser
              ? brandText
              : Theme.of(context).colorScheme.onSurfaceVariant,
          fontWeight: isCurrentUser ? FontWeight.bold : FontWeight.normal,
        );
    final valueWidget = Text(
      valueText,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: valueStyle,
    );

    return Card(
      color: isCurrentUser ? postalRed.withValues(alpha: 0.08) : null,
      child: ListTile(
        onTap: entryUid != null
            ? () => Navigator.of(context).push(UserProfilePage.route(entryUid!))
            : null,
        leading: SizedBox(
          width: 68,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _rankBadge(context, rank, scored: scored),
              const SizedBox(width: 4),
              PostieAvatar(config: avatar, size: 32, fallbackName: displayName),
            ],
          ),
        ),
        title: Text(
          displayName,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: isCurrentUser
              ? const TextStyle(fontWeight: FontWeight.bold)
              : null,
        ),
        subtitle: isLifetime
            ? Padding(
                padding: const EdgeInsets.only(top: 2),
                child: valueWidget,
              )
            : null,
        trailing: isLifetime ? null : valueWidget,
      ),
    );
  }
}

String _tabLabel(String period) {
  // 'counties' renders as 'Map' so the tab reads naturally next to D/W/M/L.
  if (period == 'counties') return 'Map';
  return period[0].toUpperCase() + period.substring(1);
}

/// Returns a formatted range label (e.g. "13 – 19 Apr 2026") for the weekly
/// and monthly leaderboards so users can see exactly which days are being
/// counted. Daily is self-evident and lifetime has no bounds — both return null.
String? _periodRangeText(String period) {
  final today = todayLondon();
  switch (period) {
    case 'weekly':
      return formatDateRange(weekStartLondon(today), weekEndLondon(today));
    case 'monthly':
      return formatDateRange(monthStartLondon(today), monthEndLondon(today));
    default:
      return null;
  }
}

class _PeriodRangeFooter extends StatelessWidget {
  const _PeriodRangeFooter({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
          AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.lg),
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
      ),
    );
  }
}

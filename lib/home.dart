import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:postbox_game/admin/admin_abuse_screen.dart';
import 'package:postbox_game/admin/admin_access.dart';
import 'package:postbox_game/admin/admin_remote_config_screen.dart';
import 'package:postbox_game/admin/admin_reports_screen.dart';
import 'package:postbox_game/analytics_service.dart';
import 'package:postbox_game/analytics_user_properties.dart';
import 'package:postbox_game/claim.dart';
import 'package:postbox_game/claim_history_screen.dart';
import 'package:postbox_game/friends_screen.dart';
import 'package:postbox_game/intro.dart';
import 'package:postbox_game/james_controller.dart';
import 'package:postbox_game/james_messages.dart';
import 'package:postbox_game/james_strip.dart';
import 'package:postbox_game/leaderboard_screen.dart';
import 'package:postbox_game/nearby.dart';
import 'package:postbox_game/services/crashlytics_helper.dart';
import 'package:postbox_game/services/notification_taps.dart';
import 'package:postbox_game/services/pending_invite_store.dart';
import 'package:postbox_game/services/pending_postbox_link_store.dart';
import 'package:postbox_game/postbox_link/postbox_link_screen.dart';
import 'package:postbox_game/widgets/invite_accept_flow.dart';
import 'package:postbox_game/reports/my_reports_screen.dart';
import 'package:postbox_game/theme.dart';
import 'package:postbox_game/widgets/maintenance_banner.dart';
import 'package:postbox_game/widgets/offline_banner.dart';
import 'package:postbox_game/services/outbox_sync.dart';
import 'package:postbox_game/unpacked/unpacked_banner.dart';
import 'package:postbox_game/unpacked/unpacked_repository.dart';
import 'package:postbox_game/unpacked/unpacked_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Whether the player behind [userDoc] has never claimed a postbox. A missing
/// doc is a brand-new account whose profile is still being created.
@visibleForTesting
bool hasNeverClaimed(Map<String, dynamic>? userDoc) =>
    ((userDoc?['uniquePostboxesClaimed'] as num?)?.toInt() ?? 0) == 0;

class Home extends StatefulWidget {
  const Home({
    super.key,
    this.initialIndex = 0,
    this.autoScan = false,
    this.unpackedRepository,
  });

  /// Index of the tab to show on first build. 0=Nearby, 1=Claim, 2=Scores,
  /// 3=Friends, 4=History.
  final int initialIndex;

  /// When true, the Claim tab kicks off a scan automatically on first build.
  /// Used by the Android home-screen widget deep-link.
  final bool autoScan;

  /// Source for the December "Your Postboxes Unpacked" recap menu entry.
  /// Injectable for tests; defaults to the Firestore-backed repository.
  final UnpackedRepository? unpackedRepository;

  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> with WidgetsBindingObserver {
  late int _selectedIndex = widget.initialIndex;
  late final JamesController _jamesController = JamesController();
  bool _isAdmin = false;
  UnpackedRecap? _unpacked;
  bool _showUnpackedBanner = false;
  bool _inviteFlowRunning = false;
  bool _postboxLinkRunning = false;

  /// A recap notification was tapped before the recap had loaded.
  bool _openUnpackedWhenLoaded = false;

  static const _destinations = [
    NavigationDestination(
      icon: Icon(Icons.location_searching_outlined),
      selectedIcon: Icon(Icons.location_searching),
      label: 'Nearby',
    ),
    NavigationDestination(
      icon: Icon(Icons.add_location_alt_outlined),
      selectedIcon: Icon(Icons.add_location_alt),
      label: 'Claim',
    ),
    NavigationDestination(
      icon: Icon(Icons.leaderboard_outlined),
      selectedIcon: Icon(Icons.leaderboard),
      label: 'Scores',
    ),
    NavigationDestination(
      icon: Icon(Icons.people_outline),
      selectedIcon: Icon(Icons.people),
      label: 'Friends',
    ),
    NavigationDestination(
      icon: Icon(Icons.map_outlined),
      selectedIcon: Icon(Icons.map),
      label: 'History',
    ),
  ];

  // Tab names indexed by NavigationBar position, shared by the Analytics
  // `tab_selected` event and the Crashlytics `active_tab` key.
  static const List<String> _tabNames = [
    'nearby',
    'claim',
    'scores',
    'friends',
    'history',
  ];

  String _tabName(int i) =>
      (i >= 0 && i < _tabNames.length) ? _tabNames[i] : 'unknown';

  // Keep screens alive via IndexedStack. `autoScan` is only forwarded on
  // first build; re-entering the Claim tab later won't retrigger a scan
  // because the widget is preserved by IndexedStack.
  late final List<Widget> _pages = [
    const Nearby(),
    Claim(autoScan: widget.autoScan),
    const LeaderboardScreen(),
    const FriendsScreen(),
    const ClaimHistoryScreen(),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Narrate offline-outbox flushes through James (v1.5 offline play): the
    // sync fires lastSummary whenever a flush settles banked captures.
    OutboxSync.instance.lastSummary.addListener(_onFlushSummary);
    // Invite links: one opened before sign-in was parked by main.dart and is
    // picked up on the first frame; one opened while Home is up bumps the
    // signal.
    PendingInviteStore.signal.addListener(_takePendingInvite);
    // Postbox links (/postbox/CODE), parked by main.dart the same way.
    PendingPostboxLinkStore.signal.addListener(_takePendingPostboxLink);
    // A tapped notification's destination is parked the same way.
    NotificationTaps.signal.addListener(_takeNotificationTap);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _takeNotificationTap();
      _takePendingInvite();
      _takePendingPostboxLink();
    });
    CrashlyticsHelper.setContext(
        CrashlyticsHelper.keyActiveTab, _tabName(_selectedIndex));
    // The "Admin · Reports" menu item only appears for users holding the
    // `admin` custom claim. Force a token refresh so a recently-granted claim
    // shows up without requiring the user to sign out and back in.
    AdminAccess.isAdmin(forceRefresh: true).then((isAdmin) {
      // Mirror the resolved custom claim into Analytics so Remote Config
      // audiences can target admins / non-admins. Always push, even when
      // false, so a non-admin device doesn't silently inherit a stale
      // "true" from a previous account.
      Analytics.setUserProperty(AnalyticsUserProps.kIsAdmin, boolProp(isAdmin));
      if (mounted && isAdmin) setState(() => _isAdmin = true);
    });
    unawaited(_loadUnpacked());
    unawaited(_nudgeFirstScan());
  }

  /// The account last checked by [_nudgeFirstScan] in this run of the app, so
  /// a Home remount (a widget tap) doesn't repeat it.
  static String? _firstScanCheckedFor;

  /// Points a player who has never claimed at their first postbox. Pushes
  /// can't reach them: the app only asks for notifications after a claim.
  Future<void> _nudgeFirstScan() async {
    try {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null || uid == _firstScanCheckedFor) return;
      _firstScanCheckedFor = uid;
      // Server only: offline, a player this phone hasn't cached looks new.
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get(const GetOptions(source: Source.server));
      if (!hasNeverClaimed(doc.data())) return;
      // Let the screen settle before the guide pipes up.
      await Future<void>.delayed(const Duration(seconds: 3));
      if (mounted) {
        _jamesController.show(JamesMessages.firstScanNudge.resolve());
      }
    } catch (_) {
      // Only a nudge.
    }
  }

  /// Offers the annual recap (menu entry + a once-per-year James nudge) when
  /// UnpackedRepository says it's live for this player.
  Future<void> _loadUnpacked() async {
    String? uid;
    try {
      uid = FirebaseAuth.instance.currentUser?.uid;
    } catch (_) {}
    if (uid == null) return;
    final recap =
        await (widget.unpackedRepository ?? UnpackedRepository()).load(uid);
    if (!mounted || recap == null) return;
    setState(() => _unpacked = recap);
    if (_openUnpackedWhenLoaded) {
      _openUnpackedWhenLoaded = false;
      _openUnpacked();
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!(prefs.getBool(unpackedBannerDoneKey(recap.year)) ?? false) &&
          mounted) {
        setState(() => _showUnpackedBanner = true);
      }
      final key = 'unpacked_nudged_${recap.year}';
      if (prefs.getBool(key) ?? false) return;
      await prefs.setBool(key, true);
      if (mounted) {
        _jamesController.show(JamesMessages.unpackedNudge(recap.year));
      }
    } catch (_) {}
  }

  /// The banner has done its job (opened or dismissed): hide it for good.
  Future<void> _retireUnpackedBanner() async {
    final recap = _unpacked;
    if (recap == null) return;
    setState(() => _showUnpackedBanner = false);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(unpackedBannerDoneKey(recap.year), true);
    } catch (_) {}
  }

  void _openUnpacked() {
    final recap = _unpacked;
    if (recap == null) return;
    unawaited(_retireUnpackedBanner());
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => UnpackedScreen(recap: recap)),
    );
  }

  @override
  void dispose() {
    OutboxSync.instance.lastSummary.removeListener(_onFlushSummary);
    PendingInviteStore.signal.removeListener(_takePendingInvite);
    PendingPostboxLinkStore.signal.removeListener(_takePendingPostboxLink);
    NotificationTaps.signal.removeListener(_takeNotificationTap);
    WidgetsBinding.instance.removeObserver(this);
    _jamesController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // App-resume is a natural "the link may be back" moment: flush any
    // banked offline captures (no-op when the outbox is empty).
    if (state == AppLifecycleState.resumed) {
      unawaited(OutboxSync.instance.flushNow());
    }
  }

  /// Acts on a parked invite: confirm with the player, make the friendship,
  /// then show the Friends tab so they can see who they've just added. The
  /// store is cleared before the dialog, so a Home remount (e.g. a widget
  /// tap) can't show the same invite twice.
  Future<void> _takePendingInvite() async {
    if (_inviteFlowRunning || !mounted) return;
    _inviteFlowRunning = true;
    try {
      final code = await PendingInviteStore.take();
      if (code == null || !mounted) return;
      final added = await runInviteAcceptFlow(context, code);
      if (added && mounted) setState(() => _selectedIndex = 3);
    } finally {
      _inviteFlowRunning = false;
      // A postbox link parked while the invite dialog was up waited for it.
      if (mounted) unawaited(_takePendingPostboxLink());
    }
  }

  /// Acts on a parked postbox link by opening its screen, which works out
  /// how near the player is and opens the claim sheet when they're there.
  /// Waits for an invite dialog rather than stacking a screen behind it.
  Future<void> _takePendingPostboxLink() async {
    if (_postboxLinkRunning || _inviteFlowRunning || !mounted) return;
    _postboxLinkRunning = true;
    try {
      final link = await PendingPostboxLinkStore.take();
      if (link == null || !mounted) return;
      unawaited(Navigator.of(context).push(MaterialPageRoute<void>(
        settings: const RouteSettings(name: 'postbox_link'),
        builder: (_) => PostboxLinkScreen(code: link.code, src: link.src),
      )));
    } finally {
      _postboxLinkRunning = false;
    }
  }

  /// Opens the screen a tapped notification was about.
  void _takeNotificationTap() {
    if (!mounted) return;
    final target = NotificationTaps.take();
    if (target == null) return;
    popToHome(Navigator.of(context));
    if (target == NotificationTarget.unpacked) {
      if (_unpacked == null) {
        _openUnpackedWhenLoaded = true;
      } else {
        _openUnpacked();
      }
      return;
    }
    final index = _tabNames.indexOf(target.name);
    setState(() => _selectedIndex = index);
    CrashlyticsHelper.setContext(
        CrashlyticsHelper.keyActiveTab, _tabName(index));
  }

  void _onFlushSummary() {
    final summary = OutboxSync.instance.lastSummary.value;
    if (summary == null || !mounted) return;
    if (summary.claimed > 0) {
      _jamesController
          .show(JamesMessages.offlineFlushed(summary.claimed, summary.points));
    } else if (summary.rejected > 0) {
      _jamesController.show(JamesMessages.offlineFlushRejected.resolve());
    }
  }

  @override
  Widget build(BuildContext context) {
    return JamesControllerScope(
      controller: _jamesController,
      child: Scaffold(
        appBar: AppBar(
          title: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SvgPicture.asset(
                'assets/postbox.svg',
                height: 28,
                colorFilter: const ColorFilter.mode(
                  Colors.white,
                  BlendMode.srcIn,
                ),
                // Decorative — the "Postbox Game" text is what announces.
                excludeFromSemantics: true,
              ),
              const SizedBox(width: AppSpacing.sm),
              const Text('Postbox Game'),
            ],
          ),
          actions: [
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_vert),
              onSelected: (value) {
                switch (value) {
                  case 'unpacked':
                    _openUnpacked();
                  case 'settings':
                    Navigator.pushNamed(context, '/settings');
                  case 'intro':
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => const Intro(replay: true),
                      ),
                    );
                  case 'myReports':
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                          builder: (_) => const MyReportsScreen()),
                    );
                  case 'adminReports':
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                          builder: (_) => const AdminReportsScreen()),
                    );
                  case 'adminAbuse':
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                          builder: (_) => const AdminAbuseScreen()),
                    );
                  case 'adminRemoteConfig':
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                          builder: (_) => const AdminRemoteConfigScreen()),
                    );
                }
              },
              itemBuilder: (_) => [
                if (_unpacked != null)
                  PopupMenuItem(
                    value: 'unpacked',
                    child: ListTile(
                      leading: const Icon(Icons.card_giftcard_outlined),
                      title: Text('Your ${_unpacked!.year} Postboxes Unpacked'),
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                const PopupMenuItem(
                  value: 'myReports',
                  child: ListTile(
                    leading: Icon(Icons.flag_outlined),
                    title: Text('My reports'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ),
                if (_isAdmin)
                  const PopupMenuItem(
                    value: 'adminReports',
                    child: ListTile(
                      leading: Icon(Icons.admin_panel_settings_outlined),
                      title: Text('Admin · Reports'),
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                if (_isAdmin)
                  const PopupMenuItem(
                    value: 'adminAbuse',
                    child: ListTile(
                      leading: Icon(Icons.gpp_maybe_outlined),
                      title: Text('Admin · Abuse'),
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                if (_isAdmin)
                  const PopupMenuItem(
                    value: 'adminRemoteConfig',
                    child: ListTile(
                      leading: Icon(Icons.tune_outlined),
                      title: Text('Admin · Remote Config'),
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                const PopupMenuItem(
                  value: 'settings',
                  child: ListTile(
                    leading: Icon(Icons.settings_outlined),
                    title: Text('Settings'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ),
                const PopupMenuItem(
                  value: 'intro',
                  child: ListTile(
                    leading: Icon(Icons.help_outline),
                    title: Text('How to play'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ),
              ],
            ),
          ],
        ),
        body: Column(
          children: [
            const MaintenanceBanner(),
            const OfflineBanner(),
            if (_unpacked != null && _showUnpackedBanner && _selectedIndex == 0)
              UnpackedReadyBanner(
                year: _unpacked!.year,
                onOpen: _openUnpacked,
                onDismiss: () => unawaited(_retireUnpackedBanner()),
              ),
            Expanded(
              child: Stack(
                children: [
                  IndexedStack(
                    index: _selectedIndex,
                    children: _pages,
                  ),
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: JamesStrip(controller: _jamesController),
                  ),
                ],
              ),
            ),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (i) {
            setState(() => _selectedIndex = i);
            final tabName = _tabName(i);
            Analytics.tabSelected(index: i, name: tabName);
            CrashlyticsHelper.setContext(
                CrashlyticsHelper.keyActiveTab, tabName);
            final msg = JamesMessages.forTabIndex(i);
            if (msg != null) _jamesController.show(msg.resolve());
          },
          destinations: _destinations,
          labelBehavior: NavigationDestinationLabelBehavior.onlyShowSelected,
        ),
      ),
    );
  }
}

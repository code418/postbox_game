import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_remote_config/firebase_remote_config.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:postbox_game/avatar/avatar_config.dart';
import 'package:postbox_game/avatar/avatar_creator_screen.dart';
import 'package:postbox_game/remote_config_service.dart';
import 'package:postbox_game/theme.dart';

class _BrokenFirestore extends Fake implements FirebaseFirestore {
  int calls = 0;

  @override
  CollectionReference<Map<String, dynamic>> collection(String path) {
    calls++;
    throw FirebaseException(plugin: 'test', code: 'unavailable');
  }
}

class _StubRemoteConfig extends Fake implements FirebaseRemoteConfig {
  bool maintenance = false;

  @override
  bool getBool(String key) => key == 'maintenance_mode' && maintenance;
  @override
  String getString(String key) => '';
  @override
  double getDouble(String key) => 0;
  @override
  int getInt(String key) => 0;
}

/// Loads normally, but writes never complete, as when there is no signal.
class _OfflineFirestore extends Fake implements FirebaseFirestore {
  _OfflineFirestore(this.db);
  final FirebaseFirestore db;

  @override
  CollectionReference<Map<String, dynamic>> collection(String path) =>
      _OfflineCollection(db.collection(path));
}

// ignore: subtype_of_sealed_class
class _OfflineCollection extends Fake
    implements CollectionReference<Map<String, dynamic>> {
  _OfflineCollection(this.inner);
  final CollectionReference<Map<String, dynamic>> inner;

  @override
  DocumentReference<Map<String, dynamic>> doc([String? path]) =>
      _OfflineDoc(inner.doc(path));
}

// ignore: subtype_of_sealed_class
class _OfflineDoc extends Fake
    implements DocumentReference<Map<String, dynamic>> {
  _OfflineDoc(this.inner);
  final DocumentReference<Map<String, dynamic>> inner;

  @override
  Future<DocumentSnapshot<Map<String, dynamic>>> get([GetOptions? options]) =>
      inner.get();

  @override
  Future<void> update(Map<Object, Object?> data) => Completer<void>().future;
}

void main() {
  late _StubRemoteConfig remoteConfig;
  setUp(() {
    remoteConfig = _StubRemoteConfig();
    RemoteConfigService.instance =
        RemoteConfigService(remoteConfig: remoteConfig);
  });
  tearDown(RemoteConfigService.resetForTest);

  Future<void> open(WidgetTester tester, FirebaseFirestore db) async {
    tester.view.physicalSize = const Size(360, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light,
      home: AvatarCreatorScreen(firestore: db, uid: 'u1'),
    ));
    await tester.pump();
    await tester.pump();
  }

  testWidgets('a first save writes ids and says when leaderboards update',
      (tester) async {
    final db = FakeFirebaseFirestore();
    await db.doc('users/u1').set({'displayName': 'Ann'});
    await open(tester, db);

    await tester.tap(find.byTooltip('Next Hat'));
    await tester.pump();
    await tester.tap(find.text('Set as my avatar'));
    await tester.pump();
    await tester.pump();

    final data = (await db.doc('users/u1').get()).data()!;
    expect(
        data['avatar'],
        AvatarConfig.defaultPostie().cycle(AvatarSlot.hat, 1).toMap());
    expect(data['displayName'], 'Ann');
    expect(find.text('Avatar saved. Leaderboards update with your next claim.'),
        findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('opens on the saved avatar and saves a change',
      (tester) async {
    final db = FakeFirebaseFirestore();
    await db.doc('users/u1').set({
      'avatar': {'hat': 'crown'}
    });
    await open(tester, db);
    expect(find.text('Crown'), findsOneWidget);

    await tester.tap(find.byTooltip('Next Hat'));
    await tester.pump();
    await tester.tap(find.text('Save changes'));
    await tester.pump();
    await tester.pump();
    final avatar =
        (await db.doc('users/u1').get()).data()!['avatar'] as Map;
    expect(avatar['hat'], 'tophat');
  });

  testWidgets('a failed load can be retried, and Shuffle waits for it',
      (tester) async {
    final db = _BrokenFirestore();
    await open(tester, db);
    expect(find.text('Could not load your avatar.'), findsOneWidget);
    final shuffle = tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.shuffle));
    expect(shuffle.onPressed, isNull);
    await tester.tap(find.text('Try again'));
    await tester.pump();
    await tester.pump();
    expect(db.calls, 2);
  });

  testWidgets('without signal the save stops waiting and says it is queued',
      (tester) async {
    final db = FakeFirebaseFirestore();
    await db.doc('users/u1').set({'displayName': 'Ann'});
    await open(tester, _OfflineFirestore(db));
    await tester.tap(find.text('Set as my avatar'));
    await tester.pump(const Duration(seconds: 9));
    await tester.pump();
    expect(find.textContaining('No signal.'), findsOneWidget);
    expect(find.text('Save changes'), findsOneWidget);
  });

  testWidgets('maintenance mode blocks saving', (tester) async {
    remoteConfig.maintenance = true;
    final db = FakeFirebaseFirestore();
    await db.doc('users/u1').set({'displayName': 'Ann'});
    await open(tester, db);
    await tester.tap(find.text('Set as my avatar'));
    await tester.pump();
    await tester.pump();
    expect((await db.doc('users/u1').get()).data(), {'displayName': 'Ann'});
  });
}

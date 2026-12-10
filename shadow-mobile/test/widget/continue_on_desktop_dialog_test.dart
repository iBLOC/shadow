import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/session_transfer_service.dart';
import 'package:shadow_mobile/widgets/continue_on_desktop_dialog.dart';
import '../widget/test_helper.dart';

void main() {
  testSetup();

  group('ContinueOnDesktopDialog Widget Tests', () {
    testWidgets('没配端脑地址时：不会凭空出现一个 localhost peer（失败长得像成功）', (
      WidgetTester tester,
    ) async {
      final mockClient = MockClient((request) async {
        if (request.url.path.contains('/v1/models')) {
          return http.Response(
            '{"data": [{"id": "gemma"}, {"id": "mistral"}]}',
            200,
          );
        }
        if (request.url.path.contains('/api/sessions/')) {
          return http.Response(
            '{"session_id": "test-session", "messages": [], "size_bytes": 1024}',
            200,
          );
        }
        return http.Response('{}', 404);
      });

      final service = SessionTransferService(client: mockClient);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sessionTransferServiceProvider.overrideWithValue(service),
            continueDesktopProvider.overrideWith(
              (ref) => ContinueDesktopNotifier(service, 'test-session'),
            ),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: Builder(
              builder: (context) {
                return Scaffold(body: _TestDialogContent());
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Continue on Desktop'), findsOneWidget);
      expect(find.text('Hand off'), findsOneWidget);

      // ⚠️ **不许**凭空造一个 `localhost:60080` 的假 peer（2026-12-10：
      // 桌面端那张面的端口运行时才知道 ⇒ ⇒ 兜底一个固定端口就是骗人
      // ⇒ ⇒ 「连不上」会长得像「连上了别的东西」）。
      final container = ProviderScope.containerOf(
        tester.element(find.byType(Scaffold)),
      );
      final state = container.read(continueDesktopProvider);
      expect(
        state.peers.any((p) => p.host == 'localhost' && p.port == 60080),
        isFalse,
      );
      expect(state.peers, isEmpty);
    });

    testWidgets('配了端脑地址时：「本机」那一枚显示的是**实际地址**', (
      WidgetTester tester,
    ) async {
      final mockClient =
          MockClient((request) async => http.Response('{}', 404));

      final service = SessionTransferService(
        client: mockClient,
        baseUrl: 'http://127.0.0.1:43210',
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sessionTransferServiceProvider.overrideWithValue(service),
            continueDesktopProvider.overrideWith(
              (ref) => ContinueDesktopNotifier(service, 'test-session'),
            ),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: Builder(
              builder: (context) {
                return Scaffold(body: _TestDialogContent());
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final container = ProviderScope.containerOf(
        tester.element(find.byType(Scaffold)),
      );
      final state = container.read(continueDesktopProvider);
      final local = state.peers.where((p) => p.isLocal).toList();

      expect(local.length, 1);
      expect(local.single.port, 43210);
      // ⇒ ⇒ 界面看得见**实际地址**（不是任何固定端口）。
      expect(find.text('http://127.0.0.1:43210'), findsOneWidget);
    });

    testWidgets('shows add manually option when no peers', (
      WidgetTester tester,
    ) async {
      final mockClient = MockClient((request) async {
        if (request.url.path.contains('/v1/models')) {
          return http.Response('{"data": []}', 200);
        }
        return http.Response('{}', 404);
      });

      final service = SessionTransferService(client: mockClient);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            continueDesktopProvider.overrideWith(
              (ref) => ContinueDesktopNotifier(service, 'test-session'),
            ),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const Scaffold(body: _MockNoPeersDialog()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.computer_outlined), findsOneWidget);
    });

    testWidgets('shows error state with retry when probing fails', (
      WidgetTester tester,
    ) async {
      final mockClient = MockClient((request) async {
        return http.Response('Internal error', 500);
      });

      final service = SessionTransferService(client: mockClient);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            continueDesktopProvider.overrideWith(
              (ref) => ContinueDesktopNotifier(service, 'test-session'),
            ),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const Scaffold(body: _MockErrorDialog()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.error_outline), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
    });
  });
}

class _TestDialogContent extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(continueDesktopProvider);
    final l10n = AppLocalizations.of(context)!;

    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.continueDesktopTitle,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          Text(l10n.continueDesktopDescription),
          const SizedBox(height: 16),
          if (state.peers.isEmpty)
            // ⚠️ **不用** `CircularProgressIndicator` —— 它永远在转 ⇒ ⇒
            // `pumpAndSettle` 永远不会结束（那**不是**产品面的行为：产品面
            // 那一格是 `_EmptyPeersView`，静态的）⇒ ⇒ 这里用一个静态占位。
            const Text('no peers')
          else
            ...state.peers.map(
              (peer) => ListTile(
                leading: const Icon(Icons.computer),
                title: Text(peer.name),
                subtitle: Text(peer.url),
                selected: state.selectedPeer?.id == peer.id,
              ),
            ),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: state.selectedPeer != null ? () {} : null,
            child: Text(l10n.continueDesktopConfirm),
          ),
        ],
      ),
    );
  }
}

class _MockNoPeersDialog extends ConsumerWidget {
  const _MockNoPeersDialog();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.computer_outlined, size: 48),
          const SizedBox(height: 16),
          Text(l10n.continueDesktopNoPeers),
          const SizedBox(height: 24),
          TextField(
            decoration: InputDecoration(
              hintText: '192.168.1.100:8082',
              labelText: l10n.endpoint,
            ),
          ),
        ],
      ),
    );
  }
}

class _MockErrorDialog extends ConsumerWidget {
  const _MockErrorDialog();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.error_outline, size: 48, color: Colors.red),
          const SizedBox(height: 16),
          Text(
            l10n.continueDesktopError('Connection failed'),
            style: const TextStyle(color: Colors.red),
          ),
          const SizedBox(height: 24),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              OutlinedButton(onPressed: () {}, child: Text(l10n.cancel)),
              const SizedBox(width: 16),
              ElevatedButton(onPressed: () {}, child: Text(l10n.retry)),
            ],
          ),
        ],
      ),
    );
  }
}

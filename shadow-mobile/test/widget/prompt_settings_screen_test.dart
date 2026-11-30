import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/prompt_settings_screen.dart';
import 'package:shadow_mobile/agents/providers/agent_provider.dart';
import 'test_helper.dart';

void main() {
  testSetup();

  group('PromptSettingsScreen Widget Tests', () {
    testWidgets('renders scaffold with app bar', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      expect(find.byType(Scaffold), findsOneWidget);
      expect(find.byType(AppBar), findsOneWidget);
    });

    testWidgets('shows Prompt Settings title in app bar', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      expect(find.text(l10nOf(tester).promptSettingsTitle), findsOneWidget);
    });

    testWidgets('shows save button in app bar', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      expect(find.text(l10nOf(tester).commonSave), findsOneWidget);
    });

    testWidgets('shows TextField for prompt input', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      // ⚠️ 2026-11-30：设置页多了「影的名字」输入框（它有 maxLength 30）
      // ⇒ ⇒ 这一格量的是**提示词**那一栏 ⇒ ⇒ 按「没有长度上限」挑出它
      //（两栏都是 TextField，光按类型数会把名字框也数进来）。
      expect(
        find.byWidgetPredicate((w) => w is TextField && w.maxLength == null),
        findsOneWidget,
      );
    });

    testWidgets('shows reset button', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      expect(find.text(l10nOf(tester).promptRestoreDefault), findsOneWidget);
      expect(find.byIcon(Icons.restore), findsOneWidget);
    });

    testWidgets('shows prompt section title', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      expect(find.text(l10nOf(tester).promptMainAgentLabel), findsOneWidget);
    });

    testWidgets('can enter custom prompt text', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      // 同上：挑「提示词」那一栏（名字框带 maxLength 30）。
      final textField = find.byWidgetPredicate(
        (w) => w is TextField && w.maxLength == null,
      );
      expect(textField, findsOneWidget);

      await tester.enterText(textField, 'You are a helpful assistant.');
      await tester.pumpAndSettle();

      expect(find.text('You are a helpful assistant.'), findsOneWidget);
    });

    testWidgets('can tap save button', (WidgetTester tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...getTestOverrides(),
            customPromptProvider.overrideWith((ref) => null),
          ],
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const PromptSettingsScreen(),
          ),
        ),
      );

      final saveButton = find.text(l10nOf(tester).commonSave);
      expect(saveButton, findsOneWidget);

      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(find.text(l10nOf(tester).commonSave), findsOneWidget);
    });
  });
}

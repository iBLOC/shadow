import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/app_config_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory tempDir;
  late File tempFile;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('app_config_test_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  group('AppConfigService — encephalon config', () {
    test('defaults are null when no config file exists', () async {
      final cfg = AppConfigService();
      await cfg.init();
      expect(cfg.encephalonBaseUrl, isNull);
      expect(cfg.encephalonAdminToken, isNull);
    });

    test('setEncephalonBaseUrl persists across reload', () async {
      final cfg = AppConfigService();
      await cfg.init();
      await cfg.setEncephalonBaseUrl('http://192.168.1.50:60080');
      expect(cfg.encephalonBaseUrl, 'http://192.168.1.50:60080');

      // init() always re-reads the file, so this is a real reload
      final cfg2 = AppConfigService();
      await cfg2.init();
      expect(cfg2.encephalonBaseUrl, 'http://192.168.1.50:60080');
    });

    test('setEncephalonAdminToken persists across reload', () async {
      final cfg = AppConfigService();
      await cfg.init();
      await cfg.setEncephalonAdminToken('secret-token-xyz');
      expect(cfg.encephalonAdminToken, 'secret-token-xyz');

      final cfg2 = AppConfigService();
      await cfg2.init();
      expect(cfg2.encephalonAdminToken, 'secret-token-xyz');
    });

    test('passing empty/blank URL clears the persisted value', () async {
      final cfg = AppConfigService();
      await cfg.init();
      await cfg.setEncephalonBaseUrl('http://example.com:60080');
      expect(cfg.encephalonBaseUrl, 'http://example.com:60080');

      await cfg.setEncephalonBaseUrl('');
      expect(cfg.encephalonBaseUrl, isNull);

      final cfg2 = AppConfigService();
      await cfg2.init();
      expect(cfg2.encephalonBaseUrl, isNull);
    });

    test('passing empty/blank token clears the persisted value', () async {
      final cfg = AppConfigService();
      await cfg.init();
      await cfg.setEncephalonAdminToken('first-token');
      await cfg.setEncephalonAdminToken('');
      expect(cfg.encephalonAdminToken, isNull);
    });

    test('malformed JSON file does not crash; defaults are kept', () async {
      await tempFile.writeAsString('this is not valid json');
      final cfg = AppConfigService();
      await cfg.init();
      expect(cfg.encephalonBaseUrl, isNull);
      expect(cfg.encephalonAdminToken, isNull);
    });

    test('concurrent reloads from the same file do not lose data', () async {
      final cfg = AppConfigService();
      await cfg.init();
      await cfg.setEncephalonBaseUrl('http://localhost:60080');
      await cfg.setEncephalonAdminToken('admin-token');

      // Simulate two parallel re-reads
      final cfgA = AppConfigService();
      final cfgB = AppConfigService();
      await Future.wait([cfgA.init(), cfgB.init()]);
      expect(cfgA.encephalonBaseUrl, 'http://localhost:60080');
      expect(cfgB.encephalonBaseUrl, 'http://localhost:60080');
      expect(cfgA.encephalonAdminToken, 'admin-token');
      expect(cfgB.encephalonAdminToken, 'admin-token');
    });
  });
}
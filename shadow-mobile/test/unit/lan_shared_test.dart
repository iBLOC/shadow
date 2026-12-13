import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/lan_shared.dart';

/// 局域网共享三维判定的单测 —— **白名单是筛子还是闸，就看这几十行**。
///
/// 覆盖：三维合取 / 默认拒绝 / 缺维 fail-closed / 自动建议按可得维度 /
/// 网段掩码比较。
void main() {
  LanSharedEntry entry({
    String id = 'p-0001',
    String peer = 'device-a',
    String? cidr = '192.168.1.0/24',
    String? ssid = 'HomeWiFi',
    List<String>? require,
    bool enabled = true,
  }) {
    return LanSharedEntry(
      id: id,
      peerDeviceId: peer,
      cidr: cidr,
      ssid: ssid,
      require: require ?? const ['device', 'cidr', 'ssid'],
      enabled: enabled,
    );
  }

  const identity = LanNetworkIdentity(
    ssid: 'HomeWiFi',
    cidr: '192.168.1.0/24',
    kind: 'wifi',
    deviceId: 'device-self',
  );

  group('decide —— 三维合取 ＋ 默认拒绝', () {
    test('空表 ⇒ 拒绝（no_entry）', () {
      final d = LanSharedService.decideWithTable(
        const LanSharedTable(),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
      expect(d.reason, 'no_entry');
    });

    test('对端没有条目 ⇒ 拒绝（no_entry）', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(peer: 'device-other')]),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
      expect(d.reason, 'no_entry');
    });

    test('三维全中 ⇒ 放行', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry()]),
        'device-a',
        identity,
      );
      expect(d.allowed, isTrue);
      expect(d.reason, 'allowed');
      expect(d.entryId, 'p-0001');
    });

    test('设备维度不匹配 ⇒ 拒绝', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(peer: 'device-b')]),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
    });

    test('网段不匹配 ⇒ 拒绝', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(cidr: '10.0.0.0/24')]),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
    });

    test('SSID 不匹配 ⇒ 拒绝', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(ssid: 'CafeWiFi')]),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
    });

    test('停用的条目 ⇒ 拒绝', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(enabled: false)]),
        'device-a',
        identity,
      );
      expect(d.allowed, isFalse);
    });
  });

  group('decide —— 缺维 fail-closed（不许偷偷放宽）', () {
    test('require 里有 cidr，而当前网段读不到 ⇒ 拒绝（identity_unavailable）', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry()]),
        'device-a',
        const LanNetworkIdentity(ssid: 'HomeWiFi', kind: 'wifi'),
      );
      expect(d.allowed, isFalse);
      expect(d.reason, 'identity_unavailable');
    });

    test('require 里有 ssid，而当前 SSID 读不到 ⇒ 拒绝（identity_unavailable）', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry()]),
        'device-a',
        const LanNetworkIdentity(cidr: '192.168.1.0/24', kind: 'wifi'),
      );
      expect(d.allowed, isFalse);
      expect(d.reason, 'identity_unavailable');
    });

    test('条目自己只要求 device ⇒ 没有网段也放行（降级被记在条目上）', () {
      final d = LanSharedService.decideWithTable(
        LanSharedTable(entries: [entry(require: const ['device'])]),
        'device-a',
        const LanNetworkIdentity(kind: 'cellular'),
      );
      expect(d.allowed, isTrue);
    });
  });

  group('suggest —— 按实际拿得到的维度自动建议', () {
    test('三样都有 ⇒ require 三维', () {
      final e = LanSharedService.suggestFor('device-a', identity, const []);
      expect(e.require, ['device', 'cidr', 'ssid']);
      expect(e.cidr, '192.168.1.0/24');
      expect(e.ssid, 'HomeWiFi');
      expect(e.enabled, isTrue);
    });

    test('读不到 SSID ⇒ require 只有 device ＋ cidr（降级落在条目上）', () {
      final e = LanSharedService.suggestFor(
        'device-a',
        const LanNetworkIdentity(cidr: '192.168.1.0/24', kind: 'wifi'),
        const [],
      );
      expect(e.require, ['device', 'cidr']);
      expect(e.ssid, isNull);
    });

    test('读不到网段 ⇒ require 只有 device ＋ ssid', () {
      final e = LanSharedService.suggestFor(
        'device-a',
        const LanNetworkIdentity(ssid: 'HomeWiFi', kind: 'wifi'),
        const [],
      );
      expect(e.require, ['device', 'ssid']);
      expect(e.cidr, isNull);
    });

    test('条目号是 p-0001 / p-0002 那种', () {
      final first = LanSharedService.suggestFor('device-a', identity, const []);
      expect(first.id, 'p-0001');
      final second =
          LanSharedService.suggestFor('device-b', identity, [first]);
      expect(second.id, 'p-0002');
    });
  });

  group('cidrContains —— 掩码比较', () {
    test('同一网段 ⇒ true', () {
      expect(cidrContains('192.168.1.0/24', '192.168.1.37/24'), isTrue);
    });

    test('不同网段 ⇒ false', () {
      expect(cidrContains('192.168.1.0/24', '192.168.2.37/24'), isFalse);
    });

    test('解析不出来 ⇒ false（不放行）', () {
      expect(cidrContains('not-a-cidr', '192.168.1.37/24'), isFalse);
      expect(cidrContains('192.168.1.0/24', 'nope'), isFalse);
    });
  });
}

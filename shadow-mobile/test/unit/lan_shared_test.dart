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

  group('共享开关 —— 原生那一格是持有者（不许本地镜像说谎）', () {
    test('原生说开、本地镜像说关 ⇒ 显示开（这就是那一刀修的那个谎）', () {
      expect(
        resolveSharedEnabled(nativeEnabled: true, localEnabled: false),
        isTrue,
      );
    });

    test('原生说关、本地镜像说开 ⇒ 显示关（原生说了算）', () {
      expect(
        resolveSharedEnabled(nativeEnabled: false, localEnabled: true),
        isFalse,
      );
    });

    test('原生读不到 ⇒ 退回本地镜像', () {
      expect(
        resolveSharedEnabled(nativeEnabled: null, localEnabled: true),
        isTrue,
      );
      expect(
        resolveSharedEnabled(nativeEnabled: null, localEnabled: false),
        isFalse,
      );
    });

    test('两边都读不到 ⇒ 默认关（fail-closed：宁可说关，不许假装开着）', () {
      expect(
        resolveSharedEnabled(nativeEnabled: null, localEnabled: null),
        isFalse,
      );
    });
  });

  group('原生失败那一格 —— 不许把裸 Java 异常倒给界面', () {
    test('已知代号 ⇒ 人读的一句', () {
      expect(
        lanNativeFailureText('SHARED_FACE_START_FAILED'),
        '共享面起不来（监听没能绑上）',
      );
      expect(lanNativeFailureText('OP_UNKNOWN'), '原生那一格不认这个操作');
    });

    test('未知代号 ⇒ 说清是原生没接上，并把代号留着', () {
      final text = lanNativeFailureText('SOMETHING_NEW');
      expect(text.contains('原生'), isTrue);
      expect(text.contains('SOMETHING_NEW'), isTrue);
    });

    test('任何一格都不许出现「Unsupported value」那种裸异常', () {
      for (final code in const [
        'SHARED_FACE_START_FAILED',
        'OP_UNKNOWN',
        'OP_FAILED',
        'ENTRY_NOT_FOUND',
        'BAD_REQUEST',
        'DECISION_INVALID',
        'GRANTS_REQUIRED',
        'NATIVE_UNAVAILABLE',
        'SOMETHING_NEW',
      ]) {
        expect(lanNativeFailureText(code).contains('Unsupported value'), isFalse);
      }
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

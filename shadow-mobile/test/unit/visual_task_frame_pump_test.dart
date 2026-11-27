import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/visual_task_frame_pump.dart';

/// **视觉监控那一格的手机侧泵**（2026-11-23 这一刀）的判据。
///
/// ⚠️ **判据钉「动作」不钉「存在」**（这一族的教训）：钉的是
/// ❶ **一帧喂多个任务**（相机在手机上**独占** ⇒ ⇒ 只取一次帧）
/// ❷ **没任务就不取帧**（省电 ⇒ ⇒ 「没接上」是**无活可干**，不是失败）
/// ❸ **一个任务推失败不牵连别的**（但**必须记账** ⇒ ⇒ 不许静默）
/// ❹ **相机开不起来／帧取不到 ⇒ ⇒ 说真话**
/// ❺ **可喂的判定**（端脑字面量 ＋ **只有 `local://` 有投递地址**）
void main() {
  test('❶ 一帧喂多个任务 ⇒ ⇒ 只取一次帧，推给所有可喂的任务', () async {
    int grabs = 0;
    final List<String> pushed = <String>[];
    final List<Map<String, dynamic>> bodies = <Map<String, dynamic>>[];

    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
        const VisualTaskRef(
          id: 'task-b',
          status: 'Running',
          frameSourceUrl: 'local://uuid-b',
        ),
        // ⚠️ **不在跑** ⇒ ⇒ 不可喂。
        const VisualTaskRef(
          id: 'task-c',
          status: 'Stopped',
          frameSourceUrl: 'local://uuid-c',
        ),
        // ⚠️ **没有投递地址** ⇒ ⇒ 不可喂（喂了也是 409「no push target」）。
        const VisualTaskRef(
          id: 'task-d',
          status: 'Running',
          frameSourceUrl: 'http://telencephalon-local/x/frame',
        ),
      ],
      grabFrame: () async {
        grabs += 1;
        return Uint8List.fromList(<int>[1, 2, 3, 4]);
      },
      pushFrame: (String taskId, Map<String, dynamic> body) async {
        pushed.add(taskId);
        bodies.add(body);
        return <String, dynamic>{'accepted': true};
      },
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.hasWork, isTrue);
    expect(
      grabs,
      1,
      reason: '相机在手机上独占 ⇒ ⇒ 一帧喂所有任务（不许每任务取一次帧）',
    );
    expect(pushed, <String>['task-a', 'task-b']);
    expect(tick.pushed, 2);
    expect(tick.failed, 0);
    expect(pump.pushedCount, 2);
    expect(pump.failedCount, 0);
    expect(pump.lastError, isNull);

    // ⚠️ **body 形状逐字**（端脑 `VisualSnapshotFrame` —— 那是线上契约）。
    final Map<String, dynamic> body = bodies.first;
    expect(body['camera_id'], 'mobile-rear-camera');
    expect(body['format'], 'image/jpeg');
    expect(body['data_b64'], 'AQIDBA==');
    expect((body['captured_at']! as String).isNotEmpty, isTrue);
  });

  test('❷ 没任务 ⇒ ⇒ 不取帧（省电）', () async {
    int grabs = 0;
    int releases = 0;
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[],
      grabFrame: () async {
        grabs += 1;
        return Uint8List.fromList(<int>[1]);
      },
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{},
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {
        releases += 1;
      },
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.hasWork, isFalse);
    expect(grabs, 0, reason: '没活可干 ⇒ ⇒ 不许开相机取帧');
    expect(pump.idleTicks, 1);
    expect(pump.pushedCount, 0);
    // ⚠️ 相机**从没开过** ⇒ ⇒ 不用还（这一格量的是「没占着镜头」）。
    expect(releases, 0);
  });

  test('❷ 活干完了 ⇒ ⇒ 把相机还回去', () async {
    int releases = 0;
    bool hasTask = true;
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => hasTask
          ? <VisualTaskRef>[
              const VisualTaskRef(
                id: 'task-a',
                status: 'Running',
                frameSourceUrl: 'local://uuid-a',
              ),
            ]
          : <VisualTaskRef>[],
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{'accepted': true},
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {
        releases += 1;
      },
    );

    await pump.tick();
    expect(releases, 0, reason: '还在喂 ⇒ ⇒ 相机留着');

    hasTask = false;
    await pump.tick();
    expect(releases, 1, reason: '没活了 ⇒ ⇒ 相机必须还回去（不许占着镜头）');
  });

  test('❸ 一个任务推失败 ⇒ ⇒ 不牵连别的，但**必须记账**', () async {
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
        const VisualTaskRef(
          id: 'task-b',
          status: 'Running',
          frameSourceUrl: 'local://uuid-b',
        ),
      ],
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      pushFrame: (String taskId, Map<String, dynamic> body) async {
        if (taskId == 'task-a') throw StateError('409 no push target');
        return <String, dynamic>{'accepted': true};
      },
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.pushed, 1);
    expect(tick.failed, 1);
    expect(pump.pushedCount, 1);
    expect(pump.failedCount, 1);
    expect(
      pump.lastError,
      contains('task-a'),
      reason: '失败要说**是哪一个任务**失败（不许笼统一句「推帧失败」）',
    );
  });

  test('❹ 相机开不起来 ⇒ ⇒ 说真话（不许拿别的镜头顶替）', () async {
    int grabs = 0;
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
      ],
      grabFrame: () async {
        grabs += 1;
        return Uint8List.fromList(<int>[1]);
      },
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{},
      openCamera: () async => const CameraOpenOutcome.failure(
        'this device has no rear camera（监控要后摄）',
      ),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.pushed, 0);
    expect(grabs, 0, reason: '相机没开成 ⇒ ⇒ 不许去取帧');
    expect(pump.cameraErrors, 1);
    expect(pump.lastError, contains('no rear camera'));
    expect(pump.lastError, isNot(contains('null')));
  });

  test('❹ 帧取不到 ⇒ ⇒ 记失败，不静默', () async {
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
      ],
      grabFrame: () async => throw StateError('camera not initialized'),
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{},
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.pushed, 0);
    expect(pump.frameErrors, 1);
    expect(pump.lastError, contains('camera not initialized'));
  });

  test('❺ 可喂的判定：端脑字面量 ＋ **只有 local:// 有投递地址**', () {
    // ⚠️ 端脑 `VisualTaskStatus` **没有** `rename_all` ⇒ ⇒ 字面量是
    // `Running`（**不是** `running`）⇒ ⇒ 判据钉死大小写。
    const runningRef = const VisualTaskRef(
      id: 'a',
      status: 'Running',
      frameSourceUrl: 'local://u',
    );
    expect(runningRef.isRunning, isTrue);
    const lowercaseRef = const VisualTaskRef(
      id: 'a',
      status: 'running',
      frameSourceUrl: 'local://u',
    );
    expect(
      lowercaseRef.isRunning,
      isFalse,
      reason: '端脑字面量是 `Running`（不是 `running`）',
    );

    // ⚠️ **投递地址**只有 `local://` 有（端脑 `local_delivery_id`）
    // ⇒ ⇒ 其余源**不可喂**（喂了也是 409）。
    const feedableRef = const VisualTaskRef(
      id: 'a',
      status: 'Running',
      frameSourceUrl: 'local://u',
    );
    expect(feedableRef.isFeedable, isTrue,
    );
    for (final String url in <String>[
      'http://telencephalon-local/x/frame',
      'rtsp://x/y',
      'a2a://x',
      'zenoh://x',
      '',
    ]) {
      expect(
        VisualTaskRef(
          id: 'a',
          status: 'Running',
          frameSourceUrl: url,
        ).isFeedable,
        isFalse,
        reason: '`$url` 没有投递地址 ⇒ ⇒ 不可喂',
      );
    }

    // ⚠️ **解析**：字段名逐字（`id` / `status` / `frame_source_url`）
    // ⇒ ⇒ id 缺失 ⇒ ⇒ 老实说解析不出来（返回 null），不许拿空串顶替。
    final VisualTaskRef? parsed = VisualTaskRef.fromJson(
      <String, dynamic>{
        'id': 'task-a',
        'status': 'Running',
        'frame_source_url': 'local://uuid-a',
      },
    );
    expect(parsed, isNotNull);
    expect(parsed!.id, 'task-a');
    expect(parsed.status, 'Running');
    expect(parsed.frameSourceUrl, 'local://uuid-a');
    expect(
      VisualTaskRef.fromJson(<String, dynamic>{'status': 'Running'}),
      isNull,
      reason: '没有 id ⇒ ⇒ 那一行不是任务 ⇒ ⇒ 老实说解析不出来',
    );
  });

  test('❻ 幂等：重复 start 不起两个定时器；stop 收得干净', () async {
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[],
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{},
      openCamera: () async => const CameraOpenOutcome.success(),
      releaseCamera: () async {},
    );

    pump.start();
    pump.start();
    expect(pump.isRunning, isTrue);
    await pump.stop();
    expect(pump.isRunning, isFalse);
  });
}

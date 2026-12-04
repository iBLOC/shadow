import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/identity_provider.dart';
import '../../services/pcm_audio_recorder.dart';
import '../../services/voiceprint_client.dart';

/// **声纹识别** —— 登记「这是谁的声音」＋ 试识别（2026-12-04）。
///
/// ## 与谁对齐
///
/// - **判定在海马体**（`identify_in`，0.82 确认／0.70 候选两档，灰区不猜）
///   —— 端脑只搬运，声纹向量**不回客户端**（生物特征不外传）。
/// - **人 = 账号 principal**（`identityProvider`）—— 「同人 ⇒ 主人」那一格
///   是一次字符串比较，这里递的就是它；没建身份 ⇒ 登记钮**不许亮**。
///
/// ## 失败要说真话
///
/// 端脑的原话照贴（模型没编那一档／权重找不到／仓储没配置，三种处置完全
/// 不同）—— 不许把「没接」画成「没匹配」。
class VoiceprintSection extends ConsumerStatefulWidget {
  const VoiceprintSection({super.key, this.client, this.recorder});

  /// 测试注入点（缺省＝真客户端）。
  final VoiceprintClient? client;

  /// 测试注入点（缺省＝真录音器 —— 方法通道在测试里不响应）。
  final PcmAudioRecorder? recorder;

  @override
  ConsumerState<VoiceprintSection> createState() => _VoiceprintSectionState();
}

class _VoiceprintSectionState extends ConsumerState<VoiceprintSection> {
  late final PcmAudioRecorder _recorder =
      widget.recorder ?? PcmAudioRecorder();

  bool _recording = false;
  /// 这次录音是要**登记**还是要**识别**（停止时各走各的路）。
  bool _recordingForIdentify = false;
  bool _working = false;

  VoiceprintEnrollResult? _enrolled;
  VoiceprintIdentifyResult? _identified;
  String? _error;

  VoiceprintClient get _client => widget.client ?? VoiceprintClient();

  Future<void> _start(bool forIdentify) async {
    if (_recording || _working) return;
    final ok = await _recorder.startRecording();
    if (!ok) {
      setState(() => _error = '录音器没能启动');
      return;
    }
    setState(() {
      _recording = true;
      _recordingForIdentify = forIdentify;
      _error = null;
    });
  }

  Future<void> _stop() async {
    if (!_recording || _working) return;
    final pcm = await _recorder.stopRecording();
    setState(() {
      _recording = false;
      _working = true;
    });
    try {
      if (pcm == null || pcm.isEmpty) {
        setState(() {
          _error = '这次没录到声音';
          _working = false;
        });
        return;
      }
      if (_recordingForIdentify) {
        final result = await _client.identify(pcm);
        if (!mounted) return;
        setState(() {
          _identified = result;
          _working = false;
        });
      } else {
        final principal = ref.read(identityProvider).principal;
        if (principal == null || principal.trim().isEmpty) {
          setState(() {
            _error = '没有账号身份';
            _working = false;
          });
          return;
        }
        final result = await _client.enroll(pcm, personId: principal);
        if (!mounted) return;
        setState(() {
          _enrolled = result;
          _working = false;
        });
      }
    } on VoiceprintException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _working = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _working = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;
    final principal = ref.watch(identityProvider).principal;
    final hasIdentity = principal != null && principal.trim().isNotEmpty;

    String sim(double v) => v.toStringAsFixed(2);

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.voiceprintTitle,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 14,
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.voiceprintDesc,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  icon: _recording && !_recordingForIdentify
                      ? const Icon(Icons.stop)
                      : const Icon(Icons.fiber_manual_record, size: 16),
                  label: Text(
                    _recording && !_recordingForIdentify
                        ? l10n.voiceprintEnrollStop
                        : l10n.voiceprintEnroll,
                  ),
                  onPressed: !_working && (_recording || hasIdentity)
                      ? (_recording && !_recordingForIdentify
                          ? _stop
                          : () => _start(false))
                      : null,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  icon: _recording && _recordingForIdentify
                      ? const Icon(Icons.stop)
                      : const Icon(Icons.graphic_eq, size: 18),
                  label: Text(
                    _recording && _recordingForIdentify
                        ? l10n.voiceprintIdentifyStop
                        : l10n.voiceprintIdentify,
                  ),
                  onPressed: _working
                      ? null
                      : (_recording
                          ? (_recordingForIdentify ? _stop : null)
                          : () => _start(true)),
                ),
              ),
            ],
          ),
          if (_recording) ...[
            const SizedBox(height: 8),
            Text(
              l10n.voiceprintRecording,
              style: TextStyle(fontSize: 12, color: scheme.primary),
            ),
          ],
          if (!hasIdentity) ...[
            const SizedBox(height: 8),
            Text(
              l10n.voiceprintNeedIdentity,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
          if (_enrolled != null) ...[
            const SizedBox(height: 8),
            Text(
              l10n.voiceprintEnrollOk(
                '${_enrolled!.samplesForPerson}',
                '${_enrolled!.dim}',
              ),
              style: TextStyle(fontSize: 12, color: scheme.onSurface),
            ),
          ],
          if (_identified != null) ...[
            const SizedBox(height: 8),
            Text(
              _identified!.confirmed
                  ? (_identified!.isSelf(principal ?? '')
                      ? l10n.voiceprintIsYou(sim(_identified!.similarity))
                      : l10n.voiceprintOther(
                          _identified!.personId ?? '—',
                          sim(_identified!.similarity),
                        ))
                  : (_identified!.matched
                      ? l10n.voiceprintCandidate(
                          _identified!.personId ?? '—',
                          sim(_identified!.similarity),
                        )
                      : l10n.voiceprintNoMatch),
              style: TextStyle(
                fontSize: 12,
                color: _identified!.confirmed
                    ? scheme.onSurface
                    : scheme.onSurfaceVariant,
              ),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              l10n.voiceprintFailed(_error!),
              style: TextStyle(fontSize: 12, color: scheme.error),
            ),
          ],
          if (_working) ...[
            const SizedBox(height: 8),
            Text(
              l10n.voiceprintWorking,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ],
      ),
    );
  }
}

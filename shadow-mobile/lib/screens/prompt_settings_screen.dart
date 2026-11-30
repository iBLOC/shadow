import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../agents/providers/agent_provider.dart';
import '../../agents/main_agent/main_agent_prompt.dart';
import '../generated/l10n/app_localizations.dart';
import '../providers/shadow_name_provider.dart';

/// 提示词设置页面
class PromptSettingsScreen extends ConsumerStatefulWidget {
  const PromptSettingsScreen({super.key});

  @override
  ConsumerState<PromptSettingsScreen> createState() =>
      _PromptSettingsScreenState();
}

class _PromptSettingsScreenState extends ConsumerState<PromptSettingsScreen> {
  late TextEditingController _controller;
  late TextEditingController _nameController;
  bool _hasChanges = false;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(
      text:
          ref.read(customPromptProvider) ?? MainAgentPrompt.defaultSystemPrompt,
    );
    _controller.addListener(_onTextChanged);
    // **影的名字**：用户给的称呼（落 AppConfigService；留空 = 回到「影」）。
    _nameController = TextEditingController(
      text: ref.read(shadowNameProvider) ?? '',
    );
  }

  void _onTextChanged() {
    final hasChanges = _controller.text != MainAgentPrompt.defaultSystemPrompt;
    if (hasChanges != _hasChanges) {
      setState(() => _hasChanges = hasChanges);
    }
  }

  @override
  void dispose() {
    _controller.removeListener(_onTextChanged);
    _controller.dispose();
    _nameController.dispose();
    super.dispose();
  }

  void _save() {
    ref.read(customPromptProvider.notifier).state = _controller.text;
    // 名字与提示词**同一次保存**落两处：名字有自己的持久层（AppConfigService），
    // 提示词只是内存态（既有行为，不动）。
    ref
        .read(shadowNameProvider.notifier)
        .setName(_nameController.text);
    setState(() => _hasChanges = false);
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(AppLocalizations.of(context)!.promptSaved)));
  }

  void _reset() {
    _controller.text = MainAgentPrompt.defaultSystemPrompt;
    ref.read(customPromptProvider.notifier).state = null;
    setState(() => _hasChanges = false);
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(AppLocalizations.of(context)!.promptRestored)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(AppLocalizations.of(context)!.promptSettingsTitle),
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: [
          TextButton(
            onPressed: _hasChanges ? _save : null,
            child: Text(AppLocalizations.of(context)!.commonSave),
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // **影的名字**（2026-11-30）—— 用户给的称呼：自我介绍、本体图
            // 中心都用它；留空 = 回到「影」。也可以直接在聊天里说「你叫 X」，
            // 模型会调 `shadow_set_name` 落到同一格。
            Text(
              AppLocalizations.of(context)!.shadowNameLabel,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _nameController,
              maxLength: 30,
              decoration: InputDecoration(
                border: const OutlineInputBorder(),
                hintText: AppLocalizations.of(context)!.shadowNameHint,
              ),
            ),
            const SizedBox(height: 8),
            Text(AppLocalizations.of(context)!.promptMainAgentLabel, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            Expanded(
              child: TextField(
                controller: _controller,
                maxLines: null,
                expands: true,
                decoration: InputDecoration(
                  border: OutlineInputBorder(),
                  hintText: AppLocalizations.of(context)!.promptInputHint,
                ),
                style: const TextStyle(fontSize: 14),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton.icon(
                  onPressed: _reset,
                  icon: const Icon(Icons.restore),
                  label: Text(AppLocalizations.of(context)!.promptRestoreDefault),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

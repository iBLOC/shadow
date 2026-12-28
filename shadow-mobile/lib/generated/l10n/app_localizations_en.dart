// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'Shadow';

  @override
  String get surfaceOntology => 'Ontology';

  @override
  String get ontologyTitle => 'Ontology';

  @override
  String get ontologySubtitle =>
      'An ontology is a template package: skeleton + a mapping per table + the glossary. The scenario lives in the package — change the data, not the code.';

  @override
  String get ontologyTenant => 'Tenant';

  @override
  String get ontologyTemplateId => 'Ontology id';

  @override
  String get ontologyVersion => 'Version';

  @override
  String get ontologySave => 'Save ontology';

  @override
  String get ontologyDryRun => 'Dry run (writes nothing)';

  @override
  String get ontologyInferFromTable =>
      'Infer from the table (LLM, fills the form)';

  @override
  String get ontologyPickFile => 'Pick a table file (xlsx / xls / csv)';

  @override
  String get ontologyDirectIngest =>
      'Ingest directly (agent-inferred, no package)';

  @override
  String get ontologyDirectConfirm =>
      'Confirm direct ingest? This writes real facts';

  @override
  String get ontologyDirectHint =>
      'Direct ingest needs no template package: the mapping is still inferred by the agent (never guessed from column names), and the ledger is visible afterwards.';

  @override
  String get ontologyDirectReport =>
      'Direct ingest report (no template package)';

  @override
  String get ontologyDirectMapping => 'Mapping used (inferred by the agent)';

  @override
  String ontologyDirectMappingLine(
    Object cls,
    Object key,
    Object keyColumn,
    Object table,
  ) {
    return '$table → $cls ($keyColumn: $key)';
  }

  @override
  String get ontologyRefresh => 'Refresh list';

  @override
  String get ontologyClasses => 'Classes';

  @override
  String get ontologyRelationTypes => 'Relation types';

  @override
  String get ontologyAttributeTypes => 'Attribute types';

  @override
  String get ontologyTables => 'Table mappings';

  @override
  String get ontologyGlossary => 'Glossary';

  @override
  String get ontologyTableName => 'Table name';

  @override
  String get ontologyClassName => 'Class';

  @override
  String get ontologyKeyColumn => 'Key column';

  @override
  String get ontologyAttributesHint =>
      'Attribute columns: one per line, \"column=attribute\"';

  @override
  String get ontologyRelationsHint =>
      'Relation columns: one per line, \"column=relation=targetClass\"';

  @override
  String get ontologySampleHint =>
      'Sample (first line = headers) — the dry run needs it';

  @override
  String get ontologyGlossaryKey => 'Term';

  @override
  String get ontologyGlossaryValue => 'Glossary';

  @override
  String get ontologyList => 'Ontologies';

  @override
  String get ontologyEmpty => 'No ontology yet — create one above.';

  @override
  String get ontologyDryRunReport => 'Dry run report';

  @override
  String get ontologyWouldAdd => 'would add';

  @override
  String get ontologyWouldSkip => 'would skip (duplicate)';

  @override
  String get ontologyWouldOutrank => 'would be outranked';

  @override
  String get ontologyUnresolved => 'relations landing on no entity';

  @override
  String get ontologyIngest => 'Ingest (writes facts)';

  @override
  String get ontologyIngestConfirm => 'Confirm ingest? This writes real facts';

  @override
  String get ontologyIngestReport => 'Ingest report';

  @override
  String get ontologyAdded => 'added';

  @override
  String get ontologyDuplicates => 'skipped (duplicate)';

  @override
  String get ontologyOutranked => 'outranked';

  @override
  String get ontologyEntities => 'entities';

  @override
  String get ontologyTriples => 'triples';

  @override
  String get modelsLocal => 'Local models';

  @override
  String get modelsDownloading => 'Downloading';

  @override
  String get modelsDownloaded => 'Downloaded';

  @override
  String get modelsBuiltinSection => 'Built-in';

  @override
  String get modelsBuiltinBadge => 'Built-in';

  @override
  String get modelsBuiltinCurrent => 'In use';

  @override
  String get modelsBuiltinFallback => 'Fallback';

  @override
  String get modelsBuiltinInstalled => 'Bundled and installed';

  @override
  String get modelsBuiltinNotEnabled => 'Bundled, not enabled';

  @override
  String get modelsBuiltinDeleteHint =>
      'Built-in models ship with the app and cannot be deleted.';

  @override
  String get modelsSetAsCurrent => 'Set as current';

  @override
  String modelsSetAsCurrentDone(String model) {
    return '\"$model\" is now the current implementation for this capability (the built-in stays as fallback).';
  }

  @override
  String get modelsCurrentTag => 'Current';

  @override
  String get modelsLocalEmptyHint =>
      'Use the download button to pick a model from the supported catalog.';

  @override
  String get modelBenchmark => 'On-device model benchmark';

  @override
  String get modelBenchmarkRun => 'Run benchmark';

  @override
  String get modelBenchmarkRunning => 'Benchmarking…';

  @override
  String get modelBenchmarkNoModels => 'No model on this device to evaluate';

  @override
  String modelBenchmarkSaved(Object path) {
    return 'Profile saved to $path';
  }

  @override
  String get settings => 'Settings';

  @override
  String get askSomething => 'Ask something...';

  @override
  String get initializing => 'Initializing...';

  @override
  String get resetEngine => 'Reset Engine';

  @override
  String get theme => 'Theme';

  @override
  String get accessibilityControl => 'Accessibility Control';

  @override
  String get accessibilityOn => 'Enabled. You can control device tap/swipe.';

  @override
  String get accessibilityOff => 'Disabled. Tap to open settings.';

  @override
  String get searchModels => 'Search models...';

  @override
  String get filterAll => 'All';

  @override
  String get local => 'Local';

  @override
  String get cloud => 'Cloud';

  @override
  String get loaded => 'Loaded';

  @override
  String get modelSettings => 'Model Settings';

  @override
  String get cancel => 'Cancel';

  @override
  String get messageActionCopy => 'Copy';

  @override
  String get messageActionCopyJson => 'Copy as JSON';

  @override
  String get messageActionCopyConversationJson => 'Copy chat history as JSON';

  @override
  String get messageDebugJsonCopiedToast => 'Chat JSON copied to clipboard';

  @override
  String get messageActionRetry => 'Retry';

  @override
  String get messageActionUndo => 'Undo';

  @override
  String get chatStopGenerating => 'Stop generating';

  @override
  String get chatCancelling => 'Stopping…';

  @override
  String get chatStopped => 'Stopped';

  @override
  String get chatStoppedHint =>
      'You stopped this turn; the half reply is kept here. It still counts as part of this chat (the model sees it next turn).';

  @override
  String get chatQueued => 'Queued';

  @override
  String get chatSendNow => 'Send now';

  @override
  String get chatRemoveFromQueue => 'Remove from queue';

  @override
  String get chatSendModeLabel => 'While a turn is running, a new message';

  @override
  String get chatSendModeQueue => 'Queue';

  @override
  String get chatSendModeQueueHint =>
      'Queue the new message until this turn finishes (nothing is lost).';

  @override
  String get chatSendModeInterrupt => 'Interrupt';

  @override
  String get chatSendModeInterruptHint =>
      'Cut off the current turn and send this one right away (the cut-off turn still counts as part of this chat).';

  @override
  String get messageActionQuote => 'Quote';

  @override
  String get chatQuoteMarker => 'Quote: ';

  @override
  String get chatQuoteFromUser => 'Your message';

  @override
  String get chatQuoteFromAssistant => 'Assistant reply';

  @override
  String get chatQuoteDismiss => 'Remove quote';

  @override
  String get messageCopiedToast => 'Copied to clipboard';

  @override
  String messageTokenStatsSummary(int tokens, String speed) {
    return '$tokens tokens · $speed tok/s';
  }

  @override
  String get apply => 'Apply';

  @override
  String get noModels => 'No Models';

  @override
  String get cloudModel => 'Cloud Model';

  @override
  String get endpoint => 'Endpoint';

  @override
  String get model => 'Model';

  @override
  String get apiKey => 'API Key';

  @override
  String get save => 'Save';

  @override
  String get provider => 'Provider';

  @override
  String errorGeneric(String detail) {
    return 'Error: $detail';
  }

  @override
  String get chatBrainStarting =>
      'The brain is starting — give it a few seconds…';

  @override
  String get chatBrainNotReady =>
      'The brain isn\'t ready yet (it may still be starting, or it was stopped manually) — wait a few seconds and try again.';

  @override
  String get chatBrainRoutingFailed =>
      'The brain is up, but the cloud model you picked isn\'t registered — sending a message will fail.';

  @override
  String chatBrainRoutingFailedWithReason(Object reason) {
    return 'The brain is up, but the cloud model you picked isn\'t registered — sending a message will fail ($reason).';
  }

  @override
  String chatSessionCreateFailed(String reason) {
    return 'The chat could not be created (the brain side failed): $reason';
  }

  @override
  String get chatNoModelGoDownload => 'Download a model';

  @override
  String get videoTapToPlay => 'Tap to play video';

  @override
  String get previewFileMissing =>
      'The file is gone (cache cleared or device changed)';

  @override
  String get previewNoSource => 'Nothing to preview';

  @override
  String get mobileNetworkDetected => 'Mobile Network Detected';

  @override
  String get waitForWifi => 'Wait for WiFi';

  @override
  String get downloadNow => 'Download Now';

  @override
  String get gallery => 'Gallery';

  @override
  String get camera => 'Camera';

  @override
  String get file => 'File';

  @override
  String get voiceMode => 'Chat Mode';

  @override
  String get a2uiReady => 'A2UI Ready';

  @override
  String get askMeAnything => 'Ask me anything and I will generate UI for you';

  @override
  String get connectedToShadowA2AServer => 'Connected to Shadow A2A Server';

  @override
  String get connectingToShadow => 'Connecting to Shadow...';

  @override
  String get connectionError => 'Connection error';

  @override
  String get disconnected => 'Disconnected';

  @override
  String get connecting => 'Connecting...';

  @override
  String get disconnect => 'Disconnect';

  @override
  String get holdToRecord => 'Hold to record';

  @override
  String get recording => 'Recording...';

  @override
  String get tapToTypeHoldToTalk => 'Tap to type · Hold to talk';

  @override
  String get releaseToSend => 'Release to send';

  @override
  String get releaseToCancel => 'Release to cancel';

  @override
  String get releaseToCamera => 'Release to open camera';

  @override
  String get photoOrVideo => 'Tap: photo · Hold: video';

  @override
  String get longConversation => 'Long chat';

  @override
  String get longConversationEnd => 'End long chat';

  @override
  String get longConversationTapToTalk => 'Tap to talk, tap again to send';

  @override
  String get longConversationRecording => 'Recording...';

  @override
  String get longConversationTranscribing => 'Transcribing...';

  @override
  String get longConversationThinking => 'Thinking...';

  @override
  String get longConversationHeard => 'Listening to you...';

  @override
  String get longConversationVideo => 'Video chat';

  @override
  String get companionMode => 'Companion mode';

  @override
  String get companionModeEnd => 'End companion mode';

  @override
  String get companionModeIdle => 'I am listening - speak, and I will reply';

  @override
  String get companionModePaused => 'Listening paused - tap the mic to resume';

  @override
  String get companionModeStarting => 'Opening the microphone...';

  @override
  String get companionModeBusy => 'Working on it...';

  @override
  String get companionModePause => 'Pause listening';

  @override
  String get companionModeResume => 'Resume listening';

  @override
  String companionModeTurns(int count) {
    return 'Turn $count';
  }

  @override
  String get companionModeMicStartFailed =>
      'The microphone did not start (permission? device in use?)';

  @override
  String get companionModeMicResumeFailed =>
      'The microphone did not reopen (permission? device in use?)';

  @override
  String companionModeVadFailed(String reason) {
    return 'The VAD surface is not reachable: $reason';
  }

  @override
  String get companionModeVadDownloading =>
      'Downloading the voice activity detection model (1.7 MB)...';

  @override
  String get companionModeVadModelMissing =>
      'This brain has no voice activity detection model yet - download it under Capabilities > Models';

  @override
  String get companionModeVadUnavailable =>
      'Cannot reach the brain\'s voice activity detection service - is the brain up yet?';

  @override
  String get companionModeUtteranceFailed =>
      'That turn did not go through (transcription failed? no reply?)';

  @override
  String get companionModeAudioStalled =>
      'The microphone is open but no audio data is arriving - your speech is not being heard';

  @override
  String companionModeBrainFailed(String reason) {
    return 'The brain failed to start - companion mode cannot reach it ($reason)';
  }

  @override
  String get companionModeBrainStopped =>
      'The brain was stopped - start it again so companion mode can reach it';

  @override
  String companionModeCameraReleaseFailed(String reason) {
    return 'The camera could not be released - it may still be held ($reason)';
  }

  @override
  String companionModeExitFailed(String reason) {
    return 'Could not exit companion mode cleanly ($reason)';
  }

  @override
  String get micPermissionDenied => 'Microphone permission denied';

  @override
  String get takePhoto => 'Take photo';

  @override
  String get retry => 'Retry';

  @override
  String get manage => 'Manage';

  @override
  String get providers => 'Providers';

  @override
  String get skills => 'Skills';

  @override
  String get agents => 'Agents';

  @override
  String get memory => 'Memory';

  @override
  String get mcp => 'MCP';

  @override
  String get tasks => 'Tasks';

  @override
  String get healthy => 'Healthy';

  @override
  String get offline => 'Offline';

  @override
  String get checking => 'Checking...';

  @override
  String get unhealthy => 'Unhealthy';

  @override
  String get unknown => 'Unknown';

  @override
  String get custom => 'Custom';

  @override
  String get a2ui => 'A2UI';

  @override
  String get removeAttachment => 'Remove attachment';

  @override
  String get dimensionUser => 'User';

  @override
  String get dimensionAgent => 'Agent';

  @override
  String get dimensionSession => 'Chat history';

  @override
  String score(String value) {
    return 'Score: $value';
  }

  @override
  String get toDo => 'To Do';

  @override
  String get inProgress => 'In Progress';

  @override
  String get done => 'Done';

  @override
  String get welcomeMessage => 'Hello! I can hear your voice.';

  @override
  String get tellMeStory => 'Tell me a story';

  @override
  String get whatCanYouHelp => 'What can you help me with?';

  @override
  String get howAudioWorks => 'How does audio input work?';

  @override
  String get ttsEngine => 'Voice Engine';

  @override
  String get ttsEngineBrain => 'Brain (follows the default model)';

  @override
  String ttsSpeakFailed(Object reason) {
    return 'Speech did not play: $reason';
  }

  @override
  String ttsDowngraded(Object reason) {
    return 'The configured speech model cannot run on this device; fell back to the system voice: $reason';
  }

  @override
  String get modelMemoryBlockedLabel => 'Exceeds device memory';

  @override
  String ttsSkipped(Object reason) {
    return 'Read-aloud skipped: $reason';
  }

  @override
  String ttsSkippedNotice(Object reason) {
    return 'Read-aloud skipped ($reason)';
  }

  @override
  String get voiceNoticeOpenSettings => 'Voice settings';

  @override
  String get voiceNoticePickTtsModel => 'Pick a speech model';

  @override
  String get ttsSpeakAnyway => 'Read aloud anyway';

  @override
  String asrFailed(Object reason) {
    return 'Voice input failed: $reason';
  }

  @override
  String get asrAddCloudProvider => 'Add a cloud provider';

  @override
  String get asrDownloadLocalModel => 'Download a local model';

  @override
  String get asrPickVoiceModel => 'Pick a speech-recognition model';

  @override
  String get asrTierNotSet =>
      'This brain has no speech-recognition tier set yet — add a provider or download a local model first, then point the tier at it';

  @override
  String get ttsEngineAndroid => 'Android Built-in';

  @override
  String get ttsEngineExternal => 'External Service';

  @override
  String get ttsStatus => 'Engine Status';

  @override
  String get ttsReady => 'Ready';

  @override
  String get ttsNotReady => 'Not Ready';

  @override
  String get ttsExternalUrl => 'External TTS Service URL';

  @override
  String get ttsExternalUrlHint => 'Enter external TTS API URL';

  @override
  String get ttsTest => 'Test Speech';

  @override
  String get ttsTestText => 'Hello, this is a speech synthesis test';

  @override
  String get continueDesktopTitle => 'Continue on Desktop';

  @override
  String get continueDesktopDescription =>
      'Pick a desktop peer to hand this chat off to. Audio and TTS stay on the phone; inference moves to the desktop.';

  @override
  String get continueDesktopConfirm => 'Hand off';

  @override
  String get continueDesktopNoPeers =>
      'No desktop peers found. Make sure your desktop is running and on the same network.';

  @override
  String get continueDesktopProvider => 'Desktop peer';

  @override
  String continueDesktopMessageCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count messages',
      one: '1 message',
      zero: 'No messages yet',
    );
    return '$_temp0';
  }

  @override
  String continueDesktopSizeKb(int size) {
    return '$size KB';
  }

  @override
  String get continueDesktopPreparing => 'Preparing handoff...';

  @override
  String continueDesktopInProgress(String peer) {
    return 'Handing off to $peer...';
  }

  @override
  String continueDesktopSuccess(String peer) {
    return 'Handoff to $peer complete. Open the chat on your desktop.';
  }

  @override
  String continueDesktopError(String message) {
    return 'Handoff failed: $message';
  }

  @override
  String get addManually => 'Add manually';

  @override
  String get confirm => 'Confirm';

  @override
  String get encephalonFlows => 'Brain Flows';

  @override
  String get active => 'Active';

  @override
  String get drafts => 'Drafts';

  @override
  String get liveStreamMode => 'Live Stream';

  @override
  String get audioOutput => 'Audio Output';

  @override
  String get shadowEsp32ReceivesAudio => 'shadow-esp32 is receiving audio';

  @override
  String get routeViaBluetoothA2dp => 'via Bluetooth';

  @override
  String get routeViaPhoneSpeaker => 'via phone speaker';

  @override
  String get modeMismatch =>
      'Current mode does not match this screen. Tap the mic icon in the top-right to switch to voice mode.';

  @override
  String get ttsInputLabel => 'Text to speak';

  @override
  String get ttsInputHint => 'Type what the digital human should say…';

  @override
  String get startTts => 'Start';

  @override
  String get stopTts => 'Stop';

  @override
  String get shadowEsp32PlayingFromUsbAudio =>
      'shadow-esp32 connected via USB Audio';

  @override
  String get customerServiceMode => 'Customer Service';

  @override
  String get aiAutoAnswer => 'AI Auto-Answer';

  @override
  String get openLiveStreamMode => 'Live Stream';

  @override
  String get openVoiceAssistant => 'Voice Assistant';

  @override
  String get customerServiceHint =>
      'AI will answer incoming calls and reply using the LLM. Shadow-esp32 plays caller voice and AI response. Plug earphone to take over.';

  @override
  String get visualQaPickCamera => 'Pick a camera';

  @override
  String get conversationToolReadScreen => 'Read screen';

  @override
  String get conversationToolTap => 'Tap';

  @override
  String get conversationToolLongPress => 'Long-press';

  @override
  String get conversationToolSwipe => 'Swipe';

  @override
  String get conversationToolFindAndClick => 'Find & tap';

  @override
  String get conversationToolGlobalAction => 'Global action';

  @override
  String conversationActionFailed(String error) {
    return 'Action failed: $error';
  }

  @override
  String get commonConfirmDelete => 'Confirm Delete';

  @override
  String get commonCancel => 'Cancel';

  @override
  String get commonDelete => 'Delete';

  @override
  String get discoveryTitle => 'Device Discovery';

  @override
  String get discoveryScanning => 'Scanning for devices...';

  @override
  String get discoveryNoDevices => 'No devices found';

  @override
  String get discoveryNoDevicesHint => 'Tap the refresh button to scan again';

  @override
  String get discoveryAddManually => 'Add Device Manually';

  @override
  String get commonHostAddress => 'Host address';

  @override
  String get commonPort => 'Port';

  @override
  String get commonInvalidEndpoint =>
      'Enter the endpoint as host:port (port 1-65535).';

  @override
  String get commonHostRequired => 'Host address is required.';

  @override
  String get discoveryDeviceNameOptional => 'Device name (optional)';

  @override
  String get commonAdd => 'Add';

  @override
  String get discoveryActive => 'Active';

  @override
  String get discoverySetActive => 'Set as active';

  @override
  String get discoveryRequiresZiti => 'Device discovery needs zero trust first';

  @override
  String get discoveryRequiresZitiDesc =>
      'Without zero trust only this device is available. A plain-text LAN scan exposes your devices to everyone on the same network, so this page works only after zero trust is on.';

  @override
  String get discoveryGoToSettings => 'Open settings';

  @override
  String get commonRemove => 'Remove';

  @override
  String get commonClearFilters => 'Clear filters';

  @override
  String get logsEncephalonStarted => 'Encephalon service started';

  @override
  String get logsDbTimeoutRetry => 'Database connection timed out, retrying...';

  @override
  String get logsHippocampusUnreachable =>
      'Cannot connect to the Hippocampus service';

  @override
  String get logsTitle => 'System Logs';

  @override
  String get logsClearFilter => 'Clear filter';

  @override
  String get logsClearAll => 'Clear Logs';

  @override
  String get logsClearConfirm => 'Clear all logs?';

  @override
  String get logsClear => 'Clear';

  @override
  String get logsEmpty => 'No logs yet';

  @override
  String get logsNoMatch => 'No matching logs';

  @override
  String get logsAutoScroll => 'Auto-scroll';

  @override
  String get logsCopied => 'Copied to clipboard';

  @override
  String get logsCopyIssueReport => 'Copy issue report (errors + warnings)';

  @override
  String get logsIssueReportCopied =>
      'Issue report copied - paste it to your agent';

  @override
  String get logsIssueReportEmpty => 'No errors or warnings to copy';

  @override
  String logsCopyFailed(String reason) {
    return 'Copy failed: $reason';
  }

  @override
  String get logsEntryCopied => 'Log entry copied';

  @override
  String get logsCopyEntry => 'Copy entry';

  @override
  String get mcpTitle => 'MCP Servers';

  @override
  String get mcpAddServer => 'Add server';

  @override
  String get mcpEmpty => 'No MCP servers';

  @override
  String get mcpEmptyHint => 'Tap the button below to add a server';

  @override
  String get mcpAddServerTitle => 'Add MCP Server';

  @override
  String get commonName => 'Name';

  @override
  String get mcpServerUrl => 'Server URL';

  @override
  String get mcpAuthTokenOptional => 'Auth token (optional)';

  @override
  String get mcpLoadFailed => 'Cannot read the MCP server list from the brain';

  @override
  String get mcpTemplateLabel => 'Template';

  @override
  String get mcpTemplateCustom => 'Custom';

  @override
  String get mcpHaMcpUrlPlaceholder =>
      'http://<HA-host>:9584/private_… or …/api/webhook/mcp_…';

  @override
  String get mcpHaMcpUrlHint =>
      'Paste the connect URL from the HA-MCP integration\'s Configure screen: on the LAN it is http://<HA-host>:9584/private_…, remote access goes through the webhook. The secret URL itself is the credential.';

  @override
  String get mcpHaMcpBearerHint =>
      'Usually leave it empty — the URL is the credential. ha-mcp\'s Home Assistant sign-in mode uses OAuth, which the brain does not support yet.';

  @override
  String get mcpHaMcpDescription =>
      'Home Assistant control & automation (ha-mcp)';

  @override
  String get memoryEmpty => 'No memories yet';

  @override
  String get memoryUnavailable => 'Cannot reach the memory store';

  @override
  String memoryUnavailableHint(String brain, String reason) {
    return 'The $brain on this device has no memory face (hippocampus not enabled), or the request failed. Reason: $reason';
  }

  @override
  String failureKindReason(Object reason) {
    return 'Reason: $reason';
  }

  @override
  String get failureKindNotConfigured =>
      'This brain isn\'t set up for this face (the backend isn\'t running, or it\'s missing configuration).';

  @override
  String get failureKindNotFound => 'There is nothing here.';

  @override
  String get failureKindInvalidInput => 'That request does not hold up.';

  @override
  String get failureKindConflict => 'That already exists.';

  @override
  String get failureKindServerError => 'The brain hit an error.';

  @override
  String get failureKindUnknown => 'Cannot read this face.';

  @override
  String get commonAll => 'All';

  @override
  String get promptSaved => 'Prompt saved';

  @override
  String get promptRestored => 'Default prompt restored';

  @override
  String get promptSettingsTitle => 'Prompt Settings';

  @override
  String get commonSave => 'Save';

  @override
  String get promptMainAgentLabel => 'Main agent system prompt';

  @override
  String get promptInputHint => 'Enter a system prompt...';

  @override
  String get promptRestoreDefault => 'Restore default';

  @override
  String get shadowNameLabel => 'Your shadow\'s name';

  @override
  String get shadowNameHint =>
      'Name your shadow (leave empty to show \"Shadow\")';

  @override
  String get providerBuiltin => 'Built-in';

  @override
  String get providerModelNotDownloaded => 'Not downloaded';

  @override
  String get providerModelsFromDocs =>
      'Preset from the provider\'s official docs (not a live list)';

  @override
  String get providerInputModalitiesSource => 'Input modalities source';

  @override
  String get providerInputModalitiesSourceUpstream => 'Upstream';

  @override
  String get providerInputModalitiesSourceCatalog =>
      'Preset from official docs';

  @override
  String get providerInputModalitiesSourceDefault => 'Default (text only)';

  @override
  String get modelCategoryText => 'Text models';

  @override
  String get modelCategoryVision => 'Vision models';

  @override
  String get capLlm => 'Text model';

  @override
  String get capVision => 'Vision';

  @override
  String get modelClassLlm => 'Text model';

  @override
  String get modelClassVlm => 'Vision model';

  @override
  String get modelClassSlm => 'Speech model';

  @override
  String get modelClassVslm => 'Audio-video model';

  @override
  String get capAsr => 'Speech recognition';

  @override
  String get capTts => 'Speech synthesis';

  @override
  String get capEmbedding => 'Embedding';

  @override
  String get capRerank => 'Rerank';

  @override
  String get capOcr => 'OCR';

  @override
  String get capImageGen => 'Image generation';

  @override
  String get capVideoGen => 'Video generation';

  @override
  String get capVad => 'Voice activity detection';

  @override
  String get capKws => 'Keyword wake-up';

  @override
  String get capSpeakerEmbedding => 'Speaker verification';

  @override
  String get ttsVoiceLabel => 'Voice';

  @override
  String get ttsVoiceUnset => 'Follow the model\'s default voice';

  @override
  String ttsVoiceNoList(String model) {
    return '\"$model\" has no built-in voice list; the model\'s default voice will be used.';
  }

  @override
  String ttsVoiceNotInList(String voice, String model) {
    return 'The current voice \"$voice\" is not in \"$model\"\'s built-in list (pick another after switching models, or choose \"Follow the model\'s default voice\" to clear it).';
  }

  @override
  String get capForecast => 'Time-series forecast';

  @override
  String get capTranslation => 'Translation';

  @override
  String get providersTitle => 'Model Providers';

  @override
  String get providersEmpty => 'No providers configured';

  @override
  String get providersEmptyHint =>
      'Tap the button below to add your first provider';

  @override
  String get providersAdd => 'Add provider';

  @override
  String get commonEdit => 'Edit';

  @override
  String get providersEditTitle => 'Edit Provider';

  @override
  String get commonProvider => 'Provider';

  @override
  String get commonApiAddress => 'API address';

  @override
  String get providersApiKeyRequired => 'Please enter an API key';

  @override
  String get providersAlreadyExists =>
      'This API key has already been added (no need to add the same provider twice).';

  @override
  String get providersNameRequired => 'Please enter a provider name';

  @override
  String get providersStandard => 'API standard';

  @override
  String get providersPreviewModels => 'Preview models';

  @override
  String get providersSelectModel => 'Select model';

  @override
  String get providersRefreshModels => 'Refresh models';

  @override
  String providersRefreshFailed(Object reason) {
    return 'Refresh failed: $reason';
  }

  @override
  String get providersModelsNotFetched => 'Not fetched yet';

  @override
  String get settingsMemoryUsage => 'Memory usage';

  @override
  String get settingsDeviceDiscovery => 'Device discovery';

  @override
  String get settingsDeviceDiscoveryDesc =>
      'Scan for and discover network devices';

  @override
  String get settingsLogsDesc => 'View app logs and error messages';

  @override
  String get skillsTitle => 'Skills';

  @override
  String get skillsEmpty => 'No skills';

  @override
  String get skillsEmptyHint => 'Tap the button below to add a custom skill';

  @override
  String get skillsBuiltIn => 'Built-in skills';

  @override
  String get skillsCustom => 'Custom skills';

  @override
  String get skillsAddCustom => 'Add Custom Skill';

  @override
  String get skillsNameField => 'Skill name';

  @override
  String get commonDescription => 'Description';

  @override
  String get soulSaved => 'Soul saved';

  @override
  String get soulTitle => 'Soul Settings';

  @override
  String get soulSubtitle => 'Soul - your personal assistant persona';

  @override
  String get soulDescHint =>
      'Describe your assistant\'s personality, habits and preferences.';

  @override
  String get soulVersionHistory => 'Version history';

  @override
  String get soulNoHistory => 'No version history';

  @override
  String get soulUserModified => 'User edit';

  @override
  String get soulAgentReview => 'Agent review';

  @override
  String get soulNoReason => 'No reason given';

  @override
  String get soulChangeReason => 'Reason for change';

  @override
  String get soulConversationSummary => 'Chat summary';

  @override
  String get soulContent => 'Content';

  @override
  String get taskBoardTitle => 'Task Board';

  @override
  String get taskStatusBacklog => 'Backlog';

  @override
  String get taskStatusTodo => 'To do';

  @override
  String get taskStatusInProgress => 'In progress';

  @override
  String get taskStatusDone => 'Done';

  @override
  String get taskStatusFailed => 'Failed';

  @override
  String get taskStatusCancelled => 'Cancelled';

  @override
  String get taskRetry => 'Retry';

  @override
  String get taskEmpty => 'No tasks';

  @override
  String get taskAdd => 'Add task';

  @override
  String get taskTitleField => 'Task title';

  @override
  String get taskPriority => 'Priority';

  @override
  String get priorityLow => 'Low';

  @override
  String get priorityMedium => 'Medium';

  @override
  String get priorityHigh => 'High';

  @override
  String get priorityUrgent => 'Urgent';

  @override
  String get taskEditTitle => 'Edit Task';

  @override
  String get taskStatus => 'Status';

  @override
  String get taskEditPersistenceNote =>
      'Brain task: the status can be changed at any time; the title, description, priority and tags are only written when the task is created.';

  @override
  String get taskDueTime => 'Due';

  @override
  String get taskDueTimeField => 'Due date';

  @override
  String get taskDueTimeHint =>
      'Optional. Relative times such as \"tomorrow 3pm\" are accepted.';

  @override
  String get taskConfirmationPoints => 'Confirmation points';

  @override
  String get taskNoConfirmationPoints => 'This task has no confirmation points';

  @override
  String get taskConfirmState => 'Confirmation';

  @override
  String get taskConfirmed => 'Confirmed';

  @override
  String get taskAwaitingConfirm => 'Awaiting confirmation';

  @override
  String get taskConfirmAction => 'Confirm task';

  @override
  String get taskOverview => 'Overview';

  @override
  String get taskLogs => 'Logs';

  @override
  String get commonRefresh => 'Refresh';

  @override
  String get taskCreatedAt => 'Created at';

  @override
  String get taskCompletedAt => 'Completed at';

  @override
  String get taskTags => 'Tags';

  @override
  String get logsClient => 'Client';

  @override
  String get logsApp => 'App';

  @override
  String get logsDevice => 'Device components';

  @override
  String get logsAllLevels => 'All levels';

  @override
  String get logsExport => 'Export logs';

  @override
  String get soulPriorityNote => 'System Prompt takes highest priority.';

  @override
  String commonLoadFailed(String error) {
    return 'Load failed: $error';
  }

  @override
  String commonErrorDetail(String error) {
    return 'Error: $error';
  }

  @override
  String commonDeleteConfirmNamed(String name) {
    return 'Delete \"$name\"?';
  }

  @override
  String commonDeleteFailed(String error) {
    return 'Delete failed: $error';
  }

  @override
  String commonMinutesAgo(int count) {
    return '$count min ago';
  }

  @override
  String commonHoursAgo(int count) {
    return '$count h ago';
  }

  @override
  String commonDaysAgo(int count) {
    return '$count d ago';
  }

  @override
  String settingsMemUsed(int mb) {
    return 'Used: $mb MB';
  }

  @override
  String settingsMemTotal(int mb) {
    return 'Total: $mb MB';
  }

  @override
  String settingsMemFree(int mb) {
    return 'Free: $mb MB';
  }

  @override
  String settingsMemUsage(String percent) {
    return 'Usage: $percent%';
  }

  @override
  String get settingsEncephalonEmbedded => 'Brain Runtime';

  @override
  String get settingsEncephalonEmbeddedDesc =>
      'Brain runtime status, start/stop, and the in-process inference probe (model choice lives on the capability tab: the default-model card and the agents page)';

  @override
  String get soulDescHintExample =>
      'For example:\n- Friendly and concise\n- Address the user as \"you\"\n- Offer useful suggestions proactively';

  @override
  String soulHistoryLoadFailed(String error) {
    return 'Failed to load history: $error';
  }

  @override
  String soulLoadFailed(Object error) {
    return 'Failed to load the soul: $error';
  }

  @override
  String soulVersion(int version) {
    return 'Version $version';
  }

  @override
  String logsFilterLabel(String level, String source) {
    return 'Filter: $level $source';
  }

  @override
  String logsTotalCount(int count) {
    return '$count logs in total';
  }

  @override
  String logsShownCount(int count) {
    return 'Showing $count';
  }

  @override
  String discoveryLastScan(String time) {
    return 'Last scan: $time';
  }

  @override
  String discoveryDeviceCount(int count) {
    return '$count devices found';
  }

  @override
  String get cameraOff => 'Camera off';

  @override
  String get cameraReady => 'Camera ready';

  @override
  String get cameraStreaming => 'Capturing...';

  @override
  String get cameraFlip => 'Flip';

  @override
  String get cameraClose => 'Close';

  @override
  String get shutter => 'Shutter';

  @override
  String get recordVideo => 'Record video';

  @override
  String get stopRecording => 'Stop recording';

  @override
  String get cameraPermissionDenied => 'Camera permission denied';

  @override
  String get cameraUnavailable => 'Camera unavailable';

  @override
  String get cameraOpenFailed => 'Failed to open the camera';

  @override
  String get cameraFrameNotDelivered =>
      'Camera frames are not reaching the brain';

  @override
  String get captureFailed => 'Capture failed';

  @override
  String get chatGreeting => 'Hello! I am Shadow. How can I help you?';

  @override
  String chatAttachmentFailed(String reason) {
    return 'This file could not be sent: $reason';
  }

  @override
  String chatSorryError(String error) {
    return 'Sorry, something went wrong: $error';
  }

  @override
  String get chatSorryErrorShort => 'Sorry, something went wrong';

  @override
  String get deviceThisMachine => 'This device';

  @override
  String get encephalonStartFailed => 'Failed to start the embedded brain';

  @override
  String get encephalonEmbeddedTitle => 'Brain Runtime';

  @override
  String get encephalonEmbeddedRuntime => 'Embedded brain runtime';

  @override
  String encephalonPort(int port) {
    return 'Port: $port';
  }

  @override
  String get encephalonStart => 'Start brain';

  @override
  String get encephalonStop => 'Stop brain';

  @override
  String get encephalonStatusStopped => 'Stopped';

  @override
  String get encephalonStatusStarting => 'Starting...';

  @override
  String get encephalonStatusRunning => 'Running';

  @override
  String get encephalonStatusStopping => 'Stopping...';

  @override
  String get encephalonStatusError => 'Error';

  @override
  String get encephalonInferTitle => 'In-process inference';

  @override
  String get encephalonInferHint =>
      'The request goes straight into the neuron adapter pipeline in-process — no socket, no CORS.';

  @override
  String get encephalonInferPrompt => 'Prompt';

  @override
  String get encephalonInferRun => 'Run inference';

  @override
  String get encephalonInferFailed => 'Inference failed';

  @override
  String get encephalonModelSourceTitle => 'Default models';

  @override
  String get encephalonModelSourceHint =>
      'Each category picks its own model - chat can run in the cloud while speech recognition stays local. Lobes follow the chat model here unless you set one for them below.';

  @override
  String get encephalonModelLocalNeuron => 'Local neuron weights';

  @override
  String get encephalonModelNoCloudProvider =>
      'No cloud provider configured yet - add one in Model management first.';

  @override
  String get encephalonModelSourceApplied => 'New model source applied';

  @override
  String get encephalonModelSourceFailed => 'Failed to switch the model source';

  @override
  String get encephalonModelOptionsUnavailable =>
      'Could not read the provider catalog from the brain - it may not be running.';

  @override
  String get capabilityDefaultsAppliedButNotCached =>
      'Applied to the brain, but the local copy was not saved - this tier will reset after a restart.';

  @override
  String get capabilityDefaultUnset => 'Not set';

  @override
  String get capabilityDefaultsEmpty =>
      'This brain exposes no capability tiers.';

  @override
  String get brainChatModelLabel => 'Chat model';

  @override
  String get brainVisionModelLabel => 'Default vision model';

  @override
  String brainLocalModelRegisterFailed(String model) {
    return 'Local model $model cannot be used right now: registration failed (not enough memory, or the engine is unsupported). Pick another one or free memory and retry.';
  }

  @override
  String get brainVisionModelHint =>
      'When the current default chat model cannot take images or video, prompts with images are sent with this model instead.';

  @override
  String get brainVisionModelEmpty =>
      'No vision-capable models in the catalog yet - add a cloud provider with a vision model in model management first.';

  @override
  String get brainVisionModelCapableNotice =>
      'The current default chat model already accepts images, so this tier is not needed right now.';

  @override
  String get brainModelBadgeLocal => 'Local';

  @override
  String get brainModelBadgeCloud => 'Cloud';

  @override
  String brainTiersNotReadNote(String tiers) {
    return '$tiers: the brain does not read a default model for these categories yet, so there is nothing to choose here.';
  }

  @override
  String get brainLobeSectionHint =>
      'Each lobe follows the chat model above until you set one for it; speech recognition / speech synthesis can each pick their own engine per lobe.';

  @override
  String get brainLobeListEmpty =>
      'This brain has no lobes that can be set individually.';

  @override
  String brainLobeSlotMissing(String lobe) {
    return 'The brain hasn\'t defined model slots for \'$lobe\'.';
  }

  @override
  String brainLobeSlotEmpty(String lobe) {
    return 'The model slots the brain defined for \'$lobe\' are empty.';
  }

  @override
  String brainLobeSlotFallback(String capability, String fallback) {
    return '$capability: not set (the $fallback covers it for now)';
  }

  @override
  String brainLobeSlotNoEngine(String capability) {
    return '$capability: can be set per lobe, but this brain has no engine of that kind registered right now (no model to choose from)';
  }

  @override
  String brainLobeSlotUnconsumed(String capability) {
    return '$capability: not set (the brain doesn\'t read this tier yet)';
  }

  @override
  String get brainLobeVisionMismatch =>
      'The model in use can\'t see images — this lobe needs a vision-capable model.';

  @override
  String get brainModelCardLobeHint =>
      'Which model each lobe uses is set further down this page.';

  @override
  String get agentsGlobalDefaultModels => 'Global default models';

  @override
  String brainLobeCapabilityCurrent(String model) {
    return 'Current: $model';
  }

  @override
  String brainLobeCapabilityFollowsGlobal(String model) {
    return 'Follows global: $model';
  }

  @override
  String get encephalonLobeRoutingTitle => 'Lobe model routing';

  @override
  String get encephalonLobeFollowGlobal => 'Follow global';

  @override
  String get encephalonLobeRoutingApplied => 'Lobe model updated';

  @override
  String get encephalonLobeRoutingFailed => 'Failed to update the lobe model';

  @override
  String get encephalonLobeEffectiveLocal => 'Current: local neuron weights';

  @override
  String encephalonLobeEffectiveCloud(String name) {
    return 'Current: $name';
  }

  @override
  String get settingsAppearance => 'Appearance';

  @override
  String get settingsThemeColor => 'Theme color';

  @override
  String get settingsThemeColorHint =>
      'The shadow itself has no color — pick the light it casts in.';

  @override
  String get settingsGlassIntensity => 'Glass intensity';

  @override
  String get settingsGlassOff => 'Off';

  @override
  String get settingsGlassFull => 'Full';

  @override
  String get settingsDialogBackground => 'Dialog background';

  @override
  String get settingsFollowTheme => 'Follow theme';

  @override
  String get settingsSurfaceDeep => 'Deep';

  @override
  String get settingsSurfaceLight => 'Light';

  @override
  String get settingsSurfaceNeutral => 'Neutral';

  @override
  String get settingsSurfaceInk => 'Ink';

  @override
  String get appearanceAccentNeutral => 'Neutral';

  @override
  String get appearanceAccentSlate => 'Slate';

  @override
  String get appearanceAccentIndigo => 'Indigo';

  @override
  String get appearanceAccentCyan => 'Cyan';

  @override
  String get appearanceAccentEmerald => 'Emerald';

  @override
  String get appearanceAccentAmber => 'Amber';

  @override
  String get appearanceAccentRose => 'Rose';

  @override
  String get surfaceChat => 'Chat';

  @override
  String get surfaceConversations => 'Chats';

  @override
  String get surfaceVoice => 'Voice';

  @override
  String get surfaceLivestream => 'Livestream';

  @override
  String get surfaceCustomerService => 'Customer service';

  @override
  String get surfaceTasks => 'Tasks';

  @override
  String get surfaceGroup => 'Group';

  @override
  String get surfaceDocument => 'Document';

  @override
  String get surfacePreviews => 'Previews';

  @override
  String get surfaceAgents => 'Agents';

  @override
  String get surfaceModels => 'Models';

  @override
  String get surfaceModelDownload => 'Model download';

  @override
  String get surfaceModelOnboarding => 'Model onboarding';

  @override
  String get surfaceModelSettings => 'Model settings';

  @override
  String get surfaceMotionLibrary => 'Motion library';

  @override
  String get surfaceProviders => 'Providers';

  @override
  String get surfaceMcp => 'MCP tools';

  @override
  String get surfaceSkills => 'Skills';

  @override
  String get surfaceMemory => 'Memory';

  @override
  String get surfaceMemoryGraph => 'Ontology graph';

  @override
  String get surfaceResources => 'Resources';

  @override
  String get surfacePromptSettings => 'Prompts';

  @override
  String get surfaceFlows => 'Flows';

  @override
  String get surfaceWorkflowStudio => 'Workflow studio';

  @override
  String get surfaceWorkflowExperience => 'Task experience';

  @override
  String get surfaceComputerUse => 'Computer use';

  @override
  String get surfaceJdmEditor => 'Rule editor';

  @override
  String get surfaceProvisioning => 'Device provisioning';

  @override
  String get surfaceDiscovery => 'Discovery';

  @override
  String get surfaceLogs => 'Logs';

  @override
  String get surfaceTrace => 'Trace';

  @override
  String get surfaceEncephalon => 'Brain';

  @override
  String get surfaceSettings => 'Settings';

  @override
  String get surfaceSetup => 'Setup';

  @override
  String get navSectionConverse => 'Converse';

  @override
  String get navSectionWork => 'Work';

  @override
  String get navSectionCapability => 'Capabilities';

  @override
  String get navSectionMore => 'More';

  @override
  String get navTabChat => 'Chat';

  @override
  String get navTabTasks => 'Tasks';

  @override
  String get navTabCapability => 'Capabilities';

  @override
  String get navTabMe => 'Me';

  @override
  String get settingsRenderTier => 'Default render tier';

  @override
  String get settingsRenderTierDesc =>
      'How message bodies are rendered by default: auto, full OpenUI, or plain text.';

  @override
  String get renderTierAuto => 'Auto';

  @override
  String get renderTierOpenUi => 'Full OpenUI';

  @override
  String get renderTierText => 'Plain text';

  @override
  String get renderTierAutoDesc =>
      'Today\'s behaviour: a plain chat stays unaffected.';

  @override
  String get renderTierOpenUiDesc =>
      'Every turn asks the model to answer in OpenUI Lang; the reply is drawn as an interface.';

  @override
  String get renderTierTextDesc =>
      'The body is treated as plain text and is never rendered as a program.';

  @override
  String get chatRenderTierHint =>
      'Which tier this turn uses. Tap to override it here; the default lives in Settings - Appearance.';

  @override
  String get chatRenderTierSheetTitle => 'Render tier';

  @override
  String get chatRenderTierSheetDesc =>
      'Override the render tier for this chat (later messages only).';

  @override
  String get chatRenderTierFollowDefault => 'Follow the default';

  @override
  String get settingsGroupAppearance => 'Appearance';

  @override
  String get settingsGroupVoice => 'Voice & Accessibility';

  @override
  String get settingsGroupRemote => 'Connections & remote brain';

  @override
  String get settingsGroupRemoteDesc =>
      'Zero-trust role, device discovery, flows, identity and the brain runtime';

  @override
  String get settingsGroupMemory => 'Memory';

  @override
  String get settingsGroupMemoryDesc =>
      'Where long-term memory lives, how long it is kept, and a full reset';

  @override
  String get settingsGroupDiagnostics => 'System & diagnostics';

  @override
  String get settingsGroupDiagnosticsDesc =>
      'Runtime status, logs and less-used options';

  @override
  String get identityTitle => 'Identity';

  @override
  String get identityTitleDesc =>
      'Who this device is, and which memory it reads and writes';

  @override
  String get identityCurrentTitle => 'Who you are';

  @override
  String get identityCurrentDesc =>
      'The brain decides the tenant — the persona it reports is the memory isolation unit.';

  @override
  String get identityPrincipal => 'Person';

  @override
  String get identityPersona => 'Persona';

  @override
  String get identityDevice => 'Device';

  @override
  String get identityTenant => 'Memory bucket';

  @override
  String get identityNobody => '(nobody behind this)';

  @override
  String get identityExportTitle => 'Export account';

  @override
  String get identityExportDesc =>
      'Take the account key to another device and import it — both sides become the same person, writing into the same memory.';

  @override
  String get identityExportAction => 'Export account key';

  @override
  String get identityExportActionDesc =>
      'The account key IS the identity — whoever holds it is that person.';

  @override
  String get identityExportFailed =>
      'Export failed — the brain may not be running yet.';

  @override
  String get identityImportTitle => 'Import account';

  @override
  String get identityImportDesc =>
      'Paste an account key exported from another device — this device becomes that person.';

  @override
  String get identityImportAction => 'Import it';

  @override
  String get identityImportActionDesc =>
      'Import takes effect immediately, no brain restart.';

  @override
  String get identityImportPlaceholder => 'Account key';

  @override
  String get identityImportFailed =>
      'Import failed — the key is invalid, or the brain refused it.';

  @override
  String get identityImportDone => 'Imported — this device is that person now.';

  @override
  String get identityCopy => 'Copy';

  @override
  String get identityCopied => 'Copied to clipboard';

  @override
  String get settingsAdvancedLogs => 'Logs';

  @override
  String get settingsAdvancedRuntime => 'Runtime status';

  @override
  String get settingsAdvancedRuntimeDesc =>
      'Memory usage, service status and background keep-alive';

  @override
  String get settingsAppInfo => 'App info';

  @override
  String get settingsAppInfoDesc => 'The installed app version and build facts';

  @override
  String get settingsAppInfoVersion => 'App version';

  @override
  String get settingsAppInfoBuildTime => 'Build time';

  @override
  String get settingsAppInfoCommit => 'Build commit';

  @override
  String get settingsAppInfoPlatform => 'Platform';

  @override
  String get settingsAppInfoUnreadable =>
      'App info unavailable — the host bridge did not answer.';

  @override
  String get settingsBackendAdminTokenHint =>
      'leave blank for the embedded brain (fill in for an external one)';

  @override
  String get settingsBackendShadowKeyHint =>
      'shadow key of an external encephalon (leave blank if there is none)';

  @override
  String get settingsDangerZone => 'Danger Zone';

  @override
  String get settingsDangerZoneDesc =>
      'These actions cannot be undone. Use with care.';

  @override
  String get resetEngineDesc => 'Reinitialize the engine';

  @override
  String get resetEngineConfirmDesc =>
      'Resetting reinitializes the runtime and discards unsaved chat history. This cannot be undone.';

  @override
  String get resetEngineConfirm => 'Reset';

  @override
  String get encephalonFlowsDesc => 'Browse and run brain flows';

  @override
  String get flowRunCompleted => 'Run completed';

  @override
  String get flowRunPaused =>
      'This run paused — it is waiting for your answer:';

  @override
  String get flowRunCancelled => 'This run was abandoned.';

  @override
  String get flowAnswer => 'Answer';

  @override
  String get flowAbandon => 'Abandon';

  @override
  String get flowAnswerPlaceholder => 'Type your answer…';

  @override
  String get settingsThemeModeLight => 'Light';

  @override
  String get settingsThemeModeDark => 'Dark';

  @override
  String get settingsThemeModeSystem => 'System';

  @override
  String get settingsDialogBackgroundDesc =>
      'Override the background of dialogs and panels.';

  @override
  String get settingsBackground => 'Background';

  @override
  String get settingsBackgroundDesc =>
      'Chat wallpaper and dialog backdrop color.';

  @override
  String get settingsAccentCustom => 'Custom';

  @override
  String get settingsAccentCustomPick => 'Custom color…';

  @override
  String get settingsAccentHue => 'Hue';

  @override
  String get settingsAccentSat => 'Saturation';

  @override
  String get settingsAccentLight => 'Lightness';

  @override
  String get settingsAccentApply => 'Apply';

  @override
  String get settingsChatBackground => 'Chat background';

  @override
  String get settingsChatBackgroundDesc =>
      'Pick a background image for the chat page.';

  @override
  String get settingsChatBackgroundPick => 'Choose image';

  @override
  String get settingsChatBackgroundClear => 'Clear';

  @override
  String get settingsChatBackgroundFromChat => 'From this chat';

  @override
  String settingsChatBackgroundFailed(String error) {
    return 'Failed to set background: $error';
  }

  @override
  String settingsConfigSaveFailed(String error) {
    return 'Not saved: $error';
  }

  @override
  String get surfaceA2ui => 'Generative UI';

  @override
  String get surfaceIdentity => 'Identity';

  @override
  String get a2uiNoConnection => 'Not connected to the brain';

  @override
  String get a2uiWaiting => 'Connecting to the brain…';

  @override
  String get a2uiNoSurface => 'Connected, but the brain produced no surface';

  @override
  String get a2uiSurfaceHint =>
      'The surface drawn by the brain will appear here';

  @override
  String get ttsEngineRust => 'Rust';

  @override
  String logsExported(String path) {
    return 'Logs exported to $path';
  }

  @override
  String get askA2ui => 'Ask the brain to draw...';

  @override
  String get a2uiSurfaceReportTasks => 'Expanded the task board.';

  @override
  String get a2uiSurfaceReportAgents => 'Expanded the agent list.';

  @override
  String get a2uiSurfaceReportNoSurface =>
      'The brain did not draw an interface this time.';

  @override
  String a2uiSurfaceReportNoSurfaceSaid(String words) {
    return 'The brain did not draw an interface this time. It said: $words';
  }

  @override
  String get settingsGroupCapabilities => 'Capabilities';

  @override
  String get memoryStorageTitle => 'Memory storage';

  @override
  String get memoryStorageDesc =>
      'Where long-term memory lives (local directory / S3-compatible / Alibaba OSS)';

  @override
  String get memoryStorageBackendLocal => 'Local';

  @override
  String get memoryStorageBackendS3 => 'S3-compatible';

  @override
  String get memoryStorageBackendRustfs => 'RustFS';

  @override
  String get memoryStorageInvalidRustfsEndpoint =>
      'RustFS needs an endpoint (e.g. http://127.0.0.1:9000)';

  @override
  String memoryStorageDefaultRootHint(String path) {
    return 'Leave empty to use the default location: $path';
  }

  @override
  String get memoryStorageCopyIfNotExists => 'copy_if_not_exists';

  @override
  String get memoryStorageCopyIfNotExistsHint =>
      'Header for create-if-not-exists copies (RustFS: header: if-none-match: *; AWS S3 does not support it — leave empty)';

  @override
  String get memoryStorageBackendOss => 'Alibaba OSS';

  @override
  String get memoryStorageLocation => 'Location';

  @override
  String get memoryStorageLocationLocalHint =>
      'Absolute path of a local directory';

  @override
  String get memoryStorageLocationRemoteHint =>
      'Like s3://bucket/prefix or oss://bucket/prefix';

  @override
  String get memoryStorageEndpoint => 'Endpoint';

  @override
  String get memoryStorageEndpointHint =>
      'For a self-hosted store or a non-default region; required for OSS';

  @override
  String get memoryStorageRegion => 'Region';

  @override
  String get memoryStorageAccessKey => 'Access Key';

  @override
  String get memoryStorageSecretKey => 'Secret Key';

  @override
  String get memoryStorageSecretHint =>
      'Shown as *** when configured (saving it unchanged keeps the value)';

  @override
  String get memoryStorageAllowHttp =>
      'Allow an HTTP endpoint (self-hosted store on the LAN)';

  @override
  String get memoryStorageSave => 'Save';

  @override
  String get memoryStorageSaving => 'Saving…';

  @override
  String get memoryStorageSavedPending =>
      'Saved — takes effect after the brain restarts';

  @override
  String get memoryStorageConfigured => 'Configured';

  @override
  String get memoryStorageNotConfigured => 'Not configured (default location)';

  @override
  String get memoryStorageUnreadable => 'Cannot reach the control plane';

  @override
  String get memoryStorageRetry => 'Retry';

  @override
  String get memoryStorageBuildHint =>
      'Note: the default build does not include the memory system (needs a mobile-memory build); a setting here only applies in such a build';

  @override
  String get memoryStoragePendingHint =>
      '⚠️ The storage location is read once at boot — saving takes effect only after a restart';

  @override
  String get memoryStorageMigrationHint =>
      '⚠️ Changing the location migrates the existing memories (copy first, then switch; old data removed). Chat and memory operations pause while it runs — keep the app open';

  @override
  String get memoryStorageMigrationTitle => 'Migrating the memory store';

  @override
  String get memoryStorageMigrationRunningHint =>
      'Moving memories, chat history and graph data to the new location. Please don\'t use the app; if it is closed mid-way, the migration resumes next time';

  @override
  String get memoryStorageMigrationFailedHint =>
      'The migration did not finish. Your existing data is untouched — retry or abort';

  @override
  String memoryStorageMigrationDatasets(int done, int total) {
    return 'Datasets $done/$total';
  }

  @override
  String memoryStorageMigrationCurrent(String name) {
    return 'Copying: $name';
  }

  @override
  String get memoryStorageMigrationAbort => 'Abort and keep the old store';

  @override
  String get memoryStorageMigrationRetry => 'Retry';

  @override
  String get memoryStorageMigrationRestarting =>
      'Migration complete — restarting the brain…';

  @override
  String get memoryStorageInvalidLocation => 'The location cannot be empty';

  @override
  String memoryStorageInvalidScheme(String scheme) {
    return 'The location must start with $scheme';
  }

  @override
  String get memoryStorageInvalidOssEndpoint => 'OSS requires an endpoint';

  @override
  String get settingsGroupCapabilitiesDesc =>
      'You decide what the model may read on this phone, item by item';

  @override
  String get capabilityCalendarRead => 'Read calendar';

  @override
  String get capabilityCalendarWrite => 'Write calendar';

  @override
  String get capabilityContacts => 'Read contacts';

  @override
  String get capabilitySms => 'Read SMS';

  @override
  String get capabilityPhotos => 'Read photos';

  @override
  String get capabilityMediaGenerate => 'Generate images and videos';

  @override
  String get capabilityAuthAsk => 'Ask every time';

  @override
  String get capabilityAuthFull => 'Full access';

  @override
  String get capabilityAuthDisabled => 'Disabled';

  @override
  String get capabilityAuthAskDesc => 'Ask before every call';

  @override
  String get capabilityAuthAskMobileUseDesc =>
      'Ask once per task round; inside sensitive apps (e.g. payment) every step asks again';

  @override
  String get capabilityAuthFullDesc => 'No per-call prompt';

  @override
  String get capabilityAuthDisabledDesc =>
      'The model cannot see this capability';

  @override
  String get capabilitySystemGranted => 'System permission granted';

  @override
  String get capabilitySystemMissing => 'System permission not granted';

  @override
  String get capabilityRejectedDisabled =>
      'This capability has been disabled in settings';

  @override
  String get capabilityUnsupportedPlatform => 'Not supported on this platform';

  @override
  String get capabilityNoSystemPermission =>
      'No system permission for this capability';

  @override
  String get capabilityMobileUse => 'Phone control';

  @override
  String get capabilityRequestMediaGenerate =>
      'to generate an image or a video (this uses your model quota)';

  @override
  String capabilityArgMediaGenerate(String prompt) {
    return 'the picture it wants to make: $prompt';
  }

  @override
  String get capabilityArgMediaGenerateEmpty =>
      'an image or a video (no prompt given)';

  @override
  String get capabilityRequestMobileUse => 'to control this phone';

  @override
  String get capabilityRequestMobileReadScreen =>
      'to read what is currently on this phone screen';

  @override
  String get capabilityRequestMobileTap =>
      'to tap a point on this phone screen';

  @override
  String get capabilityRequestMobileLongPress =>
      'to press and hold a point on this phone screen';

  @override
  String get capabilityRequestMobileSwipe => 'to swipe on this phone screen';

  @override
  String get capabilityRequestMobileFindAndClick =>
      'to click a control on this phone screen by its text';

  @override
  String get capabilityRequestMobileGlobalAction =>
      'to trigger a system action on this phone';

  @override
  String capabilityArgMobilePoint(String x, String y) {
    return 'at $x, $y';
  }

  @override
  String capabilityArgMobileSwipe(String x1, String y1, String x2, String y2) {
    return 'from $x1, $y1 to $x2, $y2';
  }

  @override
  String capabilityArgMobileText(String text) {
    return 'text \"$text\"';
  }

  @override
  String capabilityArgMobileAction(String action) {
    return 'action: $action';
  }

  @override
  String get capabilityServiceGranted => 'Accessibility service enabled';

  @override
  String get capabilityServiceMissing => 'Accessibility service not enabled';

  @override
  String get capabilityGrantService => 'Enable';

  @override
  String get capabilityIntentAction => 'Quick actions';

  @override
  String get capabilityRequestIntentAction =>
      'Run a quick action on this phone';

  @override
  String get capabilityRequestIntentSendEmail =>
      'Open the mail app on this phone with a new message draft';

  @override
  String get capabilityRequestIntentCreateContact =>
      'Open the contacts app on this phone to add a new contact';

  @override
  String get capabilityRequestIntentCreateCalendarEvent =>
      'Open the calendar app on this phone to add a new event';

  @override
  String get capabilityRequestIntentShowOnMap =>
      'Open a map app on this phone to find a place';

  @override
  String get capabilityRequestIntentOpenWifiSettings =>
      'Open the Wi-Fi settings page on this phone';

  @override
  String get conversationToolIntentEmail => 'Email';

  @override
  String get conversationToolIntentContact => 'New contact';

  @override
  String get conversationToolIntentCalendar => 'New event';

  @override
  String get conversationToolIntentMap => 'Map';

  @override
  String get conversationToolIntentWifi => 'Wi-Fi';

  @override
  String capabilityArgIntentEmail(String to) {
    return 'To: $to';
  }

  @override
  String capabilityArgIntentContact(String name) {
    return 'Contact: $name';
  }

  @override
  String capabilityArgIntentCalendar(String title) {
    return 'Event: $title';
  }

  @override
  String capabilityArgIntentMap(String query) {
    return 'Looking for: $query';
  }

  @override
  String get capabilityArgIntentWifi => 'Open the Wi-Fi settings page';

  @override
  String get toolCallAllow => 'Allow';

  @override
  String get toolCallDeny => 'Deny';

  @override
  String get capabilityRequestCalendarRead =>
      'Read calendar events on this phone';

  @override
  String get capabilityRequestCalendarWrite =>
      'Write an event to the calendar on this phone';

  @override
  String get capabilityRequestContacts => 'Read the contacts on this phone';

  @override
  String get capabilityRequestSms => 'Read the SMS messages on this phone';

  @override
  String get capabilityRequestPhotos =>
      'Read photo information from this phone';

  @override
  String capabilityArgTimeRange(String from, String to) {
    return '$from ~ $to';
  }

  @override
  String get capabilityArgTimeRangeDefault => 'the next 7 days';

  @override
  String capabilityArgTitle(String title) {
    return 'Title “$title”';
  }

  @override
  String capabilityArgStartAt(String time) {
    return 'starting $time';
  }

  @override
  String capabilityArgKeyword(String query) {
    return 'name contains “$query”';
  }

  @override
  String capabilityArgContactsHead(String count) {
    return 'the first $count contacts';
  }

  @override
  String capabilityArgRecentSms(String count) {
    return 'the most recent $count messages';
  }

  @override
  String capabilityArgRecentPhotos(String count) {
    return 'the most recent $count photos';
  }

  @override
  String get capabilityLocation => 'Location';

  @override
  String get capabilityRequestLocation =>
      'to read your phone\'s approximate location (city-level, used for weather and similar)';

  @override
  String get capabilityArgCurrentLocation =>
      'this phone\'s approximate location';

  @override
  String get capabilityLocationPurpose =>
      'Used for weather and similar; city-level only, never an exact track';

  @override
  String get capabilityLocationDataTitle => 'Clear collected location data';

  @override
  String get capabilityLocationDataDesc =>
      'A location reading is kept in memory only and never written to disk; a location asked for in a chat stays in that conversation';

  @override
  String get capabilityLocationDataCleared =>
      'Cleared the location data kept on this device (nothing is ever written to disk)';

  @override
  String get capabilityNotificationsRead => 'Read notifications';

  @override
  String get capabilityRequestNotificationsRead =>
      'to read recent notifications on this device';

  @override
  String capabilityArgRecentNotifications(String count) {
    return 'the most recent $count notifications';
  }

  @override
  String get capabilityListenerGranted => 'notification access granted';

  @override
  String get capabilityListenerMissing =>
      'notification access not granted, tap to enable';

  @override
  String get capabilityGrantSystemPermission => 'Grant';

  @override
  String get capabilityGrantSucceeded => 'Granted';

  @override
  String get capabilityGrantDenied => 'Permission denied';

  @override
  String get capabilityGrantNeedsSettingsTitle =>
      'The system will not ask again';

  @override
  String get capabilityGrantNeedsSettingsBody =>
      'Needs to be turned on in system settings';

  @override
  String get capabilityGrantGoToSettings => 'Open settings';

  @override
  String capabilityPermissionRequired(String permission) {
    return 'System permission needed: $permission';
  }

  @override
  String get capabilityPermissionRequiredAccessibility =>
      'the accessibility service (phone control)';

  @override
  String capabilityDeclarationMismatch(String declared, String required) {
    return 'Permission declaration does not match: the model declared $declared, but this tool really needs $required';
  }

  @override
  String get backgroundKeepAlive => 'Keep running in background';

  @override
  String get backgroundKeepAliveHint =>
      'Keeps the on-device brain and engines alive while backgrounded (shows a persistent notification)';

  @override
  String get backgroundServiceStatus => 'Foreground service';

  @override
  String get backgroundServiceOn => 'Running';

  @override
  String get backgroundServiceOff => 'Not running';

  @override
  String get backgroundServiceTitle => 'Shadow is running';

  @override
  String get backgroundServiceText =>
      'Brain and local engines stay alive in the background';

  @override
  String get modelDownloadRunningTitle => 'Downloading model';

  @override
  String get backgroundStop => 'Stop';

  @override
  String get batteryOptimization => 'Battery optimization exemption';

  @override
  String get batteryOptimizationExempt =>
      'Exempted — background running is reliable';

  @override
  String get batteryOptimizationAsk =>
      'Not exempted yet (needed on aggressive systems like MIUI)';

  @override
  String get batteryOptimizationRequest => 'Request';

  @override
  String get selfHostedAdd => 'Add self-hosted model';

  @override
  String get selfHostedTitle => 'Add self-hosted model';

  @override
  String get selfHostedModelId => 'Model ID';

  @override
  String get selfHostedModelIdRequired => 'Model ID is required';

  @override
  String get selfHostedDisplayName => 'Display name (optional)';

  @override
  String get selfHostedEndpoint => 'Endpoint (OpenAI-compatible base URL)';

  @override
  String get selfHostedEndpointRequired => 'Endpoint is required';

  @override
  String get selfHostedApiKeyOptional => 'API key (optional)';

  @override
  String get selfHostedContextWindow => 'Context window';

  @override
  String get selfHostedMaxOutput => 'Max output tokens';

  @override
  String get selfHostedInputTypes => 'Input types';

  @override
  String get selfHostedCapabilities => 'Capabilities';

  @override
  String get selfHostedReasoningLevels =>
      'Reasoning effort levels (low to high)';

  @override
  String get selfHostedReasoningOff => 'Not supported';

  @override
  String get selfHostedAdvanced => 'Advanced';

  @override
  String get selfHostedReasoningMapping => 'Reasoning parameter mapping';

  @override
  String get selfHostedReasoningMappingHint =>
      'JSON snapshot: standard × level → request body params';

  @override
  String get selfHostedAdvancedConfig => 'Advanced config (JSON)';

  @override
  String get selfHostedProbe => 'Probe models from endpoint';

  @override
  String get selfHostedProbeEmpty => 'Endpoint returned no models';

  @override
  String get selfHostedProbePick => 'Pick a model ID';

  @override
  String get selfHostedSubmit => 'Add';

  @override
  String get selfHostedSaving => 'Adding…';

  @override
  String get smartConfigBadge => 'Smart config';

  @override
  String get inputTypeText => 'Text';

  @override
  String get inputTypeImage => 'Image';

  @override
  String get inputTypeAudio => 'Audio';

  @override
  String get inputTypeVideo => 'Video';

  @override
  String get voiceNoteBrainAsrPending =>
      'Voice transcription is not wired to the brain\'s speech-recognition face yet — type your question, or wait until it is connected.';

  @override
  String get zitiMode => 'Role';

  @override
  String get zitiModeOff => 'No zero trust';

  @override
  String get zitiModeOffDesc =>
      'This device runs its own brain and stays off the zero-trust network';

  @override
  String get zitiModeClient => 'Reach a remote brain';

  @override
  String get zitiModeClientDesc =>
      'No local brain — the zero-trust proxy sits on that port';

  @override
  String get zitiModeServer => 'Publish this brain';

  @override
  String get zitiModeServerDesc =>
      'Publish this device\'s brain to the zero-trust network so others can use it';

  @override
  String get zitiService => 'Service';

  @override
  String get zitiServicePlaceholder => 'shadow-brain';

  @override
  String get zitiServiceHint => 'The zero-trust service to dial or publish';

  @override
  String get zitiIdentity => 'Identity';

  @override
  String get zitiIdentityNone => 'No identity imported yet';

  @override
  String zitiIdentityLoaded(String api, String id) {
    return 'Imported: controller $api · identity $id';
  }

  @override
  String zitiIdentityLoadedNoId(String api) {
    return 'Imported: controller $api';
  }

  @override
  String get zitiIdentityPlaceholder =>
      'Paste the identity JSON (ztAPI / id / ca / cert / key)';

  @override
  String get zitiIdentityHint =>
      'The identity must carry inline ca / cert / key PEMs; a file path is rejected explicitly (that file does not exist here)';

  @override
  String get zitiImport => 'Import identity';

  @override
  String get zitiClearIdentity => 'Delete identity';

  @override
  String get zitiIdentityImportTitle => 'Paste the identity JSON';

  @override
  String get zitiLoadFailed => 'Could not read the zero-trust config';

  @override
  String get zitiSavedHint => 'Saved (restart the app to apply)';

  @override
  String get zitiRestartHint =>
      'The zero-trust role is fixed at startup ⇒ saving only writes the file; restart the app to apply.';

  @override
  String get zitiSecretHint =>
      'The identity holds a private key and lives in the app-private directory; shadow key / admin token stay in the host, not here.';

  @override
  String get zitiImportFailed => 'Import failed';

  @override
  String get zitiSaveFailed => 'Save failed';

  @override
  String get capabilityDefaultsUnusableNow =>
      'These tiers point at a model this brain has not registered - the setting is saved, but it cannot run until the engine is registered.';

  @override
  String get capabilityDefaultsUnservedNow =>
      'These tiers are not served by this brain yet (no endpoint behind them) - the setting is saved, but the brain cannot run them yet.';

  @override
  String get capabilityDefaultsRepairUnusable =>
      'Reset these tiers (set to \"not set\")';

  @override
  String capabilityDefaultsRepaired(int count) {
    return 'Reset the default of $count tier(s) (set to \"not set\")';
  }

  @override
  String get providersDownloadModels => 'Download local models';

  @override
  String get providersDownloadedOnly => 'Downloaded';

  @override
  String get providersDownloadAction => 'Download';

  @override
  String get providersDownloading => 'Downloading…';

  @override
  String get providersDeleteAction => 'Delete';

  @override
  String get providersDeleteTitle => 'Delete this model?';

  @override
  String providersDeleteBody(String model) {
    return 'This will delete the downloaded weights of $model. You can download it again later.';
  }

  @override
  String get providersDeleteConfirm => 'Delete';

  @override
  String get providersDeleteFailed => 'Delete failed';

  @override
  String get providersTestInference => 'Test inference';

  @override
  String get providersTestingInference => 'Running inference test…';

  @override
  String get providersTestOk => 'Test passed';

  @override
  String get providersTestFailed => 'Test failed';

  @override
  String get providersTestRegistered => 'Registered automatically';

  @override
  String providersTestLatency(Object ms) {
    return 'Took $ms';
  }

  @override
  String get providersDownloadFailed => 'Download failed';

  @override
  String get providersDownloadNoLocal => 'No downloaded local models yet';

  @override
  String get providersDownloadRetry => 'Retry';

  @override
  String get providersDownloadDone => 'Download complete';

  @override
  String providersDownloadProgress(int received, int total) {
    return 'Downloading $received / $total';
  }

  @override
  String providersDownloadReceived(int received) {
    return '$received downloaded';
  }

  @override
  String get providersDownloadEmpty => 'The brain returned no model catalog';

  @override
  String get providersDownloadRecommended => 'Recommended';

  @override
  String providersDownloadTooLarge(Object count) {
    return 'Models that exceed device memory ($count)';
  }

  @override
  String get providersDownloadTooLargeHint =>
      'Judged to need more memory than this device allows — they would not run even if downloaded';

  @override
  String providersDownloadLegacy(int count) {
    return 'Legacy model library ($count)';
  }

  @override
  String get providersDownloadLegacyHint =>
      'Older-generation models: no longer recommended, still downloadable.';

  @override
  String clientToolsImageGenerated(int count, String size) {
    return 'Generated $count image(s) ($size) and showed them to the user.';
  }

  @override
  String clientToolsVideoGenerated(String url) {
    return 'The video was generated and shown to the user: $url';
  }

  @override
  String clientToolsVideoProcessing(String taskId, String model) {
    return 'The video is still rendering (task $taskId, model $model) — ask me again in a moment to fetch it.';
  }

  @override
  String get imageActionSaveToGallery => 'Save to album';

  @override
  String get imageActionShareToWeChat => 'Share to WeChat';

  @override
  String get imageActionSaved => 'Saved to album';

  @override
  String get imageActionSharedToWeChat => 'Shared to WeChat';

  @override
  String get imageActionSharedSystem =>
      'WeChat was not found — opened the system share sheet';

  @override
  String imageActionSaveFailed(String reason) {
    return 'Could not save: $reason';
  }

  @override
  String imageActionShareFailed(String reason) {
    return 'Could not share: $reason';
  }

  @override
  String get imageActionNoImage =>
      'That image can no longer be read (it may have been cleaned up)';

  @override
  String get libraryTitle => 'Library';

  @override
  String get libraryFilterAll => 'All';

  @override
  String get libraryFilterDocuments => 'Documents';

  @override
  String get libraryFilterImages => 'Images';

  @override
  String get libraryFilterVideos => 'Videos';

  @override
  String get libraryFilterReports => 'Reports';

  @override
  String get libraryEmpty =>
      'No files here yet. Images and videos generated in chat are archived here automatically; files you upload are listed here too.';

  @override
  String get libraryEmptyCategory => 'This category is still empty.';

  @override
  String get libraryKindArtifact => 'Artifact';

  @override
  String get libraryKindFile => 'File';

  @override
  String get libraryOpenReport => 'Open report';

  @override
  String get libraryOpenDocument => 'Open';

  @override
  String get libraryDownloadFile => 'Download to this device';

  @override
  String libraryCannotPreview(String mime) {
    return 'This one cannot be previewed in the app ($mime) — download it and open it locally.';
  }

  @override
  String libraryReportLoadFailed(String reason) {
    return 'This one could not be read: $reason';
  }

  @override
  String libraryLoadFailed(String error) {
    return 'Could not read the library: $error';
  }

  @override
  String get libraryDownloadVideo => 'Download to device';

  @override
  String get libraryPlayVideo => 'Play video';

  @override
  String libraryDownloadedTo(String path) {
    return 'Downloaded to $path';
  }

  @override
  String libraryDeleteBytesRemain(String error) {
    return 'Deleted from the index, but the bytes remain: $error';
  }

  @override
  String get libraryDeleteFailed => 'The index entry was not deleted';

  @override
  String get lobePrefrontal => 'Prefrontal Lobe';

  @override
  String get lobeTemporal => 'Temporal Lobe';

  @override
  String get lobeParietal => 'Parietal Lobe';

  @override
  String get lobeOccipital => 'Occipital Lobe';

  @override
  String get lobeHippocampus => 'Hippocampus';

  @override
  String get lobeAmygdala => 'Amygdala';

  @override
  String get navTabMemory => 'Memory';

  @override
  String get memoryTabLibrary => 'Library';

  @override
  String get memoryFactsTab => 'Ontology';

  @override
  String get memoryFactsSubGraph => 'Graph';

  @override
  String get memoryFactsMine => 'My models';

  @override
  String get memoryFactsSchema => 'Ontology models';

  @override
  String get memoryFactsSchemaEmpty => 'No ontology models yet';

  @override
  String get memoryFactsEmpty => 'No ontology facts yet';

  @override
  String get memoryFactsUnreadable => 'Cannot reach the ontology face';

  @override
  String get memoryFactsSourceTaught => 'user-added';

  @override
  String get memoryFactsSourceImported => 'imported';

  @override
  String get memoryFactsSourceBuiltin => 'built-in';

  @override
  String get memoryFactsKindClass => 'Class';

  @override
  String get memoryFactsKindRelation => 'Relation';

  @override
  String get memoryFactsKindAttribute => 'Attribute';

  @override
  String get memoryTabGraph => 'Ontology Graph';

  @override
  String get memoryTabOntology => 'Ontology Memory';

  @override
  String get memoryTabExperience => 'Task Experience';

  @override
  String get memoryRowsTitle => 'Memory rows';

  @override
  String get memoryGraphCenterLabel => 'Center node';

  @override
  String get memoryGraphNoCenter =>
      'There is no self node yet — the graph has no node for yourself.';

  @override
  String get memoryGraphBackToSelf => 'Back to myself';

  @override
  String get memoryGraphNodeList => 'Nodes (tap one to make it the center)';

  @override
  String memoryGraphCounts(
    Object shownNodes,
    Object shownEdges,
    Object totalNodes,
  ) {
    return '$shownNodes nodes on the canvas · $shownEdges relations ($totalNodes nodes in the graph)';
  }

  @override
  String get memoryGraphEmpty => 'The graph has no nodes yet.';

  @override
  String get memoryGraphUnreadable => 'Cannot read the ontology graph';

  @override
  String get memoryGraphReload => 'Reload';

  @override
  String get memoryGraphCopyJson => 'Copy as JSON';

  @override
  String get memoryExperienceSuccess => 'Successful workflow experience';

  @override
  String get memoryExperienceFailure => 'Failed workflow experience';

  @override
  String get memoryExperienceEmpty => 'Nothing recorded here yet.';

  @override
  String get memoryExperienceUnreadable => 'Cannot read the execution traces';

  @override
  String memoryExperienceUnknown(Object count) {
    return '$count more traces have no quality score — neither a success nor a failure.';
  }

  @override
  String get memoryExperienceNoInput => '(no input was recorded for this run)';

  @override
  String memoryExperienceMeta(Object source, Object score) {
    return 'source $source · quality $score';
  }

  @override
  String get capabilityTabModels => 'Models';

  @override
  String get capabilityTabSystem => 'System';

  @override
  String get capabilitySectionDefaults => 'Default models';

  @override
  String get capabilitySectionResources => 'Models & resources';

  @override
  String get capabilitySectionLobes => 'Lobes';

  @override
  String get capabilityCardGlobalDefaults => 'Global default models';

  @override
  String get capabilityCardDefaultsDesc => 'Configured on the Agents page';

  @override
  String get brainStartupStarting => 'Starting the brain...';

  @override
  String get brainStartupStopping => 'Stopping the brain...';

  @override
  String get brainStartupFailed => 'The brain didn\'t start';

  @override
  String get brainStartupUnknownError => 'No reason reported (check the logs)';

  @override
  String get brainStartupStopped => 'The brain is stopped';

  @override
  String get brainStartupStoppedHint =>
      'You stopped the brain earlier - press Start to bring it back.';

  @override
  String get brainStartupHint =>
      'The first start takes a few seconds - pages wait instead of erroring.';

  @override
  String get brainStartupRetry => 'Retry';

  @override
  String get brainStartupStart => 'Start brain';

  @override
  String get memoryManageTitle => 'Memory management';

  @override
  String get memoryManageReload => 'Reload';

  @override
  String memoryManageCounts(int hot, int cold) {
    return '$hot hot (not in the vector space yet) · $cold cold';
  }

  @override
  String get memoryManageHot => 'Hot';

  @override
  String get memoryManageCold => 'Cold';

  @override
  String get memoryManageGraph => 'Graph';

  @override
  String get memoryManageDocuments => 'Documents';

  @override
  String get memoryManageHotHint => 'Just written, not in the vector space yet';

  @override
  String get memoryManageColdHint =>
      'In the vector space — findable by meaning';

  @override
  String get memoryManageGraphHint => 'Ontology graph: nodes and relations';

  @override
  String get memoryManageDocumentsHint => 'Library: files, text and vectors';

  @override
  String get memoryManageSearchHint =>
      'Find by file name, by content or by meaning';

  @override
  String get memoryManageSearchByName => 'By file name';

  @override
  String get memoryManageSearchByContent => 'By content';

  @override
  String get memoryManageSearchByMeaning => 'By meaning';

  @override
  String get memoryManageSearchEmpty => 'No hits.';

  @override
  String get memoryManageNoDocuments => 'No documents yet.';

  @override
  String get memoryManageTextSourceCaller => 'Text: supplied by the caller';

  @override
  String get memoryManageTextSourceBytes => 'Text: the file itself is text';

  @override
  String get memoryManageTextSourceOcr => 'Text: read by OCR';

  @override
  String get memoryManageTextSourceVision =>
      'Text: read by image understanding';

  @override
  String get memoryManageTextSourceNone =>
      'Text: none (findable by file name only)';

  @override
  String get memoryManageTextSourceUnknown => 'Text: source not recorded';

  @override
  String get memoryManageVectorSourceModel => 'Vector: from an embedding model';

  @override
  String get memoryManageVectorSourceMultimodal =>
      'Vector: from a multimodal embedding model';

  @override
  String get memoryManageVectorSourceHashBag =>
      'Vector: hash-bag fallback (no embedding model on this machine — no meaning)';

  @override
  String get memoryManageVectorSourceUnknown => 'Vector: source not recorded';

  @override
  String get memoryManageHotEmpty =>
      'The hot layer is empty - the rows just written have not been promoted to the cold layer yet.';

  @override
  String get memoryManageColdEmpty => 'The cold layer is empty.';

  @override
  String get memoryManageFromChat =>
      'Memories grow from chat — things you say and relationships you teach.';

  @override
  String get memoryGoToChat => 'Open chat';

  @override
  String get memoryExperienceUnscored => 'Unscored';

  @override
  String get memoryExperienceNoScore => 'no score';

  @override
  String get memoryManagePickHint =>
      'Pick a category above to list its items here.';

  @override
  String get commonOk => 'OK';

  @override
  String get flowRunCompletedNoOutput => 'The run finished with no output.';

  @override
  String hubCountActive(int count) {
    return '$count active';
  }

  @override
  String hubCountServers(int count) {
    return '$count servers';
  }

  @override
  String hubCountFlows(int count) {
    return '$count flows';
  }

  @override
  String hubCountOnline(int count) {
    return '$count online';
  }

  @override
  String hubCountModels(int count) {
    return '$count downloaded';
  }

  @override
  String get surfaceOntologyBrowser => 'Ontology browser';

  @override
  String get ontologyBrowserTitle => 'Ontology browser';

  @override
  String get ontologyBrowserTabStructure => 'Structure';

  @override
  String get ontologyBrowserTabData => 'Data';

  @override
  String get ontologyBrowserTabQuery => 'Query';

  @override
  String get ontologyBrowserSubjectHint => 'Subject (blank = all)';

  @override
  String get ontologyBrowserPrefixHint => 'Predicate prefix';

  @override
  String get ontologyBrowserApply => 'Apply';

  @override
  String get ontologyBrowserLoadMore => 'Load more';

  @override
  String get ontologyBrowserTruncated =>
      'More rows exist beyond this page limit';

  @override
  String get ontologyBrowserEmpty => 'No matching triples';

  @override
  String get ontologyBrowserEntityTitle => 'Entity profile';

  @override
  String get ontologyBrowserEntityClasses => 'Classes';

  @override
  String get ontologyBrowserEntityAttributes => 'Attributes';

  @override
  String get ontologyBrowserEntityRelations => 'Relations';

  @override
  String get ontologyBrowserSqlHint =>
      'Columns: subject, predicate, object_value, source_kind, created_at, ...';

  @override
  String get ontologyBrowserSqlRun => 'Run';

  @override
  String ontologyBrowserSqlRows(int count) {
    return '$count rows';
  }

  @override
  String get bookkeepingReverses => 'Reversal';

  @override
  String get bookkeepingDirectionExpense => 'Expense';

  @override
  String get bookkeepingDirectionIncome => 'Income';

  @override
  String get bookkeepingCatFood => 'Food';

  @override
  String get bookkeepingCatTransport => 'Transport';

  @override
  String get bookkeepingCatShopping => 'Shopping';

  @override
  String get bookkeepingCatHousing => 'Housing';

  @override
  String get bookkeepingCatEntertainment => 'Entertainment';

  @override
  String get bookkeepingCatMedical => 'Medical';

  @override
  String get bookkeepingCatEducation => 'Education';

  @override
  String get bookkeepingCatSalary => 'Salary';

  @override
  String get bookkeepingCatRedPacket => 'Red packet';

  @override
  String get bookkeepingCatRefund => 'Refund';

  @override
  String get bookkeepingCatOther => 'Other';

  @override
  String get bookkeepingCardPending => 'Pending entry';

  @override
  String get bookkeepingCardCommitted => 'Recorded';

  @override
  String get bookkeepingCardFailed => 'Recording failed';

  @override
  String get bookkeepingCardMissing => 'Missing: ';

  @override
  String get bookkeepingCardMerchant => 'Merchant';

  @override
  String get bookkeepingCardCategory => 'Category';

  @override
  String get bookkeepingCardNote => 'Note';

  @override
  String get bookkeepingCardEntryId => 'Entry id';

  @override
  String get memoryRetentionTitle => 'Memory retention';

  @override
  String get memoryRetentionDesc =>
      'How long to keep what the user has told you. Past the retention window a memory stops being recalled immediately, and the row is deleted from storage on the next sweep.';

  @override
  String get memoryRetentionEnabled => 'Enabled';

  @override
  String get memoryRetentionDisabled => 'Not enabled';

  @override
  String get memoryRetentionEmptyMeansNever =>
      'Leave empty to never forget automatically';

  @override
  String get memoryRetentionPlaceholder => 'Days, e.g. 30';

  @override
  String get memoryRetentionSave => 'Save';

  @override
  String get memoryRetentionSaved => 'Saved.';

  @override
  String get memoryRetentionUnreadable => 'Could not read this setting';

  @override
  String get memoryRetentionInvalid => 'Enter a positive whole number of days';

  @override
  String get memoryRetentionTooLarge => 'At most 3650 days (ten years)';

  @override
  String get memoryRetentionTakesEffect =>
      'After saving: expired memories stop being recalled immediately; the stored rows are deleted on the next sweep (one hour by default).';

  @override
  String get memoryResetTitle =>
      'Wipe this brain\'s memory, category by category';

  @override
  String get memoryResetDesc =>
      'Wipe by category: memory & graph, the face library, the voiceprint library, files (the document index). Every button asks you to type a confirmation; there is also a wipe-all button.';

  @override
  String get memoryResetKeeps =>
      'No button touches: chat history, bookkeeping, identity and persona, or ontology template packages. The files button only clears the index — your original files on this device are not touched.';

  @override
  String get memoryRowMemoriesTitle => 'Memory & graph';

  @override
  String get memoryRowMemoriesDesc =>
      'Hot memories, cold memories, flashes, graph facts and graph nodes — back to a freshly installed brain (the built-in skeleton comes back on its own).';

  @override
  String get memoryWipeFacesTitle => 'Wipe the face library';

  @override
  String get memoryWipeFacesDesc =>
      'Deletes every enrolled face and its person links — afterwards these faces can no longer be recognized.';

  @override
  String get memoryWipeVoiceprintsTitle => 'Wipe the voiceprint library';

  @override
  String get memoryWipeVoiceprintsDesc =>
      'Deletes every enrolled voiceprint — afterwards these voices can no longer be recognized.';

  @override
  String get memoryWipeDocumentsTitle => 'Wipe files (document index)';

  @override
  String get memoryWipeDocumentsDesc =>
      'Deletes the library\'s whole index (text and vectors). The original files on your device are not touched.';

  @override
  String get memoryWipeAllTitle => 'Wipe everything';

  @override
  String get memoryWipeAllDesc =>
      'Runs all four in order: faces → voiceprints → files → memory & graph.';

  @override
  String get memoryWipeAction => 'Wipe';

  @override
  String get memoryWipeConfirmAction => 'Confirm delete';

  @override
  String memoryWipeResult(int count) {
    return 'Deleted $count item(s).';
  }

  @override
  String get memoryResetPhrase => 'RESET ALL';

  @override
  String memoryResetConfirmLabel(String phrase) {
    return 'Type \"$phrase\" to confirm';
  }

  @override
  String get memoryResetAction => 'Reset all memories';

  @override
  String get memoryResetWorking => 'Clearing…';

  @override
  String get memoryResetMismatch => 'The phrase does not match word for word.';

  @override
  String memoryResetResult(int memories, int triples, int nodes) {
    return 'Deleted $memories memories, $triples graph facts, $nodes graph nodes.';
  }

  @override
  String memoryResetPartial(int memories, int triples, int nodes, int failed) {
    return 'Deleted $memories memories, $triples graph facts, $nodes graph nodes; $failed could not be deleted (you can try again).';
  }

  @override
  String get memoryResetCapped =>
      'The listing hit its limit — there may be memories that were not listed.';

  @override
  String get memoryResetEmpty => 'This brain had no memories to begin with.';

  @override
  String memoryResetFailed(String reason) {
    return 'Could not reset: $reason';
  }

  @override
  String get debugLanTitle => 'Debug surface (LAN · no auth)';

  @override
  String get debugLanWarning =>
      'When on, anyone on the same LAN can read and write this brain\'s memory and configuration. Turn it off when done.';

  @override
  String get debugLanSwitch => 'Expose the brain API to the LAN';

  @override
  String get debugLanStatusUnknown => 'Debug surface: reading…';

  @override
  String get debugLanStatusOff => 'Debug surface: off';

  @override
  String debugLanStatusListening(int port) {
    return 'Debug surface: listening on $port (no auth)';
  }

  @override
  String get debugLanStatusFailed =>
      'Debug surface: failed to start (see the device log)';

  @override
  String get debugLanStatusUnsupported =>
      'Debug surface: not supported by the installed build';

  @override
  String get debugLanShowAddresses => 'Show this device\'s addresses';

  @override
  String get debugLanRestart => 'Restart brain';

  @override
  String get debugLanRestartHint =>
      'Changes take effect after restarting the brain.';

  @override
  String get debugLanThisDevice => 'this device\'s IP';

  @override
  String get voiceprintTitle => 'Voiceprint';

  @override
  String get voiceprintDesc =>
      'Enroll your own voice so this brain can tell who is speaking. Voiceprint vectors live only in hippocampus and are matched only on this device.';

  @override
  String get voiceprintEnroll => 'Enroll voice';

  @override
  String get voiceprintEnrollStop => 'Stop and enroll';

  @override
  String get voiceprintIdentify => 'Who is this?';

  @override
  String get voiceprintIdentifyStop => 'Stop and identify';

  @override
  String get voiceprintRecording => 'Recording… (tap again to finish)';

  @override
  String get voiceprintWorking => 'Working…';

  @override
  String get voiceprintNeedIdentity =>
      'Create your account identity first, then enroll your voice';

  @override
  String voiceprintEnrollOk(String count, String dim) {
    return 'Enrolled · $count samples for this person ($dim dims)';
  }

  @override
  String voiceprintIsYou(String sim) {
    return 'It\'s you (similarity $sim, confirmed)';
  }

  @override
  String voiceprintOther(String person, String sim) {
    return 'Someone else: $person (similarity $sim, confirmed)';
  }

  @override
  String voiceprintCandidate(String person, String sim) {
    return 'Gray-zone candidate: $person (similarity $sim, needs confirmation)';
  }

  @override
  String get voiceprintNoMatch =>
      'No match — this voice may not be enrolled yet';

  @override
  String voiceprintFailed(String reason) {
    return 'Failed: $reason';
  }

  @override
  String get legacyImportTitle => 'Legacy data import';

  @override
  String get legacyImportDesc =>
      'Bring the old com.ibloc.debug package’s call records, recordings and voiceprints into this app.';

  @override
  String get legacyImportNoBundle => 'No migration bundle found';

  @override
  String legacyImportDetected(int records, int recordings, int voiceprints) {
    return 'Bundle found: $records call records · $recordings recordings · $voiceprints voiceprints';
  }

  @override
  String legacyImportBundleHint(String package, String version) {
    return 'Source: $package ($version)';
  }

  @override
  String get legacyImportAction => 'Import into this app';

  @override
  String get legacyImportActionDesc =>
      'Copies the bundle into this app’s private storage. The old package is only read, never modified.';

  @override
  String get legacyImportRunning => 'Importing…';

  @override
  String legacyImportDone(
    int records,
    int recordings,
    int voiceprints,
    String path,
  ) {
    return 'Imported $records records · $recordings recordings · $voiceprints voiceprints\nReport: $path';
  }

  @override
  String get legacyImportClose => 'Got it';

  @override
  String get legacyImportUnreadable => 'Cannot read the legacy package data';

  @override
  String get legacyImportRetry => 'Retry';

  @override
  String legacyImportFailed(String reason) {
    return 'Import failed: $reason';
  }

  @override
  String legacyImportArchived(int records, int recordings) {
    return 'Archived: $records records · $recordings recordings';
  }

  @override
  String legacyImportArchivePath(String path) {
    return 'Archive: $path';
  }

  @override
  String get legacyArchiveTitle => 'Legacy data';

  @override
  String get legacyArchiveEmpty => 'No legacy data imported yet';

  @override
  String legacyArchiveRecordLine(
    String time,
    String direction,
    String transcript,
    int recordings,
  ) {
    return '$time · $direction · $transcript · $recordings recordings';
  }

  @override
  String get legacyArchiveNoTranscript => '(no transcript)';

  @override
  String legacyArchiveFieldNumber(String number) {
    return 'Number: $number';
  }

  @override
  String legacyArchiveFieldTime(String time) {
    return 'Time: $time';
  }

  @override
  String legacyArchiveFieldDirection(String direction) {
    return 'Direction: $direction';
  }

  @override
  String legacyArchiveFieldStatus(String status) {
    return 'Status: $status';
  }

  @override
  String legacyArchiveFieldRecordings(int count) {
    return 'Recordings: $count';
  }

  @override
  String legacyArchiveFieldVerdict(String category, int score, String reason) {
    return 'Verdict: $category (risk $score) — $reason';
  }

  @override
  String get legacyArchiveVerdictPlaceholder =>
      'This verdict was a placeholder in the old package, not a real verdict.';

  @override
  String get legacyArchiveFieldTranscript => 'Transcript';

  @override
  String legacyImportArchiveDamaged(String reason) {
    return 'Archive is incomplete: $reason';
  }

  @override
  String get lanSharedTitle => 'LAN brain sharing';

  @override
  String get lanSharedDesc =>
      'Share your brain with whitelisted devices on the same network.';

  @override
  String get lanSharedEnable => 'Allow LAN sharing';

  @override
  String get lanSharedEnableHint =>
      'Off by default. When on, only whitelisted devices can use your brain.';

  @override
  String get lanSharedCurrent => 'Current network';

  @override
  String lanSharedCurrentWifi(String ssid) {
    return 'Wi-Fi: $ssid';
  }

  @override
  String lanSharedCurrentCidr(String cidr) {
    return 'Subnet: $cidr';
  }

  @override
  String lanSharedCurrentKind(String kind) {
    return 'Network type: $kind';
  }

  @override
  String get lanSharedIdentityUnknown =>
      'Current network unavailable (the system has not reported it yet)';

  @override
  String get lanSharedDegraded => 'Degraded';

  @override
  String get lanSharedNoSsid =>
      'Wi-Fi name unavailable => judging by subnet only';

  @override
  String get lanSharedNoCidr => 'Current subnet unavailable => sharing paused';

  @override
  String get lanSharedCellular => 'On cellular => LAN sharing does not apply';

  @override
  String get lanSharedPeers => 'Nearby brain devices';

  @override
  String get lanSharedNoPeers => 'No nearby brain devices found yet.';

  @override
  String get lanSharedAdd => 'Add to whitelist';

  @override
  String get lanSharedEntries => 'Whitelisted devices';

  @override
  String get lanSharedEmpty => 'No whitelisted devices yet.';

  @override
  String get lanSharedRemove => 'Remove';

  @override
  String lanSharedEntryDims(String dims) {
    return 'Requires: $dims';
  }

  @override
  String get lanPairTitle => 'LAN pairing';

  @override
  String get lanPairTitleHint =>
      'Start a pairing, enter a code, approve or refuse, check status, revoke.';

  @override
  String get lanPairProviderTitle => 'I provide (peers connect to me)';

  @override
  String get lanPairConsumerTitle => 'I consume (I connect to a peer)';

  @override
  String get lanPairAddress => 'This device address';

  @override
  String get lanPairBegin => 'Generate a pairing code';

  @override
  String get lanPairCodeHint =>
      'Give this code to the peer in person (out of band)';

  @override
  String get lanPairCode => 'Pairing code';

  @override
  String get lanPairClaims => 'Pending requests';

  @override
  String get lanPairNoPending => 'No pending requests';

  @override
  String get lanPairCapabilities => 'What to share';

  @override
  String get lanPairTierInference => 'Model inference';

  @override
  String get lanPairTierFiles => 'Model file distribution';

  @override
  String get lanPairTierMemory => 'Memory area';

  @override
  String get lanPairTierAgents => 'Per-agent';

  @override
  String get lanPairTierPending => 'Not available in this cut (blade 3)';

  @override
  String get lanPairMemoryReadOnly => 'Memory is read-only in v1';

  @override
  String get lanPairApprove => 'Approve';

  @override
  String get lanPairDeny => 'Refuse';

  @override
  String get lanPairGrants => 'Established pairings';

  @override
  String get lanPairEmptyGrants => 'No pairings yet';

  @override
  String get lanPairHost => 'Peer address';

  @override
  String get lanPairPort => 'Port';

  @override
  String get lanPairChoosePeer => 'Pick a peer';

  @override
  String get lanPairEnterCode => 'Enter pairing code';

  @override
  String get lanPairClaim => 'Connect';

  @override
  String get lanPairTickets => 'Connected peers';

  @override
  String get lanPairNoTickets => 'No connected peers yet';

  @override
  String get lanPairAudit => 'Audit log';

  @override
  String get lanPairNoAudit => 'No audit records yet';

  @override
  String lanPairClaimState(String state) {
    return 'Status: $state';
  }

  @override
  String get lanPairReserved => 'Not available in this release (reserved)';

  @override
  String get lanPairIdentityUnavailable =>
      'Current network identity unavailable';

  @override
  String get lanPairIdentityUnavailableHint =>
      'The Wi-Fi name cannot be read (Android 12 and below need the location permission) => peers whose whitelist entry requires the Wi-Fi name cannot connect; make the entry subnet-only instead.';

  @override
  String get layoutBrandName => 'Shadow';

  @override
  String get layoutBrandSubtitle => '影';

  @override
  String get neuronFailureInsufficientDiskSpace => 'Not enough disk space';

  @override
  String get neuronFailureNetwork => 'Network failure';

  @override
  String get neuronFailureVerification =>
      'Verification failed (sha256 mismatch)';

  @override
  String get neuronFailureSourceUnavailable => 'Download source unavailable';

  @override
  String get neuronFailureOther => 'Other failure';

  @override
  String get neuronRemovalDeleted => 'Removed';

  @override
  String get neuronRemovalNotInstalled =>
      'Was not installed (idempotent success)';

  @override
  String get neuronRemovalPartial => 'Only partially removed';

  @override
  String get neuronDownloadPickSource => 'Pick a download source';

  @override
  String get neuronDownloadSourceAuto => 'Automatic (fall back by priority)';

  @override
  String get neuronDownloadSourceUnreachable =>
      'This source is unreachable right now';

  @override
  String get neuronUnavailableTitle =>
      'Models that cannot be downloaded / used right now (neuron says why)';

  @override
  String get neuronUnavailableUnsupported => 'Explicitly unsupported by neuron';

  @override
  String get neuronUnavailableRuntimeOnly =>
      'Supported, but there is no one-click download';

  @override
  String get neuronUnavailableUnknown => 'neuron gave no reason';

  @override
  String get neuronCategoryLocalReady => 'Local (ready)';

  @override
  String get neuronCategoryLocalDownloadable => 'Local (downloadable)';

  @override
  String get neuronCategoryRuntimeOnly =>
      'Supported, but there is no one-click download';

  @override
  String get neuronCategoryCloudOnly => 'Cloud API only (no open weights)';

  @override
  String get neuronCategoryHardwareInsufficient =>
      'Hardware insufficient (does not fit this machine)';

  @override
  String get neuronCategoryArchitectureUnsupported =>
      'Architecture unsupported';

  @override
  String get neuronTypeFaceUnavailable =>
      'The model-type face could not be read — the groups below fall back to the old engine grouping for now (download and removal still work).';

  @override
  String get neuronTypeUnknownGroup => 'neuron gave no type';

  @override
  String get proactiveTitle => 'Proactive update';

  @override
  String proactiveNotificationText(String label, String body) {
    return '$label: $body';
  }

  @override
  String get chatTimelineTitle => 'Chat history';

  @override
  String get chatTimelineEmptyTitle => 'No chat history yet';

  @override
  String get chatTimelineEmptyHint =>
      'Say the first thing — the history stays right here';

  @override
  String get chatTimelineNoHistory => 'Nothing older';

  @override
  String chatTimelineLoadFailed(String error) {
    return 'History could not be loaded: $error';
  }

  @override
  String get chatTimelineRetry => 'Retry';

  @override
  String get chatTimelineJumpToLatest => 'Jump to latest';

  @override
  String get chatTimelineLoadingOlder => 'Loading older messages…';

  @override
  String get chatTimelineRecallUnavailable =>
      'This one cannot answer yet: history search is not connected';

  @override
  String get chatTimelineRecallUnavailableHint =>
      'Scroll up for now, or wait for the interface';

  @override
  String get chatTimelineRecallHitsTitle => 'Cited these';

  @override
  String get chatTimelineCitedByRecall => 'Cited by search';

  @override
  String get chatTimelineSelectionMode => 'Select';

  @override
  String chatTimelineSelectionCount(int count) {
    return '$count selected';
  }

  @override
  String get chatTimelineCopySelectionJson => 'Copy as chat history JSON';

  @override
  String get chatTimelineExitSelection => 'Exit selection';

  @override
  String get chatTimelineAskHint =>
      'Looking for something from before? Just ask below — e.g. \"what did we talk about yesterday\"';

  @override
  String get chatTimelineRecallNoMatch => 'Nothing related found';

  @override
  String get chatTimelineRecallDegraded =>
      'Some search sources are not connected — results may be incomplete';

  @override
  String get chatTimelineNotLoadedYet =>
      'That one is not loaded yet — scroll up';

  @override
  String get chatTimelineRecallNoHistory => 'No chat history yet';

  @override
  String get chatTimelineRecallPending => 'Searching history…';
}

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_zh.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('zh'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In en, this message translates to:
  /// **'Shadow'**
  String get appTitle;

  /// No description provided for @surfaceOntology.
  ///
  /// In en, this message translates to:
  /// **'Ontology'**
  String get surfaceOntology;

  /// No description provided for @ontologyTitle.
  ///
  /// In en, this message translates to:
  /// **'Ontology'**
  String get ontologyTitle;

  /// No description provided for @ontologySubtitle.
  ///
  /// In en, this message translates to:
  /// **'An ontology is a template package: skeleton + a mapping per table + the glossary. The scenario lives in the package — change the data, not the code.'**
  String get ontologySubtitle;

  /// No description provided for @ontologyTenant.
  ///
  /// In en, this message translates to:
  /// **'Tenant'**
  String get ontologyTenant;

  /// No description provided for @ontologyTemplateId.
  ///
  /// In en, this message translates to:
  /// **'Ontology id'**
  String get ontologyTemplateId;

  /// No description provided for @ontologyVersion.
  ///
  /// In en, this message translates to:
  /// **'Version'**
  String get ontologyVersion;

  /// No description provided for @ontologySave.
  ///
  /// In en, this message translates to:
  /// **'Save ontology'**
  String get ontologySave;

  /// No description provided for @ontologyDryRun.
  ///
  /// In en, this message translates to:
  /// **'Dry run (writes nothing)'**
  String get ontologyDryRun;

  /// No description provided for @ontologyInferFromTable.
  ///
  /// In en, this message translates to:
  /// **'Infer from the table (LLM, fills the form)'**
  String get ontologyInferFromTable;

  /// No description provided for @ontologyPickFile.
  ///
  /// In en, this message translates to:
  /// **'Pick a table file (xlsx / xls / csv)'**
  String get ontologyPickFile;

  /// No description provided for @ontologyDirectIngest.
  ///
  /// In en, this message translates to:
  /// **'Ingest directly (agent-inferred, no package)'**
  String get ontologyDirectIngest;

  /// No description provided for @ontologyDirectConfirm.
  ///
  /// In en, this message translates to:
  /// **'Confirm direct ingest? This writes real facts'**
  String get ontologyDirectConfirm;

  /// No description provided for @ontologyDirectHint.
  ///
  /// In en, this message translates to:
  /// **'Direct ingest needs no template package: the mapping is still inferred by the agent (never guessed from column names), and the ledger is visible afterwards.'**
  String get ontologyDirectHint;

  /// No description provided for @ontologyDirectReport.
  ///
  /// In en, this message translates to:
  /// **'Direct ingest report (no template package)'**
  String get ontologyDirectReport;

  /// No description provided for @ontologyDirectMapping.
  ///
  /// In en, this message translates to:
  /// **'Mapping used (inferred by the agent)'**
  String get ontologyDirectMapping;

  /// No description provided for @ontologyDirectMappingLine.
  ///
  /// In en, this message translates to:
  /// **'{table} → {cls} ({keyColumn}: {key})'**
  String ontologyDirectMappingLine(
    Object cls,
    Object key,
    Object keyColumn,
    Object table,
  );

  /// No description provided for @ontologyRefresh.
  ///
  /// In en, this message translates to:
  /// **'Refresh list'**
  String get ontologyRefresh;

  /// No description provided for @ontologyClasses.
  ///
  /// In en, this message translates to:
  /// **'Classes'**
  String get ontologyClasses;

  /// No description provided for @ontologyRelationTypes.
  ///
  /// In en, this message translates to:
  /// **'Relation types'**
  String get ontologyRelationTypes;

  /// No description provided for @ontologyAttributeTypes.
  ///
  /// In en, this message translates to:
  /// **'Attribute types'**
  String get ontologyAttributeTypes;

  /// No description provided for @ontologyTables.
  ///
  /// In en, this message translates to:
  /// **'Table mappings'**
  String get ontologyTables;

  /// No description provided for @ontologyGlossary.
  ///
  /// In en, this message translates to:
  /// **'Glossary'**
  String get ontologyGlossary;

  /// No description provided for @ontologyTableName.
  ///
  /// In en, this message translates to:
  /// **'Table name'**
  String get ontologyTableName;

  /// No description provided for @ontologyClassName.
  ///
  /// In en, this message translates to:
  /// **'Class'**
  String get ontologyClassName;

  /// No description provided for @ontologyKeyColumn.
  ///
  /// In en, this message translates to:
  /// **'Key column'**
  String get ontologyKeyColumn;

  /// No description provided for @ontologyAttributesHint.
  ///
  /// In en, this message translates to:
  /// **'Attribute columns: one per line, \"column=attribute\"'**
  String get ontologyAttributesHint;

  /// No description provided for @ontologyRelationsHint.
  ///
  /// In en, this message translates to:
  /// **'Relation columns: one per line, \"column=relation=targetClass\"'**
  String get ontologyRelationsHint;

  /// No description provided for @ontologySampleHint.
  ///
  /// In en, this message translates to:
  /// **'Sample (first line = headers) — the dry run needs it'**
  String get ontologySampleHint;

  /// No description provided for @ontologyGlossaryKey.
  ///
  /// In en, this message translates to:
  /// **'Term'**
  String get ontologyGlossaryKey;

  /// No description provided for @ontologyGlossaryValue.
  ///
  /// In en, this message translates to:
  /// **'Glossary'**
  String get ontologyGlossaryValue;

  /// No description provided for @ontologyList.
  ///
  /// In en, this message translates to:
  /// **'Ontologies'**
  String get ontologyList;

  /// No description provided for @ontologyEmpty.
  ///
  /// In en, this message translates to:
  /// **'No ontology yet — create one above.'**
  String get ontologyEmpty;

  /// No description provided for @ontologyDryRunReport.
  ///
  /// In en, this message translates to:
  /// **'Dry run report'**
  String get ontologyDryRunReport;

  /// No description provided for @ontologyWouldAdd.
  ///
  /// In en, this message translates to:
  /// **'would add'**
  String get ontologyWouldAdd;

  /// No description provided for @ontologyWouldSkip.
  ///
  /// In en, this message translates to:
  /// **'would skip (duplicate)'**
  String get ontologyWouldSkip;

  /// No description provided for @ontologyWouldOutrank.
  ///
  /// In en, this message translates to:
  /// **'would be outranked'**
  String get ontologyWouldOutrank;

  /// No description provided for @ontologyUnresolved.
  ///
  /// In en, this message translates to:
  /// **'relations landing on no entity'**
  String get ontologyUnresolved;

  /// No description provided for @ontologyIngest.
  ///
  /// In en, this message translates to:
  /// **'Ingest (writes facts)'**
  String get ontologyIngest;

  /// No description provided for @ontologyIngestConfirm.
  ///
  /// In en, this message translates to:
  /// **'Confirm ingest? This writes real facts'**
  String get ontologyIngestConfirm;

  /// No description provided for @ontologyIngestReport.
  ///
  /// In en, this message translates to:
  /// **'Ingest report'**
  String get ontologyIngestReport;

  /// No description provided for @ontologyAdded.
  ///
  /// In en, this message translates to:
  /// **'added'**
  String get ontologyAdded;

  /// No description provided for @ontologyDuplicates.
  ///
  /// In en, this message translates to:
  /// **'skipped (duplicate)'**
  String get ontologyDuplicates;

  /// No description provided for @ontologyOutranked.
  ///
  /// In en, this message translates to:
  /// **'outranked'**
  String get ontologyOutranked;

  /// No description provided for @ontologyEntities.
  ///
  /// In en, this message translates to:
  /// **'entities'**
  String get ontologyEntities;

  /// No description provided for @ontologyTriples.
  ///
  /// In en, this message translates to:
  /// **'triples'**
  String get ontologyTriples;

  /// No description provided for @modelsLocal.
  ///
  /// In en, this message translates to:
  /// **'Local models'**
  String get modelsLocal;

  /// No description provided for @modelsDownloading.
  ///
  /// In en, this message translates to:
  /// **'Downloading'**
  String get modelsDownloading;

  /// No description provided for @modelsDownloaded.
  ///
  /// In en, this message translates to:
  /// **'Downloaded'**
  String get modelsDownloaded;

  /// No description provided for @modelsBuiltinSection.
  ///
  /// In en, this message translates to:
  /// **'Built-in'**
  String get modelsBuiltinSection;

  /// No description provided for @modelsBuiltinBadge.
  ///
  /// In en, this message translates to:
  /// **'Built-in'**
  String get modelsBuiltinBadge;

  /// No description provided for @modelsBuiltinCurrent.
  ///
  /// In en, this message translates to:
  /// **'In use'**
  String get modelsBuiltinCurrent;

  /// No description provided for @modelsBuiltinFallback.
  ///
  /// In en, this message translates to:
  /// **'Fallback'**
  String get modelsBuiltinFallback;

  /// No description provided for @modelsBuiltinInstalled.
  ///
  /// In en, this message translates to:
  /// **'Bundled and installed'**
  String get modelsBuiltinInstalled;

  /// No description provided for @modelsBuiltinNotEnabled.
  ///
  /// In en, this message translates to:
  /// **'Bundled, not enabled'**
  String get modelsBuiltinNotEnabled;

  /// No description provided for @modelsBuiltinDeleteHint.
  ///
  /// In en, this message translates to:
  /// **'Built-in models ship with the app and cannot be deleted.'**
  String get modelsBuiltinDeleteHint;

  /// No description provided for @modelsSetAsCurrent.
  ///
  /// In en, this message translates to:
  /// **'Set as current'**
  String get modelsSetAsCurrent;

  /// No description provided for @modelsSetAsCurrentDone.
  ///
  /// In en, this message translates to:
  /// **'\"{model}\" is now the current implementation for this capability (the built-in stays as fallback).'**
  String modelsSetAsCurrentDone(String model);

  /// No description provided for @modelsCurrentTag.
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get modelsCurrentTag;

  /// No description provided for @modelsLocalEmptyHint.
  ///
  /// In en, this message translates to:
  /// **'Use the download button to pick a model from the supported catalog.'**
  String get modelsLocalEmptyHint;

  /// No description provided for @modelBenchmark.
  ///
  /// In en, this message translates to:
  /// **'On-device model benchmark'**
  String get modelBenchmark;

  /// No description provided for @modelBenchmarkRun.
  ///
  /// In en, this message translates to:
  /// **'Run benchmark'**
  String get modelBenchmarkRun;

  /// No description provided for @modelBenchmarkRunning.
  ///
  /// In en, this message translates to:
  /// **'Benchmarking…'**
  String get modelBenchmarkRunning;

  /// No description provided for @modelBenchmarkNoModels.
  ///
  /// In en, this message translates to:
  /// **'No model on this device to evaluate'**
  String get modelBenchmarkNoModels;

  /// No description provided for @modelBenchmarkSaved.
  ///
  /// In en, this message translates to:
  /// **'Profile saved to {path}'**
  String modelBenchmarkSaved(Object path);

  /// No description provided for @settings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get settings;

  /// No description provided for @askSomething.
  ///
  /// In en, this message translates to:
  /// **'Ask something...'**
  String get askSomething;

  /// No description provided for @initializing.
  ///
  /// In en, this message translates to:
  /// **'Initializing...'**
  String get initializing;

  /// No description provided for @resetEngine.
  ///
  /// In en, this message translates to:
  /// **'Reset Engine'**
  String get resetEngine;

  /// No description provided for @theme.
  ///
  /// In en, this message translates to:
  /// **'Theme'**
  String get theme;

  /// No description provided for @accessibilityControl.
  ///
  /// In en, this message translates to:
  /// **'Accessibility Control'**
  String get accessibilityControl;

  /// No description provided for @accessibilityOn.
  ///
  /// In en, this message translates to:
  /// **'Enabled. You can control device tap/swipe.'**
  String get accessibilityOn;

  /// No description provided for @accessibilityOff.
  ///
  /// In en, this message translates to:
  /// **'Disabled. Tap to open settings.'**
  String get accessibilityOff;

  /// No description provided for @searchModels.
  ///
  /// In en, this message translates to:
  /// **'Search models...'**
  String get searchModels;

  /// No description provided for @filterAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get filterAll;

  /// No description provided for @local.
  ///
  /// In en, this message translates to:
  /// **'Local'**
  String get local;

  /// No description provided for @cloud.
  ///
  /// In en, this message translates to:
  /// **'Cloud'**
  String get cloud;

  /// No description provided for @loaded.
  ///
  /// In en, this message translates to:
  /// **'Loaded'**
  String get loaded;

  /// No description provided for @modelSettings.
  ///
  /// In en, this message translates to:
  /// **'Model Settings'**
  String get modelSettings;

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @messageActionCopy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get messageActionCopy;

  /// No description provided for @messageActionCopyJson.
  ///
  /// In en, this message translates to:
  /// **'Copy as JSON'**
  String get messageActionCopyJson;

  /// No description provided for @messageActionCopyConversationJson.
  ///
  /// In en, this message translates to:
  /// **'Copy chat history as JSON'**
  String get messageActionCopyConversationJson;

  /// No description provided for @messageDebugJsonCopiedToast.
  ///
  /// In en, this message translates to:
  /// **'Chat JSON copied to clipboard'**
  String get messageDebugJsonCopiedToast;

  /// No description provided for @messageActionRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get messageActionRetry;

  /// No description provided for @messageActionUndo.
  ///
  /// In en, this message translates to:
  /// **'Undo'**
  String get messageActionUndo;

  /// No description provided for @chatStopGenerating.
  ///
  /// In en, this message translates to:
  /// **'Stop generating'**
  String get chatStopGenerating;

  /// No description provided for @chatCancelling.
  ///
  /// In en, this message translates to:
  /// **'Stopping…'**
  String get chatCancelling;

  /// No description provided for @chatStopped.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get chatStopped;

  /// No description provided for @chatStoppedHint.
  ///
  /// In en, this message translates to:
  /// **'You stopped this turn; the half reply is kept here. It still counts as part of this chat (the model sees it next turn).'**
  String get chatStoppedHint;

  /// No description provided for @chatQueued.
  ///
  /// In en, this message translates to:
  /// **'Queued'**
  String get chatQueued;

  /// No description provided for @chatSendNow.
  ///
  /// In en, this message translates to:
  /// **'Send now'**
  String get chatSendNow;

  /// No description provided for @chatRemoveFromQueue.
  ///
  /// In en, this message translates to:
  /// **'Remove from queue'**
  String get chatRemoveFromQueue;

  /// No description provided for @chatSendModeLabel.
  ///
  /// In en, this message translates to:
  /// **'While a turn is running, a new message'**
  String get chatSendModeLabel;

  /// No description provided for @chatSendModeQueue.
  ///
  /// In en, this message translates to:
  /// **'Queue'**
  String get chatSendModeQueue;

  /// No description provided for @chatSendModeQueueHint.
  ///
  /// In en, this message translates to:
  /// **'Queue the new message until this turn finishes (nothing is lost).'**
  String get chatSendModeQueueHint;

  /// No description provided for @chatSendModeInterrupt.
  ///
  /// In en, this message translates to:
  /// **'Interrupt'**
  String get chatSendModeInterrupt;

  /// No description provided for @chatSendModeInterruptHint.
  ///
  /// In en, this message translates to:
  /// **'Cut off the current turn and send this one right away (the cut-off turn still counts as part of this chat).'**
  String get chatSendModeInterruptHint;

  /// No description provided for @messageActionQuote.
  ///
  /// In en, this message translates to:
  /// **'Quote'**
  String get messageActionQuote;

  /// No description provided for @chatQuoteMarker.
  ///
  /// In en, this message translates to:
  /// **'Quote: '**
  String get chatQuoteMarker;

  /// No description provided for @chatQuoteFromUser.
  ///
  /// In en, this message translates to:
  /// **'Your message'**
  String get chatQuoteFromUser;

  /// No description provided for @chatQuoteFromAssistant.
  ///
  /// In en, this message translates to:
  /// **'Assistant reply'**
  String get chatQuoteFromAssistant;

  /// No description provided for @chatQuoteDismiss.
  ///
  /// In en, this message translates to:
  /// **'Remove quote'**
  String get chatQuoteDismiss;

  /// No description provided for @messageCopiedToast.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get messageCopiedToast;

  /// No description provided for @messageTokenStatsSummary.
  ///
  /// In en, this message translates to:
  /// **'{tokens} tokens · {speed} tok/s'**
  String messageTokenStatsSummary(int tokens, String speed);

  /// No description provided for @apply.
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get apply;

  /// No description provided for @noModels.
  ///
  /// In en, this message translates to:
  /// **'No Models'**
  String get noModels;

  /// No description provided for @cloudModel.
  ///
  /// In en, this message translates to:
  /// **'Cloud Model'**
  String get cloudModel;

  /// No description provided for @endpoint.
  ///
  /// In en, this message translates to:
  /// **'Endpoint'**
  String get endpoint;

  /// No description provided for @model.
  ///
  /// In en, this message translates to:
  /// **'Model'**
  String get model;

  /// No description provided for @apiKey.
  ///
  /// In en, this message translates to:
  /// **'API Key'**
  String get apiKey;

  /// No description provided for @save.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get save;

  /// No description provided for @provider.
  ///
  /// In en, this message translates to:
  /// **'Provider'**
  String get provider;

  /// No description provided for @errorGeneric.
  ///
  /// In en, this message translates to:
  /// **'Error: {detail}'**
  String errorGeneric(String detail);

  /// No description provided for @chatBrainStarting.
  ///
  /// In en, this message translates to:
  /// **'The brain is starting — give it a few seconds…'**
  String get chatBrainStarting;

  /// No description provided for @chatBrainNotReady.
  ///
  /// In en, this message translates to:
  /// **'The brain isn\'t ready yet (it may still be starting, or it was stopped manually) — wait a few seconds and try again.'**
  String get chatBrainNotReady;

  /// No description provided for @chatBrainRoutingFailed.
  ///
  /// In en, this message translates to:
  /// **'The brain is up, but the cloud model you picked isn\'t registered — sending a message will fail.'**
  String get chatBrainRoutingFailed;

  /// No description provided for @chatBrainRoutingFailedWithReason.
  ///
  /// In en, this message translates to:
  /// **'The brain is up, but the cloud model you picked isn\'t registered — sending a message will fail ({reason}).'**
  String chatBrainRoutingFailedWithReason(Object reason);

  /// The chat could not be created (the brain side failed) — the reason comes from {reason}
  ///
  /// In en, this message translates to:
  /// **'The chat could not be created (the brain side failed): {reason}'**
  String chatSessionCreateFailed(String reason);

  /// No description provided for @chatNoModelGoDownload.
  ///
  /// In en, this message translates to:
  /// **'Download a model'**
  String get chatNoModelGoDownload;

  /// No description provided for @videoTapToPlay.
  ///
  /// In en, this message translates to:
  /// **'Tap to play video'**
  String get videoTapToPlay;

  /// No description provided for @previewFileMissing.
  ///
  /// In en, this message translates to:
  /// **'The file is gone (cache cleared or device changed)'**
  String get previewFileMissing;

  /// No description provided for @previewNoSource.
  ///
  /// In en, this message translates to:
  /// **'Nothing to preview'**
  String get previewNoSource;

  /// No description provided for @mobileNetworkDetected.
  ///
  /// In en, this message translates to:
  /// **'Mobile Network Detected'**
  String get mobileNetworkDetected;

  /// No description provided for @waitForWifi.
  ///
  /// In en, this message translates to:
  /// **'Wait for WiFi'**
  String get waitForWifi;

  /// No description provided for @downloadNow.
  ///
  /// In en, this message translates to:
  /// **'Download Now'**
  String get downloadNow;

  /// No description provided for @gallery.
  ///
  /// In en, this message translates to:
  /// **'Gallery'**
  String get gallery;

  /// No description provided for @camera.
  ///
  /// In en, this message translates to:
  /// **'Camera'**
  String get camera;

  /// No description provided for @file.
  ///
  /// In en, this message translates to:
  /// **'File'**
  String get file;

  /// No description provided for @voiceMode.
  ///
  /// In en, this message translates to:
  /// **'Chat Mode'**
  String get voiceMode;

  /// No description provided for @a2uiReady.
  ///
  /// In en, this message translates to:
  /// **'A2UI Ready'**
  String get a2uiReady;

  /// No description provided for @askMeAnything.
  ///
  /// In en, this message translates to:
  /// **'Ask me anything and I will generate UI for you'**
  String get askMeAnything;

  /// No description provided for @connectedToShadowA2AServer.
  ///
  /// In en, this message translates to:
  /// **'Connected to Shadow A2A Server'**
  String get connectedToShadowA2AServer;

  /// No description provided for @connectingToShadow.
  ///
  /// In en, this message translates to:
  /// **'Connecting to Shadow...'**
  String get connectingToShadow;

  /// No description provided for @connectionError.
  ///
  /// In en, this message translates to:
  /// **'Connection error'**
  String get connectionError;

  /// No description provided for @disconnected.
  ///
  /// In en, this message translates to:
  /// **'Disconnected'**
  String get disconnected;

  /// No description provided for @connecting.
  ///
  /// In en, this message translates to:
  /// **'Connecting...'**
  String get connecting;

  /// No description provided for @disconnect.
  ///
  /// In en, this message translates to:
  /// **'Disconnect'**
  String get disconnect;

  /// No description provided for @holdToRecord.
  ///
  /// In en, this message translates to:
  /// **'Hold to record'**
  String get holdToRecord;

  /// No description provided for @recording.
  ///
  /// In en, this message translates to:
  /// **'Recording...'**
  String get recording;

  /// No description provided for @tapToTypeHoldToTalk.
  ///
  /// In en, this message translates to:
  /// **'Tap to type · Hold to talk'**
  String get tapToTypeHoldToTalk;

  /// No description provided for @releaseToSend.
  ///
  /// In en, this message translates to:
  /// **'Release to send'**
  String get releaseToSend;

  /// No description provided for @releaseToCancel.
  ///
  /// In en, this message translates to:
  /// **'Release to cancel'**
  String get releaseToCancel;

  /// No description provided for @releaseToCamera.
  ///
  /// In en, this message translates to:
  /// **'Release to open camera'**
  String get releaseToCamera;

  /// No description provided for @photoOrVideo.
  ///
  /// In en, this message translates to:
  /// **'Tap: photo · Hold: video'**
  String get photoOrVideo;

  /// No description provided for @longConversation.
  ///
  /// In en, this message translates to:
  /// **'Long chat'**
  String get longConversation;

  /// No description provided for @longConversationEnd.
  ///
  /// In en, this message translates to:
  /// **'End long chat'**
  String get longConversationEnd;

  /// No description provided for @longConversationTapToTalk.
  ///
  /// In en, this message translates to:
  /// **'Tap to talk, tap again to send'**
  String get longConversationTapToTalk;

  /// No description provided for @longConversationRecording.
  ///
  /// In en, this message translates to:
  /// **'Recording...'**
  String get longConversationRecording;

  /// No description provided for @longConversationTranscribing.
  ///
  /// In en, this message translates to:
  /// **'Transcribing...'**
  String get longConversationTranscribing;

  /// No description provided for @longConversationThinking.
  ///
  /// In en, this message translates to:
  /// **'Thinking...'**
  String get longConversationThinking;

  /// No description provided for @longConversationHeard.
  ///
  /// In en, this message translates to:
  /// **'Listening to you...'**
  String get longConversationHeard;

  /// No description provided for @longConversationVideo.
  ///
  /// In en, this message translates to:
  /// **'Video chat'**
  String get longConversationVideo;

  /// No description provided for @companionMode.
  ///
  /// In en, this message translates to:
  /// **'Companion mode'**
  String get companionMode;

  /// No description provided for @companionModeEnd.
  ///
  /// In en, this message translates to:
  /// **'End companion mode'**
  String get companionModeEnd;

  /// No description provided for @companionModeIdle.
  ///
  /// In en, this message translates to:
  /// **'I am listening - speak, and I will reply'**
  String get companionModeIdle;

  /// No description provided for @companionModePaused.
  ///
  /// In en, this message translates to:
  /// **'Listening paused - tap the mic to resume'**
  String get companionModePaused;

  /// No description provided for @companionModeStarting.
  ///
  /// In en, this message translates to:
  /// **'Opening the microphone...'**
  String get companionModeStarting;

  /// No description provided for @companionModeBusy.
  ///
  /// In en, this message translates to:
  /// **'Working on it...'**
  String get companionModeBusy;

  /// No description provided for @companionModePause.
  ///
  /// In en, this message translates to:
  /// **'Pause listening'**
  String get companionModePause;

  /// No description provided for @companionModeResume.
  ///
  /// In en, this message translates to:
  /// **'Resume listening'**
  String get companionModeResume;

  /// No description provided for @companionModeTurns.
  ///
  /// In en, this message translates to:
  /// **'Turn {count}'**
  String companionModeTurns(int count);

  /// No description provided for @companionModeMicStartFailed.
  ///
  /// In en, this message translates to:
  /// **'The microphone did not start (permission? device in use?)'**
  String get companionModeMicStartFailed;

  /// No description provided for @companionModeMicResumeFailed.
  ///
  /// In en, this message translates to:
  /// **'The microphone did not reopen (permission? device in use?)'**
  String get companionModeMicResumeFailed;

  /// No description provided for @companionModeVadFailed.
  ///
  /// In en, this message translates to:
  /// **'The VAD surface is not reachable: {reason}'**
  String companionModeVadFailed(String reason);

  /// No description provided for @companionModeVadDownloading.
  ///
  /// In en, this message translates to:
  /// **'Downloading the voice activity detection model (1.7 MB)...'**
  String get companionModeVadDownloading;

  /// No description provided for @companionModeVadModelMissing.
  ///
  /// In en, this message translates to:
  /// **'This brain has no voice activity detection model yet - download it under Capabilities > Models'**
  String get companionModeVadModelMissing;

  /// No description provided for @companionModeVadUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Cannot reach the brain\'s voice activity detection service - is the brain up yet?'**
  String get companionModeVadUnavailable;

  /// No description provided for @companionModeUtteranceFailed.
  ///
  /// In en, this message translates to:
  /// **'That turn did not go through (transcription failed? no reply?)'**
  String get companionModeUtteranceFailed;

  /// No description provided for @companionModeAudioStalled.
  ///
  /// In en, this message translates to:
  /// **'The microphone is open but no audio data is arriving - your speech is not being heard'**
  String get companionModeAudioStalled;

  /// No description provided for @companionModeBrainFailed.
  ///
  /// In en, this message translates to:
  /// **'The brain failed to start - companion mode cannot reach it ({reason})'**
  String companionModeBrainFailed(String reason);

  /// No description provided for @companionModeBrainStopped.
  ///
  /// In en, this message translates to:
  /// **'The brain was stopped - start it again so companion mode can reach it'**
  String get companionModeBrainStopped;

  /// No description provided for @companionModeCameraReleaseFailed.
  ///
  /// In en, this message translates to:
  /// **'The camera could not be released - it may still be held ({reason})'**
  String companionModeCameraReleaseFailed(String reason);

  /// No description provided for @companionModeExitFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not exit companion mode cleanly ({reason})'**
  String companionModeExitFailed(String reason);

  /// No description provided for @micPermissionDenied.
  ///
  /// In en, this message translates to:
  /// **'Microphone permission denied'**
  String get micPermissionDenied;

  /// No description provided for @takePhoto.
  ///
  /// In en, this message translates to:
  /// **'Take photo'**
  String get takePhoto;

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get retry;

  /// No description provided for @manage.
  ///
  /// In en, this message translates to:
  /// **'Manage'**
  String get manage;

  /// No description provided for @providers.
  ///
  /// In en, this message translates to:
  /// **'Providers'**
  String get providers;

  /// No description provided for @skills.
  ///
  /// In en, this message translates to:
  /// **'Skills'**
  String get skills;

  /// No description provided for @agents.
  ///
  /// In en, this message translates to:
  /// **'Agents'**
  String get agents;

  /// No description provided for @memory.
  ///
  /// In en, this message translates to:
  /// **'Memory'**
  String get memory;

  /// No description provided for @mcp.
  ///
  /// In en, this message translates to:
  /// **'MCP'**
  String get mcp;

  /// No description provided for @tasks.
  ///
  /// In en, this message translates to:
  /// **'Tasks'**
  String get tasks;

  /// No description provided for @healthy.
  ///
  /// In en, this message translates to:
  /// **'Healthy'**
  String get healthy;

  /// No description provided for @offline.
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get offline;

  /// No description provided for @checking.
  ///
  /// In en, this message translates to:
  /// **'Checking...'**
  String get checking;

  /// No description provided for @unhealthy.
  ///
  /// In en, this message translates to:
  /// **'Unhealthy'**
  String get unhealthy;

  /// No description provided for @unknown.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get unknown;

  /// No description provided for @custom.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get custom;

  /// No description provided for @a2ui.
  ///
  /// In en, this message translates to:
  /// **'A2UI'**
  String get a2ui;

  /// No description provided for @removeAttachment.
  ///
  /// In en, this message translates to:
  /// **'Remove attachment'**
  String get removeAttachment;

  /// No description provided for @dimensionUser.
  ///
  /// In en, this message translates to:
  /// **'User'**
  String get dimensionUser;

  /// No description provided for @dimensionAgent.
  ///
  /// In en, this message translates to:
  /// **'Agent'**
  String get dimensionAgent;

  /// No description provided for @dimensionSession.
  ///
  /// In en, this message translates to:
  /// **'Chat history'**
  String get dimensionSession;

  /// No description provided for @score.
  ///
  /// In en, this message translates to:
  /// **'Score: {value}'**
  String score(String value);

  /// No description provided for @toDo.
  ///
  /// In en, this message translates to:
  /// **'To Do'**
  String get toDo;

  /// No description provided for @inProgress.
  ///
  /// In en, this message translates to:
  /// **'In Progress'**
  String get inProgress;

  /// No description provided for @done.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get done;

  /// No description provided for @welcomeMessage.
  ///
  /// In en, this message translates to:
  /// **'Hello! I can hear your voice.'**
  String get welcomeMessage;

  /// No description provided for @tellMeStory.
  ///
  /// In en, this message translates to:
  /// **'Tell me a story'**
  String get tellMeStory;

  /// No description provided for @whatCanYouHelp.
  ///
  /// In en, this message translates to:
  /// **'What can you help me with?'**
  String get whatCanYouHelp;

  /// No description provided for @howAudioWorks.
  ///
  /// In en, this message translates to:
  /// **'How does audio input work?'**
  String get howAudioWorks;

  /// No description provided for @ttsEngine.
  ///
  /// In en, this message translates to:
  /// **'Voice Engine'**
  String get ttsEngine;

  /// No description provided for @ttsEngineBrain.
  ///
  /// In en, this message translates to:
  /// **'Brain (follows the default model)'**
  String get ttsEngineBrain;

  /// No description provided for @ttsSpeakFailed.
  ///
  /// In en, this message translates to:
  /// **'Speech did not play: {reason}'**
  String ttsSpeakFailed(Object reason);

  /// No description provided for @ttsDowngraded.
  ///
  /// In en, this message translates to:
  /// **'The configured speech model cannot run on this device; fell back to the system voice: {reason}'**
  String ttsDowngraded(Object reason);

  /// No description provided for @modelMemoryBlockedLabel.
  ///
  /// In en, this message translates to:
  /// **'Exceeds device memory'**
  String get modelMemoryBlockedLabel;

  /// No description provided for @ttsSkipped.
  ///
  /// In en, this message translates to:
  /// **'Read-aloud skipped: {reason}'**
  String ttsSkipped(Object reason);

  /// No description provided for @ttsSkippedNotice.
  ///
  /// In en, this message translates to:
  /// **'Read-aloud skipped ({reason})'**
  String ttsSkippedNotice(Object reason);

  /// No description provided for @voiceNoticeOpenSettings.
  ///
  /// In en, this message translates to:
  /// **'Voice settings'**
  String get voiceNoticeOpenSettings;

  /// No description provided for @voiceNoticePickTtsModel.
  ///
  /// In en, this message translates to:
  /// **'Pick a speech model'**
  String get voiceNoticePickTtsModel;

  /// No description provided for @ttsSpeakAnyway.
  ///
  /// In en, this message translates to:
  /// **'Read aloud anyway'**
  String get ttsSpeakAnyway;

  /// No description provided for @asrFailed.
  ///
  /// In en, this message translates to:
  /// **'Voice input failed: {reason}'**
  String asrFailed(Object reason);

  /// No description provided for @asrAddCloudProvider.
  ///
  /// In en, this message translates to:
  /// **'Add a cloud provider'**
  String get asrAddCloudProvider;

  /// No description provided for @asrDownloadLocalModel.
  ///
  /// In en, this message translates to:
  /// **'Download a local model'**
  String get asrDownloadLocalModel;

  /// No description provided for @asrPickVoiceModel.
  ///
  /// In en, this message translates to:
  /// **'Pick a speech-recognition model'**
  String get asrPickVoiceModel;

  /// No description provided for @asrTierNotSet.
  ///
  /// In en, this message translates to:
  /// **'This brain has no speech-recognition tier set yet — add a provider or download a local model first, then point the tier at it'**
  String get asrTierNotSet;

  /// No description provided for @ttsEngineAndroid.
  ///
  /// In en, this message translates to:
  /// **'Android Built-in'**
  String get ttsEngineAndroid;

  /// No description provided for @ttsEngineExternal.
  ///
  /// In en, this message translates to:
  /// **'External Service'**
  String get ttsEngineExternal;

  /// No description provided for @ttsStatus.
  ///
  /// In en, this message translates to:
  /// **'Engine Status'**
  String get ttsStatus;

  /// No description provided for @ttsReady.
  ///
  /// In en, this message translates to:
  /// **'Ready'**
  String get ttsReady;

  /// No description provided for @ttsNotReady.
  ///
  /// In en, this message translates to:
  /// **'Not Ready'**
  String get ttsNotReady;

  /// No description provided for @ttsExternalUrl.
  ///
  /// In en, this message translates to:
  /// **'External TTS Service URL'**
  String get ttsExternalUrl;

  /// No description provided for @ttsExternalUrlHint.
  ///
  /// In en, this message translates to:
  /// **'Enter external TTS API URL'**
  String get ttsExternalUrlHint;

  /// No description provided for @ttsTest.
  ///
  /// In en, this message translates to:
  /// **'Test Speech'**
  String get ttsTest;

  /// No description provided for @ttsTestText.
  ///
  /// In en, this message translates to:
  /// **'Hello, this is a speech synthesis test'**
  String get ttsTestText;

  /// No description provided for @continueDesktopTitle.
  ///
  /// In en, this message translates to:
  /// **'Continue on Desktop'**
  String get continueDesktopTitle;

  /// No description provided for @continueDesktopDescription.
  ///
  /// In en, this message translates to:
  /// **'Pick a desktop peer to hand this chat off to. Audio and TTS stay on the phone; inference moves to the desktop.'**
  String get continueDesktopDescription;

  /// No description provided for @continueDesktopConfirm.
  ///
  /// In en, this message translates to:
  /// **'Hand off'**
  String get continueDesktopConfirm;

  /// No description provided for @continueDesktopNoPeers.
  ///
  /// In en, this message translates to:
  /// **'No desktop peers found. Make sure your desktop is running and on the same network.'**
  String get continueDesktopNoPeers;

  /// No description provided for @continueDesktopProvider.
  ///
  /// In en, this message translates to:
  /// **'Desktop peer'**
  String get continueDesktopProvider;

  /// No description provided for @continueDesktopMessageCount.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =0{No messages yet} =1{1 message} other{{count} messages}}'**
  String continueDesktopMessageCount(int count);

  /// No description provided for @continueDesktopSizeKb.
  ///
  /// In en, this message translates to:
  /// **'{size} KB'**
  String continueDesktopSizeKb(int size);

  /// No description provided for @continueDesktopPreparing.
  ///
  /// In en, this message translates to:
  /// **'Preparing handoff...'**
  String get continueDesktopPreparing;

  /// No description provided for @continueDesktopInProgress.
  ///
  /// In en, this message translates to:
  /// **'Handing off to {peer}...'**
  String continueDesktopInProgress(String peer);

  /// No description provided for @continueDesktopSuccess.
  ///
  /// In en, this message translates to:
  /// **'Handoff to {peer} complete. Open the chat on your desktop.'**
  String continueDesktopSuccess(String peer);

  /// No description provided for @continueDesktopError.
  ///
  /// In en, this message translates to:
  /// **'Handoff failed: {message}'**
  String continueDesktopError(String message);

  /// No description provided for @addManually.
  ///
  /// In en, this message translates to:
  /// **'Add manually'**
  String get addManually;

  /// No description provided for @confirm.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get confirm;

  /// No description provided for @encephalonFlows.
  ///
  /// In en, this message translates to:
  /// **'Brain Flows'**
  String get encephalonFlows;

  /// No description provided for @active.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get active;

  /// No description provided for @drafts.
  ///
  /// In en, this message translates to:
  /// **'Drafts'**
  String get drafts;

  /// No description provided for @liveStreamMode.
  ///
  /// In en, this message translates to:
  /// **'Live Stream'**
  String get liveStreamMode;

  /// No description provided for @audioOutput.
  ///
  /// In en, this message translates to:
  /// **'Audio Output'**
  String get audioOutput;

  /// No description provided for @shadowEsp32ReceivesAudio.
  ///
  /// In en, this message translates to:
  /// **'shadow-esp32 is receiving audio'**
  String get shadowEsp32ReceivesAudio;

  /// No description provided for @routeViaBluetoothA2dp.
  ///
  /// In en, this message translates to:
  /// **'via Bluetooth'**
  String get routeViaBluetoothA2dp;

  /// No description provided for @routeViaPhoneSpeaker.
  ///
  /// In en, this message translates to:
  /// **'via phone speaker'**
  String get routeViaPhoneSpeaker;

  /// No description provided for @modeMismatch.
  ///
  /// In en, this message translates to:
  /// **'Current mode does not match this screen. Tap the mic icon in the top-right to switch to voice mode.'**
  String get modeMismatch;

  /// No description provided for @ttsInputLabel.
  ///
  /// In en, this message translates to:
  /// **'Text to speak'**
  String get ttsInputLabel;

  /// No description provided for @ttsInputHint.
  ///
  /// In en, this message translates to:
  /// **'Type what the digital human should say…'**
  String get ttsInputHint;

  /// No description provided for @startTts.
  ///
  /// In en, this message translates to:
  /// **'Start'**
  String get startTts;

  /// No description provided for @stopTts.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get stopTts;

  /// No description provided for @shadowEsp32PlayingFromUsbAudio.
  ///
  /// In en, this message translates to:
  /// **'shadow-esp32 connected via USB Audio'**
  String get shadowEsp32PlayingFromUsbAudio;

  /// No description provided for @customerServiceMode.
  ///
  /// In en, this message translates to:
  /// **'Customer Service'**
  String get customerServiceMode;

  /// No description provided for @aiAutoAnswer.
  ///
  /// In en, this message translates to:
  /// **'AI Auto-Answer'**
  String get aiAutoAnswer;

  /// No description provided for @openLiveStreamMode.
  ///
  /// In en, this message translates to:
  /// **'Live Stream'**
  String get openLiveStreamMode;

  /// No description provided for @openVoiceAssistant.
  ///
  /// In en, this message translates to:
  /// **'Voice Assistant'**
  String get openVoiceAssistant;

  /// No description provided for @customerServiceHint.
  ///
  /// In en, this message translates to:
  /// **'AI will answer incoming calls and reply using the LLM. Shadow-esp32 plays caller voice and AI response. Plug earphone to take over.'**
  String get customerServiceHint;

  /// No description provided for @visualQaPickCamera.
  ///
  /// In en, this message translates to:
  /// **'Pick a camera'**
  String get visualQaPickCamera;

  /// No description provided for @conversationToolReadScreen.
  ///
  /// In en, this message translates to:
  /// **'Read screen'**
  String get conversationToolReadScreen;

  /// No description provided for @conversationToolTap.
  ///
  /// In en, this message translates to:
  /// **'Tap'**
  String get conversationToolTap;

  /// No description provided for @conversationToolLongPress.
  ///
  /// In en, this message translates to:
  /// **'Long-press'**
  String get conversationToolLongPress;

  /// No description provided for @conversationToolSwipe.
  ///
  /// In en, this message translates to:
  /// **'Swipe'**
  String get conversationToolSwipe;

  /// No description provided for @conversationToolFindAndClick.
  ///
  /// In en, this message translates to:
  /// **'Find & tap'**
  String get conversationToolFindAndClick;

  /// No description provided for @conversationToolGlobalAction.
  ///
  /// In en, this message translates to:
  /// **'Global action'**
  String get conversationToolGlobalAction;

  /// No description provided for @conversationActionFailed.
  ///
  /// In en, this message translates to:
  /// **'Action failed: {error}'**
  String conversationActionFailed(String error);

  /// No description provided for @commonConfirmDelete.
  ///
  /// In en, this message translates to:
  /// **'Confirm Delete'**
  String get commonConfirmDelete;

  /// No description provided for @commonCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get commonCancel;

  /// No description provided for @commonDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get commonDelete;

  /// No description provided for @discoveryTitle.
  ///
  /// In en, this message translates to:
  /// **'Device Discovery'**
  String get discoveryTitle;

  /// No description provided for @discoveryScanning.
  ///
  /// In en, this message translates to:
  /// **'Scanning for devices...'**
  String get discoveryScanning;

  /// No description provided for @discoveryNoDevices.
  ///
  /// In en, this message translates to:
  /// **'No devices found'**
  String get discoveryNoDevices;

  /// No description provided for @discoveryNoDevicesHint.
  ///
  /// In en, this message translates to:
  /// **'Tap the refresh button to scan again'**
  String get discoveryNoDevicesHint;

  /// No description provided for @discoveryAddManually.
  ///
  /// In en, this message translates to:
  /// **'Add Device Manually'**
  String get discoveryAddManually;

  /// No description provided for @commonHostAddress.
  ///
  /// In en, this message translates to:
  /// **'Host address'**
  String get commonHostAddress;

  /// No description provided for @commonPort.
  ///
  /// In en, this message translates to:
  /// **'Port'**
  String get commonPort;

  /// No description provided for @commonInvalidEndpoint.
  ///
  /// In en, this message translates to:
  /// **'Enter the endpoint as host:port (port 1-65535).'**
  String get commonInvalidEndpoint;

  /// No description provided for @commonHostRequired.
  ///
  /// In en, this message translates to:
  /// **'Host address is required.'**
  String get commonHostRequired;

  /// No description provided for @discoveryDeviceNameOptional.
  ///
  /// In en, this message translates to:
  /// **'Device name (optional)'**
  String get discoveryDeviceNameOptional;

  /// No description provided for @commonAdd.
  ///
  /// In en, this message translates to:
  /// **'Add'**
  String get commonAdd;

  /// No description provided for @discoveryActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get discoveryActive;

  /// No description provided for @discoverySetActive.
  ///
  /// In en, this message translates to:
  /// **'Set as active'**
  String get discoverySetActive;

  /// No description provided for @discoveryRequiresZiti.
  ///
  /// In en, this message translates to:
  /// **'Device discovery needs zero trust first'**
  String get discoveryRequiresZiti;

  /// No description provided for @discoveryRequiresZitiDesc.
  ///
  /// In en, this message translates to:
  /// **'Without zero trust only this device is available. A plain-text LAN scan exposes your devices to everyone on the same network, so this page works only after zero trust is on.'**
  String get discoveryRequiresZitiDesc;

  /// No description provided for @discoveryGoToSettings.
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get discoveryGoToSettings;

  /// No description provided for @commonRemove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get commonRemove;

  /// No description provided for @commonClearFilters.
  ///
  /// In en, this message translates to:
  /// **'Clear filters'**
  String get commonClearFilters;

  /// No description provided for @logsEncephalonStarted.
  ///
  /// In en, this message translates to:
  /// **'Encephalon service started'**
  String get logsEncephalonStarted;

  /// No description provided for @logsDbTimeoutRetry.
  ///
  /// In en, this message translates to:
  /// **'Database connection timed out, retrying...'**
  String get logsDbTimeoutRetry;

  /// No description provided for @logsHippocampusUnreachable.
  ///
  /// In en, this message translates to:
  /// **'Cannot connect to the Hippocampus service'**
  String get logsHippocampusUnreachable;

  /// No description provided for @logsTitle.
  ///
  /// In en, this message translates to:
  /// **'System Logs'**
  String get logsTitle;

  /// No description provided for @logsClearFilter.
  ///
  /// In en, this message translates to:
  /// **'Clear filter'**
  String get logsClearFilter;

  /// No description provided for @logsClearAll.
  ///
  /// In en, this message translates to:
  /// **'Clear Logs'**
  String get logsClearAll;

  /// No description provided for @logsClearConfirm.
  ///
  /// In en, this message translates to:
  /// **'Clear all logs?'**
  String get logsClearConfirm;

  /// No description provided for @logsClear.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get logsClear;

  /// No description provided for @logsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No logs yet'**
  String get logsEmpty;

  /// No description provided for @logsNoMatch.
  ///
  /// In en, this message translates to:
  /// **'No matching logs'**
  String get logsNoMatch;

  /// No description provided for @logsAutoScroll.
  ///
  /// In en, this message translates to:
  /// **'Auto-scroll'**
  String get logsAutoScroll;

  /// No description provided for @logsCopied.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get logsCopied;

  /// No description provided for @logsCopyIssueReport.
  ///
  /// In en, this message translates to:
  /// **'Copy issue report (errors + warnings)'**
  String get logsCopyIssueReport;

  /// No description provided for @logsIssueReportCopied.
  ///
  /// In en, this message translates to:
  /// **'Issue report copied - paste it to your agent'**
  String get logsIssueReportCopied;

  /// No description provided for @logsIssueReportEmpty.
  ///
  /// In en, this message translates to:
  /// **'No errors or warnings to copy'**
  String get logsIssueReportEmpty;

  /// No description provided for @logsCopyFailed.
  ///
  /// In en, this message translates to:
  /// **'Copy failed: {reason}'**
  String logsCopyFailed(String reason);

  /// No description provided for @logsEntryCopied.
  ///
  /// In en, this message translates to:
  /// **'Log entry copied'**
  String get logsEntryCopied;

  /// No description provided for @logsCopyEntry.
  ///
  /// In en, this message translates to:
  /// **'Copy entry'**
  String get logsCopyEntry;

  /// No description provided for @mcpTitle.
  ///
  /// In en, this message translates to:
  /// **'MCP Servers'**
  String get mcpTitle;

  /// No description provided for @mcpAddServer.
  ///
  /// In en, this message translates to:
  /// **'Add server'**
  String get mcpAddServer;

  /// No description provided for @mcpEmpty.
  ///
  /// In en, this message translates to:
  /// **'No MCP servers'**
  String get mcpEmpty;

  /// No description provided for @mcpEmptyHint.
  ///
  /// In en, this message translates to:
  /// **'Tap the button below to add a server'**
  String get mcpEmptyHint;

  /// No description provided for @mcpAddServerTitle.
  ///
  /// In en, this message translates to:
  /// **'Add MCP Server'**
  String get mcpAddServerTitle;

  /// No description provided for @commonName.
  ///
  /// In en, this message translates to:
  /// **'Name'**
  String get commonName;

  /// No description provided for @mcpServerUrl.
  ///
  /// In en, this message translates to:
  /// **'Server URL'**
  String get mcpServerUrl;

  /// No description provided for @mcpAuthTokenOptional.
  ///
  /// In en, this message translates to:
  /// **'Auth token (optional)'**
  String get mcpAuthTokenOptional;

  /// No description provided for @mcpLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Cannot read the MCP server list from the brain'**
  String get mcpLoadFailed;

  /// No description provided for @mcpTemplateLabel.
  ///
  /// In en, this message translates to:
  /// **'Template'**
  String get mcpTemplateLabel;

  /// No description provided for @mcpTemplateCustom.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get mcpTemplateCustom;

  /// No description provided for @mcpHaMcpUrlPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'http://<HA-host>:9584/private_… or …/api/webhook/mcp_…'**
  String get mcpHaMcpUrlPlaceholder;

  /// No description provided for @mcpHaMcpUrlHint.
  ///
  /// In en, this message translates to:
  /// **'Paste the connect URL from the HA-MCP integration\'s Configure screen: on the LAN it is http://<HA-host>:9584/private_…, remote access goes through the webhook. The secret URL itself is the credential.'**
  String get mcpHaMcpUrlHint;

  /// No description provided for @mcpHaMcpBearerHint.
  ///
  /// In en, this message translates to:
  /// **'Usually leave it empty — the URL is the credential. ha-mcp\'s Home Assistant sign-in mode uses OAuth, which the brain does not support yet.'**
  String get mcpHaMcpBearerHint;

  /// No description provided for @mcpHaMcpDescription.
  ///
  /// In en, this message translates to:
  /// **'Home Assistant control & automation (ha-mcp)'**
  String get mcpHaMcpDescription;

  /// No description provided for @memoryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No memories yet'**
  String get memoryEmpty;

  /// No description provided for @memoryUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Cannot reach the memory store'**
  String get memoryUnavailable;

  /// No description provided for @memoryUnavailableHint.
  ///
  /// In en, this message translates to:
  /// **'The {brain} on this device has no memory face (hippocampus not enabled), or the request failed. Reason: {reason}'**
  String memoryUnavailableHint(String brain, String reason);

  /// No description provided for @failureKindReason.
  ///
  /// In en, this message translates to:
  /// **'Reason: {reason}'**
  String failureKindReason(Object reason);

  /// No description provided for @failureKindNotConfigured.
  ///
  /// In en, this message translates to:
  /// **'This brain isn\'t set up for this face (the backend isn\'t running, or it\'s missing configuration).'**
  String get failureKindNotConfigured;

  /// No description provided for @failureKindNotFound.
  ///
  /// In en, this message translates to:
  /// **'There is nothing here.'**
  String get failureKindNotFound;

  /// No description provided for @failureKindInvalidInput.
  ///
  /// In en, this message translates to:
  /// **'That request does not hold up.'**
  String get failureKindInvalidInput;

  /// No description provided for @failureKindConflict.
  ///
  /// In en, this message translates to:
  /// **'That already exists.'**
  String get failureKindConflict;

  /// No description provided for @failureKindServerError.
  ///
  /// In en, this message translates to:
  /// **'The brain hit an error.'**
  String get failureKindServerError;

  /// No description provided for @failureKindUnknown.
  ///
  /// In en, this message translates to:
  /// **'Cannot read this face.'**
  String get failureKindUnknown;

  /// No description provided for @commonAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get commonAll;

  /// No description provided for @promptSaved.
  ///
  /// In en, this message translates to:
  /// **'Prompt saved'**
  String get promptSaved;

  /// No description provided for @promptRestored.
  ///
  /// In en, this message translates to:
  /// **'Default prompt restored'**
  String get promptRestored;

  /// No description provided for @promptSettingsTitle.
  ///
  /// In en, this message translates to:
  /// **'Prompt Settings'**
  String get promptSettingsTitle;

  /// No description provided for @commonSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get commonSave;

  /// No description provided for @promptMainAgentLabel.
  ///
  /// In en, this message translates to:
  /// **'Main agent system prompt'**
  String get promptMainAgentLabel;

  /// No description provided for @promptInputHint.
  ///
  /// In en, this message translates to:
  /// **'Enter a system prompt...'**
  String get promptInputHint;

  /// No description provided for @promptRestoreDefault.
  ///
  /// In en, this message translates to:
  /// **'Restore default'**
  String get promptRestoreDefault;

  /// No description provided for @shadowNameLabel.
  ///
  /// In en, this message translates to:
  /// **'Your shadow\'s name'**
  String get shadowNameLabel;

  /// No description provided for @shadowNameHint.
  ///
  /// In en, this message translates to:
  /// **'Name your shadow (leave empty to show \"Shadow\")'**
  String get shadowNameHint;

  /// No description provided for @providerBuiltin.
  ///
  /// In en, this message translates to:
  /// **'Built-in'**
  String get providerBuiltin;

  /// No description provided for @providerModelNotDownloaded.
  ///
  /// In en, this message translates to:
  /// **'Not downloaded'**
  String get providerModelNotDownloaded;

  /// No description provided for @providerModelsFromDocs.
  ///
  /// In en, this message translates to:
  /// **'Preset from the provider\'s official docs (not a live list)'**
  String get providerModelsFromDocs;

  /// No description provided for @providerInputModalitiesSource.
  ///
  /// In en, this message translates to:
  /// **'Input modalities source'**
  String get providerInputModalitiesSource;

  /// No description provided for @providerInputModalitiesSourceUpstream.
  ///
  /// In en, this message translates to:
  /// **'Upstream'**
  String get providerInputModalitiesSourceUpstream;

  /// No description provided for @providerInputModalitiesSourceCatalog.
  ///
  /// In en, this message translates to:
  /// **'Preset from official docs'**
  String get providerInputModalitiesSourceCatalog;

  /// No description provided for @providerInputModalitiesSourceDefault.
  ///
  /// In en, this message translates to:
  /// **'Default (text only)'**
  String get providerInputModalitiesSourceDefault;

  /// No description provided for @modelCategoryText.
  ///
  /// In en, this message translates to:
  /// **'Text models'**
  String get modelCategoryText;

  /// No description provided for @modelCategoryVision.
  ///
  /// In en, this message translates to:
  /// **'Vision models'**
  String get modelCategoryVision;

  /// No description provided for @capLlm.
  ///
  /// In en, this message translates to:
  /// **'Text model'**
  String get capLlm;

  /// No description provided for @capVision.
  ///
  /// In en, this message translates to:
  /// **'Vision'**
  String get capVision;

  /// No description provided for @modelClassLlm.
  ///
  /// In en, this message translates to:
  /// **'Text model'**
  String get modelClassLlm;

  /// No description provided for @modelClassVlm.
  ///
  /// In en, this message translates to:
  /// **'Vision model'**
  String get modelClassVlm;

  /// No description provided for @modelClassSlm.
  ///
  /// In en, this message translates to:
  /// **'Speech model'**
  String get modelClassSlm;

  /// No description provided for @modelClassVslm.
  ///
  /// In en, this message translates to:
  /// **'Audio-video model'**
  String get modelClassVslm;

  /// No description provided for @capAsr.
  ///
  /// In en, this message translates to:
  /// **'Speech recognition'**
  String get capAsr;

  /// No description provided for @capTts.
  ///
  /// In en, this message translates to:
  /// **'Speech synthesis'**
  String get capTts;

  /// No description provided for @capEmbedding.
  ///
  /// In en, this message translates to:
  /// **'Embedding'**
  String get capEmbedding;

  /// No description provided for @capRerank.
  ///
  /// In en, this message translates to:
  /// **'Rerank'**
  String get capRerank;

  /// No description provided for @capOcr.
  ///
  /// In en, this message translates to:
  /// **'OCR'**
  String get capOcr;

  /// No description provided for @capImageGen.
  ///
  /// In en, this message translates to:
  /// **'Image generation'**
  String get capImageGen;

  /// No description provided for @capVideoGen.
  ///
  /// In en, this message translates to:
  /// **'Video generation'**
  String get capVideoGen;

  /// No description provided for @capVad.
  ///
  /// In en, this message translates to:
  /// **'Voice activity detection'**
  String get capVad;

  /// No description provided for @capKws.
  ///
  /// In en, this message translates to:
  /// **'Keyword wake-up'**
  String get capKws;

  /// No description provided for @capSpeakerEmbedding.
  ///
  /// In en, this message translates to:
  /// **'Speaker verification'**
  String get capSpeakerEmbedding;

  /// No description provided for @ttsVoiceLabel.
  ///
  /// In en, this message translates to:
  /// **'Voice'**
  String get ttsVoiceLabel;

  /// No description provided for @ttsVoiceUnset.
  ///
  /// In en, this message translates to:
  /// **'Follow the model\'s default voice'**
  String get ttsVoiceUnset;

  /// No description provided for @ttsVoiceNoList.
  ///
  /// In en, this message translates to:
  /// **'\"{model}\" has no built-in voice list; the model\'s default voice will be used.'**
  String ttsVoiceNoList(String model);

  /// No description provided for @ttsVoiceNotInList.
  ///
  /// In en, this message translates to:
  /// **'The current voice \"{voice}\" is not in \"{model}\"\'s built-in list (pick another after switching models, or choose \"Follow the model\'s default voice\" to clear it).'**
  String ttsVoiceNotInList(String voice, String model);

  /// No description provided for @capForecast.
  ///
  /// In en, this message translates to:
  /// **'Time-series forecast'**
  String get capForecast;

  /// No description provided for @capTranslation.
  ///
  /// In en, this message translates to:
  /// **'Translation'**
  String get capTranslation;

  /// No description provided for @providersTitle.
  ///
  /// In en, this message translates to:
  /// **'Model Providers'**
  String get providersTitle;

  /// No description provided for @providersEmpty.
  ///
  /// In en, this message translates to:
  /// **'No providers configured'**
  String get providersEmpty;

  /// No description provided for @providersEmptyHint.
  ///
  /// In en, this message translates to:
  /// **'Tap the button below to add your first provider'**
  String get providersEmptyHint;

  /// No description provided for @providersAdd.
  ///
  /// In en, this message translates to:
  /// **'Add provider'**
  String get providersAdd;

  /// No description provided for @commonEdit.
  ///
  /// In en, this message translates to:
  /// **'Edit'**
  String get commonEdit;

  /// No description provided for @providersEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit Provider'**
  String get providersEditTitle;

  /// No description provided for @commonProvider.
  ///
  /// In en, this message translates to:
  /// **'Provider'**
  String get commonProvider;

  /// No description provided for @commonApiAddress.
  ///
  /// In en, this message translates to:
  /// **'API address'**
  String get commonApiAddress;

  /// No description provided for @providersApiKeyRequired.
  ///
  /// In en, this message translates to:
  /// **'Please enter an API key'**
  String get providersApiKeyRequired;

  /// No description provided for @providersAlreadyExists.
  ///
  /// In en, this message translates to:
  /// **'This API key has already been added (no need to add the same provider twice).'**
  String get providersAlreadyExists;

  /// No description provided for @providersNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Please enter a provider name'**
  String get providersNameRequired;

  /// No description provided for @providersStandard.
  ///
  /// In en, this message translates to:
  /// **'API standard'**
  String get providersStandard;

  /// No description provided for @providersPreviewModels.
  ///
  /// In en, this message translates to:
  /// **'Preview models'**
  String get providersPreviewModels;

  /// No description provided for @providersSelectModel.
  ///
  /// In en, this message translates to:
  /// **'Select model'**
  String get providersSelectModel;

  /// No description provided for @providersRefreshModels.
  ///
  /// In en, this message translates to:
  /// **'Refresh models'**
  String get providersRefreshModels;

  /// No description provided for @providersRefreshFailed.
  ///
  /// In en, this message translates to:
  /// **'Refresh failed: {reason}'**
  String providersRefreshFailed(Object reason);

  /// No description provided for @providersModelsNotFetched.
  ///
  /// In en, this message translates to:
  /// **'Not fetched yet'**
  String get providersModelsNotFetched;

  /// No description provided for @settingsMemoryUsage.
  ///
  /// In en, this message translates to:
  /// **'Memory usage'**
  String get settingsMemoryUsage;

  /// No description provided for @settingsDeviceDiscovery.
  ///
  /// In en, this message translates to:
  /// **'Device discovery'**
  String get settingsDeviceDiscovery;

  /// No description provided for @settingsDeviceDiscoveryDesc.
  ///
  /// In en, this message translates to:
  /// **'Scan for and discover network devices'**
  String get settingsDeviceDiscoveryDesc;

  /// No description provided for @settingsLogsDesc.
  ///
  /// In en, this message translates to:
  /// **'View app logs and error messages'**
  String get settingsLogsDesc;

  /// No description provided for @skillsTitle.
  ///
  /// In en, this message translates to:
  /// **'Skills'**
  String get skillsTitle;

  /// No description provided for @skillsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No skills'**
  String get skillsEmpty;

  /// No description provided for @skillsEmptyHint.
  ///
  /// In en, this message translates to:
  /// **'Tap the button below to add a custom skill'**
  String get skillsEmptyHint;

  /// No description provided for @skillsBuiltIn.
  ///
  /// In en, this message translates to:
  /// **'Built-in skills'**
  String get skillsBuiltIn;

  /// No description provided for @skillsCustom.
  ///
  /// In en, this message translates to:
  /// **'Custom skills'**
  String get skillsCustom;

  /// No description provided for @skillsAddCustom.
  ///
  /// In en, this message translates to:
  /// **'Add Custom Skill'**
  String get skillsAddCustom;

  /// No description provided for @skillsNameField.
  ///
  /// In en, this message translates to:
  /// **'Skill name'**
  String get skillsNameField;

  /// No description provided for @commonDescription.
  ///
  /// In en, this message translates to:
  /// **'Description'**
  String get commonDescription;

  /// No description provided for @soulSaved.
  ///
  /// In en, this message translates to:
  /// **'Soul saved'**
  String get soulSaved;

  /// No description provided for @soulTitle.
  ///
  /// In en, this message translates to:
  /// **'Soul Settings'**
  String get soulTitle;

  /// No description provided for @soulSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Soul - your personal assistant persona'**
  String get soulSubtitle;

  /// No description provided for @soulDescHint.
  ///
  /// In en, this message translates to:
  /// **'Describe your assistant\'s personality, habits and preferences.'**
  String get soulDescHint;

  /// No description provided for @soulVersionHistory.
  ///
  /// In en, this message translates to:
  /// **'Version history'**
  String get soulVersionHistory;

  /// No description provided for @soulNoHistory.
  ///
  /// In en, this message translates to:
  /// **'No version history'**
  String get soulNoHistory;

  /// No description provided for @soulUserModified.
  ///
  /// In en, this message translates to:
  /// **'User edit'**
  String get soulUserModified;

  /// No description provided for @soulAgentReview.
  ///
  /// In en, this message translates to:
  /// **'Agent review'**
  String get soulAgentReview;

  /// No description provided for @soulNoReason.
  ///
  /// In en, this message translates to:
  /// **'No reason given'**
  String get soulNoReason;

  /// No description provided for @soulChangeReason.
  ///
  /// In en, this message translates to:
  /// **'Reason for change'**
  String get soulChangeReason;

  /// No description provided for @soulConversationSummary.
  ///
  /// In en, this message translates to:
  /// **'Chat summary'**
  String get soulConversationSummary;

  /// No description provided for @soulContent.
  ///
  /// In en, this message translates to:
  /// **'Content'**
  String get soulContent;

  /// No description provided for @taskBoardTitle.
  ///
  /// In en, this message translates to:
  /// **'Task Board'**
  String get taskBoardTitle;

  /// No description provided for @taskStatusBacklog.
  ///
  /// In en, this message translates to:
  /// **'Backlog'**
  String get taskStatusBacklog;

  /// No description provided for @taskStatusTodo.
  ///
  /// In en, this message translates to:
  /// **'To do'**
  String get taskStatusTodo;

  /// No description provided for @taskStatusInProgress.
  ///
  /// In en, this message translates to:
  /// **'In progress'**
  String get taskStatusInProgress;

  /// No description provided for @taskStatusDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get taskStatusDone;

  /// No description provided for @taskStatusFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get taskStatusFailed;

  /// No description provided for @taskStatusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get taskStatusCancelled;

  /// No description provided for @taskRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get taskRetry;

  /// No description provided for @taskEmpty.
  ///
  /// In en, this message translates to:
  /// **'No tasks'**
  String get taskEmpty;

  /// No description provided for @taskAdd.
  ///
  /// In en, this message translates to:
  /// **'Add task'**
  String get taskAdd;

  /// No description provided for @taskTitleField.
  ///
  /// In en, this message translates to:
  /// **'Task title'**
  String get taskTitleField;

  /// No description provided for @taskPriority.
  ///
  /// In en, this message translates to:
  /// **'Priority'**
  String get taskPriority;

  /// No description provided for @priorityLow.
  ///
  /// In en, this message translates to:
  /// **'Low'**
  String get priorityLow;

  /// No description provided for @priorityMedium.
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get priorityMedium;

  /// No description provided for @priorityHigh.
  ///
  /// In en, this message translates to:
  /// **'High'**
  String get priorityHigh;

  /// No description provided for @priorityUrgent.
  ///
  /// In en, this message translates to:
  /// **'Urgent'**
  String get priorityUrgent;

  /// No description provided for @taskEditTitle.
  ///
  /// In en, this message translates to:
  /// **'Edit Task'**
  String get taskEditTitle;

  /// No description provided for @taskStatus.
  ///
  /// In en, this message translates to:
  /// **'Status'**
  String get taskStatus;

  /// No description provided for @taskEditPersistenceNote.
  ///
  /// In en, this message translates to:
  /// **'Brain task: the status can be changed at any time; the title, description, priority and tags are only written when the task is created.'**
  String get taskEditPersistenceNote;

  /// No description provided for @taskDueTime.
  ///
  /// In en, this message translates to:
  /// **'Due'**
  String get taskDueTime;

  /// No description provided for @taskDueTimeField.
  ///
  /// In en, this message translates to:
  /// **'Due date'**
  String get taskDueTimeField;

  /// No description provided for @taskDueTimeHint.
  ///
  /// In en, this message translates to:
  /// **'Optional. Relative times such as \"tomorrow 3pm\" are accepted.'**
  String get taskDueTimeHint;

  /// No description provided for @taskConfirmationPoints.
  ///
  /// In en, this message translates to:
  /// **'Confirmation points'**
  String get taskConfirmationPoints;

  /// No description provided for @taskNoConfirmationPoints.
  ///
  /// In en, this message translates to:
  /// **'This task has no confirmation points'**
  String get taskNoConfirmationPoints;

  /// No description provided for @taskConfirmState.
  ///
  /// In en, this message translates to:
  /// **'Confirmation'**
  String get taskConfirmState;

  /// No description provided for @taskConfirmed.
  ///
  /// In en, this message translates to:
  /// **'Confirmed'**
  String get taskConfirmed;

  /// No description provided for @taskAwaitingConfirm.
  ///
  /// In en, this message translates to:
  /// **'Awaiting confirmation'**
  String get taskAwaitingConfirm;

  /// No description provided for @taskConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Confirm task'**
  String get taskConfirmAction;

  /// No description provided for @taskOverview.
  ///
  /// In en, this message translates to:
  /// **'Overview'**
  String get taskOverview;

  /// No description provided for @taskLogs.
  ///
  /// In en, this message translates to:
  /// **'Logs'**
  String get taskLogs;

  /// No description provided for @commonRefresh.
  ///
  /// In en, this message translates to:
  /// **'Refresh'**
  String get commonRefresh;

  /// No description provided for @taskCreatedAt.
  ///
  /// In en, this message translates to:
  /// **'Created at'**
  String get taskCreatedAt;

  /// No description provided for @taskCompletedAt.
  ///
  /// In en, this message translates to:
  /// **'Completed at'**
  String get taskCompletedAt;

  /// No description provided for @taskTags.
  ///
  /// In en, this message translates to:
  /// **'Tags'**
  String get taskTags;

  /// No description provided for @logsClient.
  ///
  /// In en, this message translates to:
  /// **'Client'**
  String get logsClient;

  /// No description provided for @logsApp.
  ///
  /// In en, this message translates to:
  /// **'App'**
  String get logsApp;

  /// No description provided for @logsDevice.
  ///
  /// In en, this message translates to:
  /// **'Device components'**
  String get logsDevice;

  /// No description provided for @logsAllLevels.
  ///
  /// In en, this message translates to:
  /// **'All levels'**
  String get logsAllLevels;

  /// No description provided for @logsExport.
  ///
  /// In en, this message translates to:
  /// **'Export logs'**
  String get logsExport;

  /// No description provided for @soulPriorityNote.
  ///
  /// In en, this message translates to:
  /// **'System Prompt takes highest priority.'**
  String get soulPriorityNote;

  /// No description provided for @commonLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Load failed: {error}'**
  String commonLoadFailed(String error);

  /// No description provided for @commonErrorDetail.
  ///
  /// In en, this message translates to:
  /// **'Error: {error}'**
  String commonErrorDetail(String error);

  /// No description provided for @commonDeleteConfirmNamed.
  ///
  /// In en, this message translates to:
  /// **'Delete \"{name}\"?'**
  String commonDeleteConfirmNamed(String name);

  /// No description provided for @commonDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Delete failed: {error}'**
  String commonDeleteFailed(String error);

  /// No description provided for @commonMinutesAgo.
  ///
  /// In en, this message translates to:
  /// **'{count} min ago'**
  String commonMinutesAgo(int count);

  /// No description provided for @commonHoursAgo.
  ///
  /// In en, this message translates to:
  /// **'{count} h ago'**
  String commonHoursAgo(int count);

  /// No description provided for @commonDaysAgo.
  ///
  /// In en, this message translates to:
  /// **'{count} d ago'**
  String commonDaysAgo(int count);

  /// No description provided for @settingsMemUsed.
  ///
  /// In en, this message translates to:
  /// **'Used: {mb} MB'**
  String settingsMemUsed(int mb);

  /// No description provided for @settingsMemTotal.
  ///
  /// In en, this message translates to:
  /// **'Total: {mb} MB'**
  String settingsMemTotal(int mb);

  /// No description provided for @settingsMemFree.
  ///
  /// In en, this message translates to:
  /// **'Free: {mb} MB'**
  String settingsMemFree(int mb);

  /// No description provided for @settingsMemUsage.
  ///
  /// In en, this message translates to:
  /// **'Usage: {percent}%'**
  String settingsMemUsage(String percent);

  /// No description provided for @settingsEncephalonEmbedded.
  ///
  /// In en, this message translates to:
  /// **'Brain Runtime'**
  String get settingsEncephalonEmbedded;

  /// No description provided for @settingsEncephalonEmbeddedDesc.
  ///
  /// In en, this message translates to:
  /// **'Brain runtime status, start/stop, and the in-process inference probe (model choice lives on the capability tab: the default-model card and the agents page)'**
  String get settingsEncephalonEmbeddedDesc;

  /// No description provided for @soulDescHintExample.
  ///
  /// In en, this message translates to:
  /// **'For example:\n- Friendly and concise\n- Address the user as \"you\"\n- Offer useful suggestions proactively'**
  String get soulDescHintExample;

  /// No description provided for @soulHistoryLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to load history: {error}'**
  String soulHistoryLoadFailed(String error);

  /// No description provided for @soulLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to load the soul: {error}'**
  String soulLoadFailed(Object error);

  /// No description provided for @soulVersion.
  ///
  /// In en, this message translates to:
  /// **'Version {version}'**
  String soulVersion(int version);

  /// No description provided for @logsFilterLabel.
  ///
  /// In en, this message translates to:
  /// **'Filter: {level} {source}'**
  String logsFilterLabel(String level, String source);

  /// No description provided for @logsTotalCount.
  ///
  /// In en, this message translates to:
  /// **'{count} logs in total'**
  String logsTotalCount(int count);

  /// No description provided for @logsShownCount.
  ///
  /// In en, this message translates to:
  /// **'Showing {count}'**
  String logsShownCount(int count);

  /// No description provided for @discoveryLastScan.
  ///
  /// In en, this message translates to:
  /// **'Last scan: {time}'**
  String discoveryLastScan(String time);

  /// No description provided for @discoveryDeviceCount.
  ///
  /// In en, this message translates to:
  /// **'{count} devices found'**
  String discoveryDeviceCount(int count);

  /// No description provided for @cameraOff.
  ///
  /// In en, this message translates to:
  /// **'Camera off'**
  String get cameraOff;

  /// No description provided for @cameraReady.
  ///
  /// In en, this message translates to:
  /// **'Camera ready'**
  String get cameraReady;

  /// No description provided for @cameraStreaming.
  ///
  /// In en, this message translates to:
  /// **'Capturing...'**
  String get cameraStreaming;

  /// No description provided for @cameraFlip.
  ///
  /// In en, this message translates to:
  /// **'Flip'**
  String get cameraFlip;

  /// No description provided for @cameraClose.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get cameraClose;

  /// No description provided for @shutter.
  ///
  /// In en, this message translates to:
  /// **'Shutter'**
  String get shutter;

  /// No description provided for @recordVideo.
  ///
  /// In en, this message translates to:
  /// **'Record video'**
  String get recordVideo;

  /// No description provided for @stopRecording.
  ///
  /// In en, this message translates to:
  /// **'Stop recording'**
  String get stopRecording;

  /// No description provided for @cameraPermissionDenied.
  ///
  /// In en, this message translates to:
  /// **'Camera permission denied'**
  String get cameraPermissionDenied;

  /// No description provided for @cameraUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Camera unavailable'**
  String get cameraUnavailable;

  /// No description provided for @cameraOpenFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to open the camera'**
  String get cameraOpenFailed;

  /// No description provided for @cameraFrameNotDelivered.
  ///
  /// In en, this message translates to:
  /// **'Camera frames are not reaching the brain'**
  String get cameraFrameNotDelivered;

  /// No description provided for @captureFailed.
  ///
  /// In en, this message translates to:
  /// **'Capture failed'**
  String get captureFailed;

  /// No description provided for @chatGreeting.
  ///
  /// In en, this message translates to:
  /// **'Hello! I am Shadow. How can I help you?'**
  String get chatGreeting;

  /// No description provided for @chatAttachmentFailed.
  ///
  /// In en, this message translates to:
  /// **'This file could not be sent: {reason}'**
  String chatAttachmentFailed(String reason);

  /// No description provided for @chatSorryError.
  ///
  /// In en, this message translates to:
  /// **'Sorry, something went wrong: {error}'**
  String chatSorryError(String error);

  /// No description provided for @chatSorryErrorShort.
  ///
  /// In en, this message translates to:
  /// **'Sorry, something went wrong'**
  String get chatSorryErrorShort;

  /// No description provided for @deviceThisMachine.
  ///
  /// In en, this message translates to:
  /// **'This device'**
  String get deviceThisMachine;

  /// No description provided for @encephalonStartFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to start the embedded brain'**
  String get encephalonStartFailed;

  /// No description provided for @encephalonEmbeddedTitle.
  ///
  /// In en, this message translates to:
  /// **'Brain Runtime'**
  String get encephalonEmbeddedTitle;

  /// No description provided for @encephalonEmbeddedRuntime.
  ///
  /// In en, this message translates to:
  /// **'Embedded brain runtime'**
  String get encephalonEmbeddedRuntime;

  /// No description provided for @encephalonPort.
  ///
  /// In en, this message translates to:
  /// **'Port: {port}'**
  String encephalonPort(int port);

  /// No description provided for @encephalonStart.
  ///
  /// In en, this message translates to:
  /// **'Start brain'**
  String get encephalonStart;

  /// No description provided for @encephalonStop.
  ///
  /// In en, this message translates to:
  /// **'Stop brain'**
  String get encephalonStop;

  /// No description provided for @encephalonStatusStopped.
  ///
  /// In en, this message translates to:
  /// **'Stopped'**
  String get encephalonStatusStopped;

  /// No description provided for @encephalonStatusStarting.
  ///
  /// In en, this message translates to:
  /// **'Starting...'**
  String get encephalonStatusStarting;

  /// No description provided for @encephalonStatusRunning.
  ///
  /// In en, this message translates to:
  /// **'Running'**
  String get encephalonStatusRunning;

  /// No description provided for @encephalonStatusStopping.
  ///
  /// In en, this message translates to:
  /// **'Stopping...'**
  String get encephalonStatusStopping;

  /// No description provided for @encephalonStatusError.
  ///
  /// In en, this message translates to:
  /// **'Error'**
  String get encephalonStatusError;

  /// No description provided for @encephalonInferTitle.
  ///
  /// In en, this message translates to:
  /// **'In-process inference'**
  String get encephalonInferTitle;

  /// No description provided for @encephalonInferHint.
  ///
  /// In en, this message translates to:
  /// **'The request goes straight into the neuron adapter pipeline in-process — no socket, no CORS.'**
  String get encephalonInferHint;

  /// No description provided for @encephalonInferPrompt.
  ///
  /// In en, this message translates to:
  /// **'Prompt'**
  String get encephalonInferPrompt;

  /// No description provided for @encephalonInferRun.
  ///
  /// In en, this message translates to:
  /// **'Run inference'**
  String get encephalonInferRun;

  /// No description provided for @encephalonInferFailed.
  ///
  /// In en, this message translates to:
  /// **'Inference failed'**
  String get encephalonInferFailed;

  /// No description provided for @encephalonModelSourceTitle.
  ///
  /// In en, this message translates to:
  /// **'Default models'**
  String get encephalonModelSourceTitle;

  /// No description provided for @encephalonModelSourceHint.
  ///
  /// In en, this message translates to:
  /// **'Each category picks its own model - chat can run in the cloud while speech recognition stays local. Lobes follow the chat model here unless you set one for them below.'**
  String get encephalonModelSourceHint;

  /// No description provided for @encephalonModelLocalNeuron.
  ///
  /// In en, this message translates to:
  /// **'Local neuron weights'**
  String get encephalonModelLocalNeuron;

  /// No description provided for @encephalonModelNoCloudProvider.
  ///
  /// In en, this message translates to:
  /// **'No cloud provider configured yet - add one in Model management first.'**
  String get encephalonModelNoCloudProvider;

  /// No description provided for @encephalonModelSourceApplied.
  ///
  /// In en, this message translates to:
  /// **'New model source applied'**
  String get encephalonModelSourceApplied;

  /// No description provided for @encephalonModelSourceFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to switch the model source'**
  String get encephalonModelSourceFailed;

  /// No description provided for @encephalonModelOptionsUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Could not read the provider catalog from the brain - it may not be running.'**
  String get encephalonModelOptionsUnavailable;

  /// No description provided for @capabilityDefaultsAppliedButNotCached.
  ///
  /// In en, this message translates to:
  /// **'Applied to the brain, but the local copy was not saved - this tier will reset after a restart.'**
  String get capabilityDefaultsAppliedButNotCached;

  /// No description provided for @capabilityDefaultUnset.
  ///
  /// In en, this message translates to:
  /// **'Not set'**
  String get capabilityDefaultUnset;

  /// No description provided for @capabilityDefaultsEmpty.
  ///
  /// In en, this message translates to:
  /// **'This brain exposes no capability tiers.'**
  String get capabilityDefaultsEmpty;

  /// No description provided for @brainChatModelLabel.
  ///
  /// In en, this message translates to:
  /// **'Chat model'**
  String get brainChatModelLabel;

  /// No description provided for @brainVisionModelLabel.
  ///
  /// In en, this message translates to:
  /// **'Default vision model'**
  String get brainVisionModelLabel;

  /// No description provided for @brainLocalModelRegisterFailed.
  ///
  /// In en, this message translates to:
  /// **'Local model {model} cannot be used right now: registration failed (not enough memory, or the engine is unsupported). Pick another one or free memory and retry.'**
  String brainLocalModelRegisterFailed(String model);

  /// No description provided for @brainVisionModelHint.
  ///
  /// In en, this message translates to:
  /// **'When the current default chat model cannot take images or video, prompts with images are sent with this model instead.'**
  String get brainVisionModelHint;

  /// No description provided for @brainVisionModelEmpty.
  ///
  /// In en, this message translates to:
  /// **'No vision-capable models in the catalog yet - add a cloud provider with a vision model in model management first.'**
  String get brainVisionModelEmpty;

  /// No description provided for @brainVisionModelCapableNotice.
  ///
  /// In en, this message translates to:
  /// **'The current default chat model already accepts images, so this tier is not needed right now.'**
  String get brainVisionModelCapableNotice;

  /// No description provided for @brainModelBadgeLocal.
  ///
  /// In en, this message translates to:
  /// **'Local'**
  String get brainModelBadgeLocal;

  /// No description provided for @brainModelBadgeCloud.
  ///
  /// In en, this message translates to:
  /// **'Cloud'**
  String get brainModelBadgeCloud;

  /// No description provided for @brainTiersNotReadNote.
  ///
  /// In en, this message translates to:
  /// **'{tiers}: the brain does not read a default model for these categories yet, so there is nothing to choose here.'**
  String brainTiersNotReadNote(String tiers);

  /// No description provided for @brainLobeSectionHint.
  ///
  /// In en, this message translates to:
  /// **'Each lobe follows the chat model above until you set one for it; speech recognition / speech synthesis can each pick their own engine per lobe.'**
  String get brainLobeSectionHint;

  /// No description provided for @brainLobeListEmpty.
  ///
  /// In en, this message translates to:
  /// **'This brain has no lobes that can be set individually.'**
  String get brainLobeListEmpty;

  /// No description provided for @brainLobeSlotMissing.
  ///
  /// In en, this message translates to:
  /// **'The brain hasn\'t defined model slots for \'{lobe}\'.'**
  String brainLobeSlotMissing(String lobe);

  /// No description provided for @brainLobeSlotEmpty.
  ///
  /// In en, this message translates to:
  /// **'The model slots the brain defined for \'{lobe}\' are empty.'**
  String brainLobeSlotEmpty(String lobe);

  /// No description provided for @brainLobeSlotFallback.
  ///
  /// In en, this message translates to:
  /// **'{capability}: not set (the {fallback} covers it for now)'**
  String brainLobeSlotFallback(String capability, String fallback);

  /// No description provided for @brainLobeSlotNoEngine.
  ///
  /// In en, this message translates to:
  /// **'{capability}: can be set per lobe, but this brain has no engine of that kind registered right now (no model to choose from)'**
  String brainLobeSlotNoEngine(String capability);

  /// No description provided for @brainLobeSlotUnconsumed.
  ///
  /// In en, this message translates to:
  /// **'{capability}: not set (the brain doesn\'t read this tier yet)'**
  String brainLobeSlotUnconsumed(String capability);

  /// No description provided for @brainLobeVisionMismatch.
  ///
  /// In en, this message translates to:
  /// **'The model in use can\'t see images — this lobe needs a vision-capable model.'**
  String get brainLobeVisionMismatch;

  /// No description provided for @brainModelCardLobeHint.
  ///
  /// In en, this message translates to:
  /// **'Which model each lobe uses is set further down this page.'**
  String get brainModelCardLobeHint;

  /// No description provided for @agentsGlobalDefaultModels.
  ///
  /// In en, this message translates to:
  /// **'Global default models'**
  String get agentsGlobalDefaultModels;

  /// No description provided for @brainLobeCapabilityCurrent.
  ///
  /// In en, this message translates to:
  /// **'Current: {model}'**
  String brainLobeCapabilityCurrent(String model);

  /// No description provided for @brainLobeCapabilityFollowsGlobal.
  ///
  /// In en, this message translates to:
  /// **'Follows global: {model}'**
  String brainLobeCapabilityFollowsGlobal(String model);

  /// No description provided for @encephalonLobeRoutingTitle.
  ///
  /// In en, this message translates to:
  /// **'Lobe model routing'**
  String get encephalonLobeRoutingTitle;

  /// No description provided for @encephalonLobeFollowGlobal.
  ///
  /// In en, this message translates to:
  /// **'Follow global'**
  String get encephalonLobeFollowGlobal;

  /// No description provided for @encephalonLobeRoutingApplied.
  ///
  /// In en, this message translates to:
  /// **'Lobe model updated'**
  String get encephalonLobeRoutingApplied;

  /// No description provided for @encephalonLobeRoutingFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to update the lobe model'**
  String get encephalonLobeRoutingFailed;

  /// No description provided for @encephalonLobeEffectiveLocal.
  ///
  /// In en, this message translates to:
  /// **'Current: local neuron weights'**
  String get encephalonLobeEffectiveLocal;

  /// No description provided for @encephalonLobeEffectiveCloud.
  ///
  /// In en, this message translates to:
  /// **'Current: {name}'**
  String encephalonLobeEffectiveCloud(String name);

  /// No description provided for @settingsAppearance.
  ///
  /// In en, this message translates to:
  /// **'Appearance'**
  String get settingsAppearance;

  /// No description provided for @settingsThemeColor.
  ///
  /// In en, this message translates to:
  /// **'Theme color'**
  String get settingsThemeColor;

  /// No description provided for @settingsThemeColorHint.
  ///
  /// In en, this message translates to:
  /// **'The shadow itself has no color — pick the light it casts in.'**
  String get settingsThemeColorHint;

  /// No description provided for @settingsGlassIntensity.
  ///
  /// In en, this message translates to:
  /// **'Glass intensity'**
  String get settingsGlassIntensity;

  /// No description provided for @settingsGlassOff.
  ///
  /// In en, this message translates to:
  /// **'Off'**
  String get settingsGlassOff;

  /// No description provided for @settingsGlassFull.
  ///
  /// In en, this message translates to:
  /// **'Full'**
  String get settingsGlassFull;

  /// No description provided for @settingsDialogBackground.
  ///
  /// In en, this message translates to:
  /// **'Dialog background'**
  String get settingsDialogBackground;

  /// No description provided for @settingsFollowTheme.
  ///
  /// In en, this message translates to:
  /// **'Follow theme'**
  String get settingsFollowTheme;

  /// No description provided for @settingsSurfaceDeep.
  ///
  /// In en, this message translates to:
  /// **'Deep'**
  String get settingsSurfaceDeep;

  /// No description provided for @settingsSurfaceLight.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get settingsSurfaceLight;

  /// No description provided for @settingsSurfaceNeutral.
  ///
  /// In en, this message translates to:
  /// **'Neutral'**
  String get settingsSurfaceNeutral;

  /// No description provided for @settingsSurfaceInk.
  ///
  /// In en, this message translates to:
  /// **'Ink'**
  String get settingsSurfaceInk;

  /// No description provided for @appearanceAccentNeutral.
  ///
  /// In en, this message translates to:
  /// **'Neutral'**
  String get appearanceAccentNeutral;

  /// No description provided for @appearanceAccentSlate.
  ///
  /// In en, this message translates to:
  /// **'Slate'**
  String get appearanceAccentSlate;

  /// No description provided for @appearanceAccentIndigo.
  ///
  /// In en, this message translates to:
  /// **'Indigo'**
  String get appearanceAccentIndigo;

  /// No description provided for @appearanceAccentCyan.
  ///
  /// In en, this message translates to:
  /// **'Cyan'**
  String get appearanceAccentCyan;

  /// No description provided for @appearanceAccentEmerald.
  ///
  /// In en, this message translates to:
  /// **'Emerald'**
  String get appearanceAccentEmerald;

  /// No description provided for @appearanceAccentAmber.
  ///
  /// In en, this message translates to:
  /// **'Amber'**
  String get appearanceAccentAmber;

  /// No description provided for @appearanceAccentRose.
  ///
  /// In en, this message translates to:
  /// **'Rose'**
  String get appearanceAccentRose;

  /// No description provided for @surfaceChat.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get surfaceChat;

  /// No description provided for @surfaceConversations.
  ///
  /// In en, this message translates to:
  /// **'Chats'**
  String get surfaceConversations;

  /// No description provided for @surfaceVoice.
  ///
  /// In en, this message translates to:
  /// **'Voice'**
  String get surfaceVoice;

  /// No description provided for @surfaceLivestream.
  ///
  /// In en, this message translates to:
  /// **'Livestream'**
  String get surfaceLivestream;

  /// No description provided for @surfaceCustomerService.
  ///
  /// In en, this message translates to:
  /// **'Customer service'**
  String get surfaceCustomerService;

  /// No description provided for @surfaceTasks.
  ///
  /// In en, this message translates to:
  /// **'Tasks'**
  String get surfaceTasks;

  /// No description provided for @surfaceGroup.
  ///
  /// In en, this message translates to:
  /// **'Group'**
  String get surfaceGroup;

  /// No description provided for @surfaceDocument.
  ///
  /// In en, this message translates to:
  /// **'Document'**
  String get surfaceDocument;

  /// No description provided for @surfacePreviews.
  ///
  /// In en, this message translates to:
  /// **'Previews'**
  String get surfacePreviews;

  /// No description provided for @surfaceAgents.
  ///
  /// In en, this message translates to:
  /// **'Agents'**
  String get surfaceAgents;

  /// No description provided for @surfaceModels.
  ///
  /// In en, this message translates to:
  /// **'Models'**
  String get surfaceModels;

  /// No description provided for @surfaceModelDownload.
  ///
  /// In en, this message translates to:
  /// **'Model download'**
  String get surfaceModelDownload;

  /// No description provided for @surfaceModelOnboarding.
  ///
  /// In en, this message translates to:
  /// **'Model onboarding'**
  String get surfaceModelOnboarding;

  /// No description provided for @surfaceModelSettings.
  ///
  /// In en, this message translates to:
  /// **'Model settings'**
  String get surfaceModelSettings;

  /// No description provided for @surfaceMotionLibrary.
  ///
  /// In en, this message translates to:
  /// **'Motion library'**
  String get surfaceMotionLibrary;

  /// No description provided for @surfaceProviders.
  ///
  /// In en, this message translates to:
  /// **'Providers'**
  String get surfaceProviders;

  /// No description provided for @surfaceMcp.
  ///
  /// In en, this message translates to:
  /// **'MCP tools'**
  String get surfaceMcp;

  /// No description provided for @surfaceSkills.
  ///
  /// In en, this message translates to:
  /// **'Skills'**
  String get surfaceSkills;

  /// No description provided for @surfaceMemory.
  ///
  /// In en, this message translates to:
  /// **'Memory'**
  String get surfaceMemory;

  /// No description provided for @surfaceMemoryGraph.
  ///
  /// In en, this message translates to:
  /// **'Ontology graph'**
  String get surfaceMemoryGraph;

  /// No description provided for @surfaceResources.
  ///
  /// In en, this message translates to:
  /// **'Resources'**
  String get surfaceResources;

  /// No description provided for @surfacePromptSettings.
  ///
  /// In en, this message translates to:
  /// **'Prompts'**
  String get surfacePromptSettings;

  /// No description provided for @surfaceFlows.
  ///
  /// In en, this message translates to:
  /// **'Flows'**
  String get surfaceFlows;

  /// No description provided for @surfaceWorkflowStudio.
  ///
  /// In en, this message translates to:
  /// **'Workflow studio'**
  String get surfaceWorkflowStudio;

  /// No description provided for @surfaceWorkflowExperience.
  ///
  /// In en, this message translates to:
  /// **'Task experience'**
  String get surfaceWorkflowExperience;

  /// No description provided for @surfaceComputerUse.
  ///
  /// In en, this message translates to:
  /// **'Computer use'**
  String get surfaceComputerUse;

  /// No description provided for @surfaceJdmEditor.
  ///
  /// In en, this message translates to:
  /// **'Rule editor'**
  String get surfaceJdmEditor;

  /// No description provided for @surfaceProvisioning.
  ///
  /// In en, this message translates to:
  /// **'Device provisioning'**
  String get surfaceProvisioning;

  /// No description provided for @surfaceDiscovery.
  ///
  /// In en, this message translates to:
  /// **'Discovery'**
  String get surfaceDiscovery;

  /// No description provided for @surfaceLogs.
  ///
  /// In en, this message translates to:
  /// **'Logs'**
  String get surfaceLogs;

  /// No description provided for @surfaceTrace.
  ///
  /// In en, this message translates to:
  /// **'Trace'**
  String get surfaceTrace;

  /// No description provided for @surfaceEncephalon.
  ///
  /// In en, this message translates to:
  /// **'Brain'**
  String get surfaceEncephalon;

  /// No description provided for @surfaceSettings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get surfaceSettings;

  /// No description provided for @surfaceSetup.
  ///
  /// In en, this message translates to:
  /// **'Setup'**
  String get surfaceSetup;

  /// No description provided for @navSectionConverse.
  ///
  /// In en, this message translates to:
  /// **'Converse'**
  String get navSectionConverse;

  /// No description provided for @navSectionWork.
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get navSectionWork;

  /// No description provided for @navSectionCapability.
  ///
  /// In en, this message translates to:
  /// **'Capabilities'**
  String get navSectionCapability;

  /// No description provided for @navSectionMore.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get navSectionMore;

  /// No description provided for @navTabChat.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get navTabChat;

  /// No description provided for @navTabTasks.
  ///
  /// In en, this message translates to:
  /// **'Tasks'**
  String get navTabTasks;

  /// No description provided for @navTabCapability.
  ///
  /// In en, this message translates to:
  /// **'Capabilities'**
  String get navTabCapability;

  /// No description provided for @navTabMe.
  ///
  /// In en, this message translates to:
  /// **'Me'**
  String get navTabMe;

  /// No description provided for @settingsRenderTier.
  ///
  /// In en, this message translates to:
  /// **'Default render tier'**
  String get settingsRenderTier;

  /// No description provided for @settingsRenderTierDesc.
  ///
  /// In en, this message translates to:
  /// **'How message bodies are rendered by default: auto, full OpenUI, or plain text.'**
  String get settingsRenderTierDesc;

  /// No description provided for @renderTierAuto.
  ///
  /// In en, this message translates to:
  /// **'Auto'**
  String get renderTierAuto;

  /// No description provided for @renderTierOpenUi.
  ///
  /// In en, this message translates to:
  /// **'Full OpenUI'**
  String get renderTierOpenUi;

  /// No description provided for @renderTierText.
  ///
  /// In en, this message translates to:
  /// **'Plain text'**
  String get renderTierText;

  /// No description provided for @renderTierAutoDesc.
  ///
  /// In en, this message translates to:
  /// **'Today\'s behaviour: a plain chat stays unaffected.'**
  String get renderTierAutoDesc;

  /// No description provided for @renderTierOpenUiDesc.
  ///
  /// In en, this message translates to:
  /// **'Every turn asks the model to answer in OpenUI Lang; the reply is drawn as an interface.'**
  String get renderTierOpenUiDesc;

  /// No description provided for @renderTierTextDesc.
  ///
  /// In en, this message translates to:
  /// **'The body is treated as plain text and is never rendered as a program.'**
  String get renderTierTextDesc;

  /// No description provided for @chatRenderTierHint.
  ///
  /// In en, this message translates to:
  /// **'Which tier this turn uses. Tap to override it here; the default lives in Settings - Appearance.'**
  String get chatRenderTierHint;

  /// No description provided for @chatRenderTierSheetTitle.
  ///
  /// In en, this message translates to:
  /// **'Render tier'**
  String get chatRenderTierSheetTitle;

  /// No description provided for @chatRenderTierSheetDesc.
  ///
  /// In en, this message translates to:
  /// **'Override the render tier for this chat (later messages only).'**
  String get chatRenderTierSheetDesc;

  /// No description provided for @chatRenderTierFollowDefault.
  ///
  /// In en, this message translates to:
  /// **'Follow the default'**
  String get chatRenderTierFollowDefault;

  /// No description provided for @settingsGroupAppearance.
  ///
  /// In en, this message translates to:
  /// **'Appearance'**
  String get settingsGroupAppearance;

  /// No description provided for @settingsGroupVoice.
  ///
  /// In en, this message translates to:
  /// **'Voice & Accessibility'**
  String get settingsGroupVoice;

  /// No description provided for @settingsGroupRemote.
  ///
  /// In en, this message translates to:
  /// **'Connections & remote brain'**
  String get settingsGroupRemote;

  /// No description provided for @settingsGroupRemoteDesc.
  ///
  /// In en, this message translates to:
  /// **'Zero-trust role, device discovery, flows, identity and the brain runtime'**
  String get settingsGroupRemoteDesc;

  /// No description provided for @settingsGroupMemory.
  ///
  /// In en, this message translates to:
  /// **'Memory'**
  String get settingsGroupMemory;

  /// No description provided for @settingsGroupMemoryDesc.
  ///
  /// In en, this message translates to:
  /// **'Where long-term memory lives, how long it is kept, and a full reset'**
  String get settingsGroupMemoryDesc;

  /// No description provided for @settingsGroupDiagnostics.
  ///
  /// In en, this message translates to:
  /// **'System & diagnostics'**
  String get settingsGroupDiagnostics;

  /// No description provided for @settingsGroupDiagnosticsDesc.
  ///
  /// In en, this message translates to:
  /// **'Runtime status, logs and less-used options'**
  String get settingsGroupDiagnosticsDesc;

  /// No description provided for @identityTitle.
  ///
  /// In en, this message translates to:
  /// **'Identity'**
  String get identityTitle;

  /// No description provided for @identityTitleDesc.
  ///
  /// In en, this message translates to:
  /// **'Who this device is, and which memory it reads and writes'**
  String get identityTitleDesc;

  /// No description provided for @identityCurrentTitle.
  ///
  /// In en, this message translates to:
  /// **'Who you are'**
  String get identityCurrentTitle;

  /// No description provided for @identityCurrentDesc.
  ///
  /// In en, this message translates to:
  /// **'The brain decides the tenant — the persona it reports is the memory isolation unit.'**
  String get identityCurrentDesc;

  /// No description provided for @identityPrincipal.
  ///
  /// In en, this message translates to:
  /// **'Person'**
  String get identityPrincipal;

  /// No description provided for @identityPersona.
  ///
  /// In en, this message translates to:
  /// **'Persona'**
  String get identityPersona;

  /// No description provided for @identityDevice.
  ///
  /// In en, this message translates to:
  /// **'Device'**
  String get identityDevice;

  /// No description provided for @identityTenant.
  ///
  /// In en, this message translates to:
  /// **'Memory bucket'**
  String get identityTenant;

  /// No description provided for @identityNobody.
  ///
  /// In en, this message translates to:
  /// **'(nobody behind this)'**
  String get identityNobody;

  /// No description provided for @identityExportTitle.
  ///
  /// In en, this message translates to:
  /// **'Export account'**
  String get identityExportTitle;

  /// No description provided for @identityExportDesc.
  ///
  /// In en, this message translates to:
  /// **'Take the account key to another device and import it — both sides become the same person, writing into the same memory.'**
  String get identityExportDesc;

  /// No description provided for @identityExportAction.
  ///
  /// In en, this message translates to:
  /// **'Export account key'**
  String get identityExportAction;

  /// No description provided for @identityExportActionDesc.
  ///
  /// In en, this message translates to:
  /// **'The account key IS the identity — whoever holds it is that person.'**
  String get identityExportActionDesc;

  /// No description provided for @identityExportFailed.
  ///
  /// In en, this message translates to:
  /// **'Export failed — the brain may not be running yet.'**
  String get identityExportFailed;

  /// No description provided for @identityImportTitle.
  ///
  /// In en, this message translates to:
  /// **'Import account'**
  String get identityImportTitle;

  /// No description provided for @identityImportDesc.
  ///
  /// In en, this message translates to:
  /// **'Paste an account key exported from another device — this device becomes that person.'**
  String get identityImportDesc;

  /// No description provided for @identityImportAction.
  ///
  /// In en, this message translates to:
  /// **'Import it'**
  String get identityImportAction;

  /// No description provided for @identityImportActionDesc.
  ///
  /// In en, this message translates to:
  /// **'Import takes effect immediately, no brain restart.'**
  String get identityImportActionDesc;

  /// No description provided for @identityImportPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Account key'**
  String get identityImportPlaceholder;

  /// No description provided for @identityImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Import failed — the key is invalid, or the brain refused it.'**
  String get identityImportFailed;

  /// No description provided for @identityImportDone.
  ///
  /// In en, this message translates to:
  /// **'Imported — this device is that person now.'**
  String get identityImportDone;

  /// No description provided for @identityCopy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get identityCopy;

  /// No description provided for @identityCopied.
  ///
  /// In en, this message translates to:
  /// **'Copied to clipboard'**
  String get identityCopied;

  /// No description provided for @settingsAdvancedLogs.
  ///
  /// In en, this message translates to:
  /// **'Logs'**
  String get settingsAdvancedLogs;

  /// No description provided for @settingsAdvancedRuntime.
  ///
  /// In en, this message translates to:
  /// **'Runtime status'**
  String get settingsAdvancedRuntime;

  /// No description provided for @settingsAdvancedRuntimeDesc.
  ///
  /// In en, this message translates to:
  /// **'Memory usage, service status and background keep-alive'**
  String get settingsAdvancedRuntimeDesc;

  /// No description provided for @settingsAppInfo.
  ///
  /// In en, this message translates to:
  /// **'App info'**
  String get settingsAppInfo;

  /// No description provided for @settingsAppInfoDesc.
  ///
  /// In en, this message translates to:
  /// **'The installed app version and build facts'**
  String get settingsAppInfoDesc;

  /// No description provided for @settingsAppInfoVersion.
  ///
  /// In en, this message translates to:
  /// **'App version'**
  String get settingsAppInfoVersion;

  /// No description provided for @settingsAppInfoBuildTime.
  ///
  /// In en, this message translates to:
  /// **'Build time'**
  String get settingsAppInfoBuildTime;

  /// No description provided for @settingsAppInfoCommit.
  ///
  /// In en, this message translates to:
  /// **'Build commit'**
  String get settingsAppInfoCommit;

  /// No description provided for @settingsAppInfoPlatform.
  ///
  /// In en, this message translates to:
  /// **'Platform'**
  String get settingsAppInfoPlatform;

  /// No description provided for @settingsAppInfoUnreadable.
  ///
  /// In en, this message translates to:
  /// **'App info unavailable — the host bridge did not answer.'**
  String get settingsAppInfoUnreadable;

  /// No description provided for @settingsBackendAdminTokenHint.
  ///
  /// In en, this message translates to:
  /// **'leave blank for the embedded brain (fill in for an external one)'**
  String get settingsBackendAdminTokenHint;

  /// No description provided for @settingsBackendShadowKeyHint.
  ///
  /// In en, this message translates to:
  /// **'shadow key of an external encephalon (leave blank if there is none)'**
  String get settingsBackendShadowKeyHint;

  /// No description provided for @settingsDangerZone.
  ///
  /// In en, this message translates to:
  /// **'Danger Zone'**
  String get settingsDangerZone;

  /// No description provided for @settingsDangerZoneDesc.
  ///
  /// In en, this message translates to:
  /// **'These actions cannot be undone. Use with care.'**
  String get settingsDangerZoneDesc;

  /// No description provided for @resetEngineDesc.
  ///
  /// In en, this message translates to:
  /// **'Reinitialize the engine'**
  String get resetEngineDesc;

  /// No description provided for @resetEngineConfirmDesc.
  ///
  /// In en, this message translates to:
  /// **'Resetting reinitializes the runtime and discards unsaved chat history. This cannot be undone.'**
  String get resetEngineConfirmDesc;

  /// No description provided for @resetEngineConfirm.
  ///
  /// In en, this message translates to:
  /// **'Reset'**
  String get resetEngineConfirm;

  /// No description provided for @encephalonFlowsDesc.
  ///
  /// In en, this message translates to:
  /// **'Browse and run brain flows'**
  String get encephalonFlowsDesc;

  /// No description provided for @flowRunCompleted.
  ///
  /// In en, this message translates to:
  /// **'Run completed'**
  String get flowRunCompleted;

  /// No description provided for @flowRunPaused.
  ///
  /// In en, this message translates to:
  /// **'This run paused — it is waiting for your answer:'**
  String get flowRunPaused;

  /// No description provided for @flowRunCancelled.
  ///
  /// In en, this message translates to:
  /// **'This run was abandoned.'**
  String get flowRunCancelled;

  /// No description provided for @flowAnswer.
  ///
  /// In en, this message translates to:
  /// **'Answer'**
  String get flowAnswer;

  /// No description provided for @flowAbandon.
  ///
  /// In en, this message translates to:
  /// **'Abandon'**
  String get flowAbandon;

  /// No description provided for @flowAnswerPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Type your answer…'**
  String get flowAnswerPlaceholder;

  /// No description provided for @settingsThemeModeLight.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get settingsThemeModeLight;

  /// No description provided for @settingsThemeModeDark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get settingsThemeModeDark;

  /// No description provided for @settingsThemeModeSystem.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get settingsThemeModeSystem;

  /// No description provided for @settingsDialogBackgroundDesc.
  ///
  /// In en, this message translates to:
  /// **'Override the background of dialogs and panels.'**
  String get settingsDialogBackgroundDesc;

  /// No description provided for @settingsBackground.
  ///
  /// In en, this message translates to:
  /// **'Background'**
  String get settingsBackground;

  /// No description provided for @settingsBackgroundDesc.
  ///
  /// In en, this message translates to:
  /// **'Chat wallpaper and dialog backdrop color.'**
  String get settingsBackgroundDesc;

  /// No description provided for @settingsAccentCustom.
  ///
  /// In en, this message translates to:
  /// **'Custom'**
  String get settingsAccentCustom;

  /// No description provided for @settingsAccentCustomPick.
  ///
  /// In en, this message translates to:
  /// **'Custom color…'**
  String get settingsAccentCustomPick;

  /// No description provided for @settingsAccentHue.
  ///
  /// In en, this message translates to:
  /// **'Hue'**
  String get settingsAccentHue;

  /// No description provided for @settingsAccentSat.
  ///
  /// In en, this message translates to:
  /// **'Saturation'**
  String get settingsAccentSat;

  /// No description provided for @settingsAccentLight.
  ///
  /// In en, this message translates to:
  /// **'Lightness'**
  String get settingsAccentLight;

  /// No description provided for @settingsAccentApply.
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get settingsAccentApply;

  /// No description provided for @settingsChatBackground.
  ///
  /// In en, this message translates to:
  /// **'Chat background'**
  String get settingsChatBackground;

  /// No description provided for @settingsChatBackgroundDesc.
  ///
  /// In en, this message translates to:
  /// **'Pick a background image for the chat page.'**
  String get settingsChatBackgroundDesc;

  /// No description provided for @settingsChatBackgroundPick.
  ///
  /// In en, this message translates to:
  /// **'Choose image'**
  String get settingsChatBackgroundPick;

  /// No description provided for @settingsChatBackgroundClear.
  ///
  /// In en, this message translates to:
  /// **'Clear'**
  String get settingsChatBackgroundClear;

  /// No description provided for @settingsChatBackgroundFromChat.
  ///
  /// In en, this message translates to:
  /// **'From this chat'**
  String get settingsChatBackgroundFromChat;

  /// No description provided for @settingsChatBackgroundFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed to set background: {error}'**
  String settingsChatBackgroundFailed(String error);

  /// No description provided for @settingsConfigSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Not saved: {error}'**
  String settingsConfigSaveFailed(String error);

  /// No description provided for @surfaceA2ui.
  ///
  /// In en, this message translates to:
  /// **'Generative UI'**
  String get surfaceA2ui;

  /// No description provided for @surfaceIdentity.
  ///
  /// In en, this message translates to:
  /// **'Identity'**
  String get surfaceIdentity;

  /// No description provided for @a2uiNoConnection.
  ///
  /// In en, this message translates to:
  /// **'Not connected to the brain'**
  String get a2uiNoConnection;

  /// No description provided for @a2uiWaiting.
  ///
  /// In en, this message translates to:
  /// **'Connecting to the brain…'**
  String get a2uiWaiting;

  /// No description provided for @a2uiNoSurface.
  ///
  /// In en, this message translates to:
  /// **'Connected, but the brain produced no surface'**
  String get a2uiNoSurface;

  /// No description provided for @a2uiSurfaceHint.
  ///
  /// In en, this message translates to:
  /// **'The surface drawn by the brain will appear here'**
  String get a2uiSurfaceHint;

  /// No description provided for @ttsEngineRust.
  ///
  /// In en, this message translates to:
  /// **'Rust'**
  String get ttsEngineRust;

  /// No description provided for @logsExported.
  ///
  /// In en, this message translates to:
  /// **'Logs exported to {path}'**
  String logsExported(String path);

  /// No description provided for @askA2ui.
  ///
  /// In en, this message translates to:
  /// **'Ask the brain to draw...'**
  String get askA2ui;

  /// No description provided for @a2uiSurfaceReportTasks.
  ///
  /// In en, this message translates to:
  /// **'Expanded the task board.'**
  String get a2uiSurfaceReportTasks;

  /// No description provided for @a2uiSurfaceReportAgents.
  ///
  /// In en, this message translates to:
  /// **'Expanded the agent list.'**
  String get a2uiSurfaceReportAgents;

  /// No description provided for @a2uiSurfaceReportNoSurface.
  ///
  /// In en, this message translates to:
  /// **'The brain did not draw an interface this time.'**
  String get a2uiSurfaceReportNoSurface;

  /// No description provided for @a2uiSurfaceReportNoSurfaceSaid.
  ///
  /// In en, this message translates to:
  /// **'The brain did not draw an interface this time. It said: {words}'**
  String a2uiSurfaceReportNoSurfaceSaid(String words);

  /// No description provided for @settingsGroupCapabilities.
  ///
  /// In en, this message translates to:
  /// **'Capabilities'**
  String get settingsGroupCapabilities;

  /// No description provided for @memoryStorageTitle.
  ///
  /// In en, this message translates to:
  /// **'Memory storage'**
  String get memoryStorageTitle;

  /// No description provided for @memoryStorageDesc.
  ///
  /// In en, this message translates to:
  /// **'Where long-term memory lives (local directory / S3-compatible / Alibaba OSS)'**
  String get memoryStorageDesc;

  /// No description provided for @memoryStorageBackendLocal.
  ///
  /// In en, this message translates to:
  /// **'Local'**
  String get memoryStorageBackendLocal;

  /// No description provided for @memoryStorageBackendS3.
  ///
  /// In en, this message translates to:
  /// **'S3-compatible'**
  String get memoryStorageBackendS3;

  /// No description provided for @memoryStorageBackendRustfs.
  ///
  /// In en, this message translates to:
  /// **'RustFS'**
  String get memoryStorageBackendRustfs;

  /// No description provided for @memoryStorageInvalidRustfsEndpoint.
  ///
  /// In en, this message translates to:
  /// **'RustFS needs an endpoint (e.g. http://127.0.0.1:9000)'**
  String get memoryStorageInvalidRustfsEndpoint;

  /// No description provided for @memoryStorageDefaultRootHint.
  ///
  /// In en, this message translates to:
  /// **'Leave empty to use the default location: {path}'**
  String memoryStorageDefaultRootHint(String path);

  /// No description provided for @memoryStorageCopyIfNotExists.
  ///
  /// In en, this message translates to:
  /// **'copy_if_not_exists'**
  String get memoryStorageCopyIfNotExists;

  /// No description provided for @memoryStorageCopyIfNotExistsHint.
  ///
  /// In en, this message translates to:
  /// **'Header for create-if-not-exists copies (RustFS: header: if-none-match: *; AWS S3 does not support it — leave empty)'**
  String get memoryStorageCopyIfNotExistsHint;

  /// No description provided for @memoryStorageBackendOss.
  ///
  /// In en, this message translates to:
  /// **'Alibaba OSS'**
  String get memoryStorageBackendOss;

  /// No description provided for @memoryStorageLocation.
  ///
  /// In en, this message translates to:
  /// **'Location'**
  String get memoryStorageLocation;

  /// No description provided for @memoryStorageLocationLocalHint.
  ///
  /// In en, this message translates to:
  /// **'Absolute path of a local directory'**
  String get memoryStorageLocationLocalHint;

  /// No description provided for @memoryStorageLocationRemoteHint.
  ///
  /// In en, this message translates to:
  /// **'Like s3://bucket/prefix or oss://bucket/prefix'**
  String get memoryStorageLocationRemoteHint;

  /// No description provided for @memoryStorageEndpoint.
  ///
  /// In en, this message translates to:
  /// **'Endpoint'**
  String get memoryStorageEndpoint;

  /// No description provided for @memoryStorageEndpointHint.
  ///
  /// In en, this message translates to:
  /// **'For a self-hosted store or a non-default region; required for OSS'**
  String get memoryStorageEndpointHint;

  /// No description provided for @memoryStorageRegion.
  ///
  /// In en, this message translates to:
  /// **'Region'**
  String get memoryStorageRegion;

  /// No description provided for @memoryStorageAccessKey.
  ///
  /// In en, this message translates to:
  /// **'Access Key'**
  String get memoryStorageAccessKey;

  /// No description provided for @memoryStorageSecretKey.
  ///
  /// In en, this message translates to:
  /// **'Secret Key'**
  String get memoryStorageSecretKey;

  /// No description provided for @memoryStorageSecretHint.
  ///
  /// In en, this message translates to:
  /// **'Shown as *** when configured (saving it unchanged keeps the value)'**
  String get memoryStorageSecretHint;

  /// No description provided for @memoryStorageAllowHttp.
  ///
  /// In en, this message translates to:
  /// **'Allow an HTTP endpoint (self-hosted store on the LAN)'**
  String get memoryStorageAllowHttp;

  /// No description provided for @memoryStorageSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get memoryStorageSave;

  /// No description provided for @memoryStorageSaving.
  ///
  /// In en, this message translates to:
  /// **'Saving…'**
  String get memoryStorageSaving;

  /// No description provided for @memoryStorageSavedPending.
  ///
  /// In en, this message translates to:
  /// **'Saved — takes effect after the brain restarts'**
  String get memoryStorageSavedPending;

  /// No description provided for @memoryStorageConfigured.
  ///
  /// In en, this message translates to:
  /// **'Configured'**
  String get memoryStorageConfigured;

  /// No description provided for @memoryStorageNotConfigured.
  ///
  /// In en, this message translates to:
  /// **'Not configured (default location)'**
  String get memoryStorageNotConfigured;

  /// No description provided for @memoryStorageUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Cannot reach the control plane'**
  String get memoryStorageUnreadable;

  /// No description provided for @memoryStorageRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get memoryStorageRetry;

  /// No description provided for @memoryStorageBuildHint.
  ///
  /// In en, this message translates to:
  /// **'Note: the default build does not include the memory system (needs a mobile-memory build); a setting here only applies in such a build'**
  String get memoryStorageBuildHint;

  /// No description provided for @memoryStoragePendingHint.
  ///
  /// In en, this message translates to:
  /// **'⚠️ The storage location is read once at boot — saving takes effect only after a restart'**
  String get memoryStoragePendingHint;

  /// No description provided for @memoryStorageMigrationHint.
  ///
  /// In en, this message translates to:
  /// **'⚠️ Changing the location migrates the existing memories (copy first, then switch; old data removed). Chat and memory operations pause while it runs — keep the app open'**
  String get memoryStorageMigrationHint;

  /// No description provided for @memoryStorageMigrationTitle.
  ///
  /// In en, this message translates to:
  /// **'Migrating the memory store'**
  String get memoryStorageMigrationTitle;

  /// No description provided for @memoryStorageMigrationRunningHint.
  ///
  /// In en, this message translates to:
  /// **'Moving memories, chat history and graph data to the new location. Please don\'t use the app; if it is closed mid-way, the migration resumes next time'**
  String get memoryStorageMigrationRunningHint;

  /// No description provided for @memoryStorageMigrationFailedHint.
  ///
  /// In en, this message translates to:
  /// **'The migration did not finish. Your existing data is untouched — retry or abort'**
  String get memoryStorageMigrationFailedHint;

  /// No description provided for @memoryStorageMigrationDatasets.
  ///
  /// In en, this message translates to:
  /// **'Datasets {done}/{total}'**
  String memoryStorageMigrationDatasets(int done, int total);

  /// No description provided for @memoryStorageMigrationCurrent.
  ///
  /// In en, this message translates to:
  /// **'Copying: {name}'**
  String memoryStorageMigrationCurrent(String name);

  /// No description provided for @memoryStorageMigrationAbort.
  ///
  /// In en, this message translates to:
  /// **'Abort and keep the old store'**
  String get memoryStorageMigrationAbort;

  /// No description provided for @memoryStorageMigrationRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get memoryStorageMigrationRetry;

  /// No description provided for @memoryStorageMigrationRestarting.
  ///
  /// In en, this message translates to:
  /// **'Migration complete — restarting the brain…'**
  String get memoryStorageMigrationRestarting;

  /// No description provided for @memoryStorageInvalidLocation.
  ///
  /// In en, this message translates to:
  /// **'The location cannot be empty'**
  String get memoryStorageInvalidLocation;

  /// No description provided for @memoryStorageInvalidScheme.
  ///
  /// In en, this message translates to:
  /// **'The location must start with {scheme}'**
  String memoryStorageInvalidScheme(String scheme);

  /// No description provided for @memoryStorageInvalidOssEndpoint.
  ///
  /// In en, this message translates to:
  /// **'OSS requires an endpoint'**
  String get memoryStorageInvalidOssEndpoint;

  /// No description provided for @settingsGroupCapabilitiesDesc.
  ///
  /// In en, this message translates to:
  /// **'You decide what the model may read on this phone, item by item'**
  String get settingsGroupCapabilitiesDesc;

  /// No description provided for @capabilityCalendarRead.
  ///
  /// In en, this message translates to:
  /// **'Read calendar'**
  String get capabilityCalendarRead;

  /// No description provided for @capabilityCalendarWrite.
  ///
  /// In en, this message translates to:
  /// **'Write calendar'**
  String get capabilityCalendarWrite;

  /// No description provided for @capabilityContacts.
  ///
  /// In en, this message translates to:
  /// **'Read contacts'**
  String get capabilityContacts;

  /// No description provided for @capabilitySms.
  ///
  /// In en, this message translates to:
  /// **'Read SMS'**
  String get capabilitySms;

  /// No description provided for @capabilityPhotos.
  ///
  /// In en, this message translates to:
  /// **'Read photos'**
  String get capabilityPhotos;

  /// No description provided for @capabilityMediaGenerate.
  ///
  /// In en, this message translates to:
  /// **'Generate images and videos'**
  String get capabilityMediaGenerate;

  /// No description provided for @capabilityAuthAsk.
  ///
  /// In en, this message translates to:
  /// **'Ask every time'**
  String get capabilityAuthAsk;

  /// No description provided for @capabilityAuthFull.
  ///
  /// In en, this message translates to:
  /// **'Full access'**
  String get capabilityAuthFull;

  /// No description provided for @capabilityAuthDisabled.
  ///
  /// In en, this message translates to:
  /// **'Disabled'**
  String get capabilityAuthDisabled;

  /// No description provided for @capabilityAuthAskDesc.
  ///
  /// In en, this message translates to:
  /// **'Ask before every call'**
  String get capabilityAuthAskDesc;

  /// No description provided for @capabilityAuthAskMobileUseDesc.
  ///
  /// In en, this message translates to:
  /// **'Ask once per task round; inside sensitive apps (e.g. payment) every step asks again'**
  String get capabilityAuthAskMobileUseDesc;

  /// No description provided for @capabilityAuthFullDesc.
  ///
  /// In en, this message translates to:
  /// **'No per-call prompt'**
  String get capabilityAuthFullDesc;

  /// No description provided for @capabilityAuthDisabledDesc.
  ///
  /// In en, this message translates to:
  /// **'The model cannot see this capability'**
  String get capabilityAuthDisabledDesc;

  /// No description provided for @capabilitySystemGranted.
  ///
  /// In en, this message translates to:
  /// **'System permission granted'**
  String get capabilitySystemGranted;

  /// No description provided for @capabilitySystemMissing.
  ///
  /// In en, this message translates to:
  /// **'System permission not granted'**
  String get capabilitySystemMissing;

  /// No description provided for @capabilityRejectedDisabled.
  ///
  /// In en, this message translates to:
  /// **'This capability has been disabled in settings'**
  String get capabilityRejectedDisabled;

  /// No description provided for @capabilityUnsupportedPlatform.
  ///
  /// In en, this message translates to:
  /// **'Not supported on this platform'**
  String get capabilityUnsupportedPlatform;

  /// No description provided for @capabilityNoSystemPermission.
  ///
  /// In en, this message translates to:
  /// **'No system permission for this capability'**
  String get capabilityNoSystemPermission;

  /// No description provided for @capabilityMobileUse.
  ///
  /// In en, this message translates to:
  /// **'Phone control'**
  String get capabilityMobileUse;

  /// No description provided for @capabilityRequestMediaGenerate.
  ///
  /// In en, this message translates to:
  /// **'to generate an image or a video (this uses your model quota)'**
  String get capabilityRequestMediaGenerate;

  /// No description provided for @capabilityArgMediaGenerate.
  ///
  /// In en, this message translates to:
  /// **'the picture it wants to make: {prompt}'**
  String capabilityArgMediaGenerate(String prompt);

  /// No description provided for @capabilityArgMediaGenerateEmpty.
  ///
  /// In en, this message translates to:
  /// **'an image or a video (no prompt given)'**
  String get capabilityArgMediaGenerateEmpty;

  /// No description provided for @capabilityRequestMobileUse.
  ///
  /// In en, this message translates to:
  /// **'to control this phone'**
  String get capabilityRequestMobileUse;

  /// No description provided for @capabilityRequestMobileReadScreen.
  ///
  /// In en, this message translates to:
  /// **'to read what is currently on this phone screen'**
  String get capabilityRequestMobileReadScreen;

  /// No description provided for @capabilityRequestMobileTap.
  ///
  /// In en, this message translates to:
  /// **'to tap a point on this phone screen'**
  String get capabilityRequestMobileTap;

  /// No description provided for @capabilityRequestMobileLongPress.
  ///
  /// In en, this message translates to:
  /// **'to press and hold a point on this phone screen'**
  String get capabilityRequestMobileLongPress;

  /// No description provided for @capabilityRequestMobileSwipe.
  ///
  /// In en, this message translates to:
  /// **'to swipe on this phone screen'**
  String get capabilityRequestMobileSwipe;

  /// No description provided for @capabilityRequestMobileFindAndClick.
  ///
  /// In en, this message translates to:
  /// **'to click a control on this phone screen by its text'**
  String get capabilityRequestMobileFindAndClick;

  /// No description provided for @capabilityRequestMobileGlobalAction.
  ///
  /// In en, this message translates to:
  /// **'to trigger a system action on this phone'**
  String get capabilityRequestMobileGlobalAction;

  /// No description provided for @capabilityArgMobilePoint.
  ///
  /// In en, this message translates to:
  /// **'at {x}, {y}'**
  String capabilityArgMobilePoint(String x, String y);

  /// No description provided for @capabilityArgMobileSwipe.
  ///
  /// In en, this message translates to:
  /// **'from {x1}, {y1} to {x2}, {y2}'**
  String capabilityArgMobileSwipe(String x1, String y1, String x2, String y2);

  /// No description provided for @capabilityArgMobileText.
  ///
  /// In en, this message translates to:
  /// **'text \"{text}\"'**
  String capabilityArgMobileText(String text);

  /// No description provided for @capabilityArgMobileAction.
  ///
  /// In en, this message translates to:
  /// **'action: {action}'**
  String capabilityArgMobileAction(String action);

  /// No description provided for @capabilityServiceGranted.
  ///
  /// In en, this message translates to:
  /// **'Accessibility service enabled'**
  String get capabilityServiceGranted;

  /// No description provided for @capabilityServiceMissing.
  ///
  /// In en, this message translates to:
  /// **'Accessibility service not enabled'**
  String get capabilityServiceMissing;

  /// No description provided for @capabilityGrantService.
  ///
  /// In en, this message translates to:
  /// **'Enable'**
  String get capabilityGrantService;

  /// No description provided for @capabilityIntentAction.
  ///
  /// In en, this message translates to:
  /// **'Quick actions'**
  String get capabilityIntentAction;

  /// No description provided for @capabilityRequestIntentAction.
  ///
  /// In en, this message translates to:
  /// **'Run a quick action on this phone'**
  String get capabilityRequestIntentAction;

  /// No description provided for @capabilityRequestIntentSendEmail.
  ///
  /// In en, this message translates to:
  /// **'Open the mail app on this phone with a new message draft'**
  String get capabilityRequestIntentSendEmail;

  /// No description provided for @capabilityRequestIntentCreateContact.
  ///
  /// In en, this message translates to:
  /// **'Open the contacts app on this phone to add a new contact'**
  String get capabilityRequestIntentCreateContact;

  /// No description provided for @capabilityRequestIntentCreateCalendarEvent.
  ///
  /// In en, this message translates to:
  /// **'Open the calendar app on this phone to add a new event'**
  String get capabilityRequestIntentCreateCalendarEvent;

  /// No description provided for @capabilityRequestIntentShowOnMap.
  ///
  /// In en, this message translates to:
  /// **'Open a map app on this phone to find a place'**
  String get capabilityRequestIntentShowOnMap;

  /// No description provided for @capabilityRequestIntentOpenWifiSettings.
  ///
  /// In en, this message translates to:
  /// **'Open the Wi-Fi settings page on this phone'**
  String get capabilityRequestIntentOpenWifiSettings;

  /// No description provided for @conversationToolIntentEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get conversationToolIntentEmail;

  /// No description provided for @conversationToolIntentContact.
  ///
  /// In en, this message translates to:
  /// **'New contact'**
  String get conversationToolIntentContact;

  /// No description provided for @conversationToolIntentCalendar.
  ///
  /// In en, this message translates to:
  /// **'New event'**
  String get conversationToolIntentCalendar;

  /// No description provided for @conversationToolIntentMap.
  ///
  /// In en, this message translates to:
  /// **'Map'**
  String get conversationToolIntentMap;

  /// No description provided for @conversationToolIntentWifi.
  ///
  /// In en, this message translates to:
  /// **'Wi-Fi'**
  String get conversationToolIntentWifi;

  /// No description provided for @capabilityArgIntentEmail.
  ///
  /// In en, this message translates to:
  /// **'To: {to}'**
  String capabilityArgIntentEmail(String to);

  /// No description provided for @capabilityArgIntentContact.
  ///
  /// In en, this message translates to:
  /// **'Contact: {name}'**
  String capabilityArgIntentContact(String name);

  /// No description provided for @capabilityArgIntentCalendar.
  ///
  /// In en, this message translates to:
  /// **'Event: {title}'**
  String capabilityArgIntentCalendar(String title);

  /// No description provided for @capabilityArgIntentMap.
  ///
  /// In en, this message translates to:
  /// **'Looking for: {query}'**
  String capabilityArgIntentMap(String query);

  /// No description provided for @capabilityArgIntentWifi.
  ///
  /// In en, this message translates to:
  /// **'Open the Wi-Fi settings page'**
  String get capabilityArgIntentWifi;

  /// No description provided for @toolCallAllow.
  ///
  /// In en, this message translates to:
  /// **'Allow'**
  String get toolCallAllow;

  /// No description provided for @toolCallDeny.
  ///
  /// In en, this message translates to:
  /// **'Deny'**
  String get toolCallDeny;

  /// No description provided for @capabilityRequestCalendarRead.
  ///
  /// In en, this message translates to:
  /// **'Read calendar events on this phone'**
  String get capabilityRequestCalendarRead;

  /// No description provided for @capabilityRequestCalendarWrite.
  ///
  /// In en, this message translates to:
  /// **'Write an event to the calendar on this phone'**
  String get capabilityRequestCalendarWrite;

  /// No description provided for @capabilityRequestContacts.
  ///
  /// In en, this message translates to:
  /// **'Read the contacts on this phone'**
  String get capabilityRequestContacts;

  /// No description provided for @capabilityRequestSms.
  ///
  /// In en, this message translates to:
  /// **'Read the SMS messages on this phone'**
  String get capabilityRequestSms;

  /// No description provided for @capabilityRequestPhotos.
  ///
  /// In en, this message translates to:
  /// **'Read photo information from this phone'**
  String get capabilityRequestPhotos;

  /// No description provided for @capabilityArgTimeRange.
  ///
  /// In en, this message translates to:
  /// **'{from} ~ {to}'**
  String capabilityArgTimeRange(String from, String to);

  /// No description provided for @capabilityArgTimeRangeDefault.
  ///
  /// In en, this message translates to:
  /// **'the next 7 days'**
  String get capabilityArgTimeRangeDefault;

  /// No description provided for @capabilityArgTitle.
  ///
  /// In en, this message translates to:
  /// **'Title “{title}”'**
  String capabilityArgTitle(String title);

  /// No description provided for @capabilityArgStartAt.
  ///
  /// In en, this message translates to:
  /// **'starting {time}'**
  String capabilityArgStartAt(String time);

  /// No description provided for @capabilityArgKeyword.
  ///
  /// In en, this message translates to:
  /// **'name contains “{query}”'**
  String capabilityArgKeyword(String query);

  /// No description provided for @capabilityArgContactsHead.
  ///
  /// In en, this message translates to:
  /// **'the first {count} contacts'**
  String capabilityArgContactsHead(String count);

  /// No description provided for @capabilityArgRecentSms.
  ///
  /// In en, this message translates to:
  /// **'the most recent {count} messages'**
  String capabilityArgRecentSms(String count);

  /// No description provided for @capabilityArgRecentPhotos.
  ///
  /// In en, this message translates to:
  /// **'the most recent {count} photos'**
  String capabilityArgRecentPhotos(String count);

  /// No description provided for @capabilityLocation.
  ///
  /// In en, this message translates to:
  /// **'Location'**
  String get capabilityLocation;

  /// No description provided for @capabilityRequestLocation.
  ///
  /// In en, this message translates to:
  /// **'to read your phone\'s approximate location (city-level, used for weather and similar)'**
  String get capabilityRequestLocation;

  /// No description provided for @capabilityArgCurrentLocation.
  ///
  /// In en, this message translates to:
  /// **'this phone\'s approximate location'**
  String get capabilityArgCurrentLocation;

  /// No description provided for @capabilityLocationPurpose.
  ///
  /// In en, this message translates to:
  /// **'Used for weather and similar; city-level only, never an exact track'**
  String get capabilityLocationPurpose;

  /// No description provided for @capabilityLocationDataTitle.
  ///
  /// In en, this message translates to:
  /// **'Clear collected location data'**
  String get capabilityLocationDataTitle;

  /// No description provided for @capabilityLocationDataDesc.
  ///
  /// In en, this message translates to:
  /// **'A location reading is kept in memory only and never written to disk; a location asked for in a chat stays in that conversation'**
  String get capabilityLocationDataDesc;

  /// No description provided for @capabilityLocationDataCleared.
  ///
  /// In en, this message translates to:
  /// **'Cleared the location data kept on this device (nothing is ever written to disk)'**
  String get capabilityLocationDataCleared;

  /// No description provided for @capabilityNotificationsRead.
  ///
  /// In en, this message translates to:
  /// **'Read notifications'**
  String get capabilityNotificationsRead;

  /// No description provided for @capabilityRequestNotificationsRead.
  ///
  /// In en, this message translates to:
  /// **'to read recent notifications on this device'**
  String get capabilityRequestNotificationsRead;

  /// No description provided for @capabilityArgRecentNotifications.
  ///
  /// In en, this message translates to:
  /// **'the most recent {count} notifications'**
  String capabilityArgRecentNotifications(String count);

  /// No description provided for @capabilityListenerGranted.
  ///
  /// In en, this message translates to:
  /// **'notification access granted'**
  String get capabilityListenerGranted;

  /// No description provided for @capabilityListenerMissing.
  ///
  /// In en, this message translates to:
  /// **'notification access not granted, tap to enable'**
  String get capabilityListenerMissing;

  /// No description provided for @capabilityGrantSystemPermission.
  ///
  /// In en, this message translates to:
  /// **'Grant'**
  String get capabilityGrantSystemPermission;

  /// No description provided for @capabilityGrantSucceeded.
  ///
  /// In en, this message translates to:
  /// **'Granted'**
  String get capabilityGrantSucceeded;

  /// No description provided for @capabilityGrantDenied.
  ///
  /// In en, this message translates to:
  /// **'Permission denied'**
  String get capabilityGrantDenied;

  /// No description provided for @capabilityGrantNeedsSettingsTitle.
  ///
  /// In en, this message translates to:
  /// **'The system will not ask again'**
  String get capabilityGrantNeedsSettingsTitle;

  /// No description provided for @capabilityGrantNeedsSettingsBody.
  ///
  /// In en, this message translates to:
  /// **'Needs to be turned on in system settings'**
  String get capabilityGrantNeedsSettingsBody;

  /// No description provided for @capabilityGrantGoToSettings.
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get capabilityGrantGoToSettings;

  /// No description provided for @capabilityPermissionRequired.
  ///
  /// In en, this message translates to:
  /// **'System permission needed: {permission}'**
  String capabilityPermissionRequired(String permission);

  /// No description provided for @capabilityPermissionRequiredAccessibility.
  ///
  /// In en, this message translates to:
  /// **'the accessibility service (phone control)'**
  String get capabilityPermissionRequiredAccessibility;

  /// No description provided for @capabilityDeclarationMismatch.
  ///
  /// In en, this message translates to:
  /// **'Permission declaration does not match: the model declared {declared}, but this tool really needs {required}'**
  String capabilityDeclarationMismatch(String declared, String required);

  /// No description provided for @backgroundKeepAlive.
  ///
  /// In en, this message translates to:
  /// **'Keep running in background'**
  String get backgroundKeepAlive;

  /// No description provided for @backgroundKeepAliveHint.
  ///
  /// In en, this message translates to:
  /// **'Keeps the on-device brain and engines alive while backgrounded (shows a persistent notification)'**
  String get backgroundKeepAliveHint;

  /// No description provided for @backgroundServiceStatus.
  ///
  /// In en, this message translates to:
  /// **'Foreground service'**
  String get backgroundServiceStatus;

  /// No description provided for @backgroundServiceOn.
  ///
  /// In en, this message translates to:
  /// **'Running'**
  String get backgroundServiceOn;

  /// No description provided for @backgroundServiceOff.
  ///
  /// In en, this message translates to:
  /// **'Not running'**
  String get backgroundServiceOff;

  /// No description provided for @backgroundServiceTitle.
  ///
  /// In en, this message translates to:
  /// **'Shadow is running'**
  String get backgroundServiceTitle;

  /// No description provided for @backgroundServiceText.
  ///
  /// In en, this message translates to:
  /// **'Brain and local engines stay alive in the background'**
  String get backgroundServiceText;

  /// No description provided for @modelDownloadRunningTitle.
  ///
  /// In en, this message translates to:
  /// **'Downloading model'**
  String get modelDownloadRunningTitle;

  /// No description provided for @backgroundStop.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get backgroundStop;

  /// No description provided for @batteryOptimization.
  ///
  /// In en, this message translates to:
  /// **'Battery optimization exemption'**
  String get batteryOptimization;

  /// No description provided for @batteryOptimizationExempt.
  ///
  /// In en, this message translates to:
  /// **'Exempted — background running is reliable'**
  String get batteryOptimizationExempt;

  /// No description provided for @batteryOptimizationAsk.
  ///
  /// In en, this message translates to:
  /// **'Not exempted yet (needed on aggressive systems like MIUI)'**
  String get batteryOptimizationAsk;

  /// No description provided for @batteryOptimizationRequest.
  ///
  /// In en, this message translates to:
  /// **'Request'**
  String get batteryOptimizationRequest;

  /// No description provided for @selfHostedAdd.
  ///
  /// In en, this message translates to:
  /// **'Add self-hosted model'**
  String get selfHostedAdd;

  /// No description provided for @selfHostedTitle.
  ///
  /// In en, this message translates to:
  /// **'Add self-hosted model'**
  String get selfHostedTitle;

  /// No description provided for @selfHostedModelId.
  ///
  /// In en, this message translates to:
  /// **'Model ID'**
  String get selfHostedModelId;

  /// No description provided for @selfHostedModelIdRequired.
  ///
  /// In en, this message translates to:
  /// **'Model ID is required'**
  String get selfHostedModelIdRequired;

  /// No description provided for @selfHostedDisplayName.
  ///
  /// In en, this message translates to:
  /// **'Display name (optional)'**
  String get selfHostedDisplayName;

  /// No description provided for @selfHostedEndpoint.
  ///
  /// In en, this message translates to:
  /// **'Endpoint (OpenAI-compatible base URL)'**
  String get selfHostedEndpoint;

  /// No description provided for @selfHostedEndpointRequired.
  ///
  /// In en, this message translates to:
  /// **'Endpoint is required'**
  String get selfHostedEndpointRequired;

  /// No description provided for @selfHostedApiKeyOptional.
  ///
  /// In en, this message translates to:
  /// **'API key (optional)'**
  String get selfHostedApiKeyOptional;

  /// No description provided for @selfHostedContextWindow.
  ///
  /// In en, this message translates to:
  /// **'Context window'**
  String get selfHostedContextWindow;

  /// No description provided for @selfHostedMaxOutput.
  ///
  /// In en, this message translates to:
  /// **'Max output tokens'**
  String get selfHostedMaxOutput;

  /// No description provided for @selfHostedInputTypes.
  ///
  /// In en, this message translates to:
  /// **'Input types'**
  String get selfHostedInputTypes;

  /// No description provided for @selfHostedCapabilities.
  ///
  /// In en, this message translates to:
  /// **'Capabilities'**
  String get selfHostedCapabilities;

  /// No description provided for @selfHostedReasoningLevels.
  ///
  /// In en, this message translates to:
  /// **'Reasoning effort levels (low to high)'**
  String get selfHostedReasoningLevels;

  /// No description provided for @selfHostedReasoningOff.
  ///
  /// In en, this message translates to:
  /// **'Not supported'**
  String get selfHostedReasoningOff;

  /// No description provided for @selfHostedAdvanced.
  ///
  /// In en, this message translates to:
  /// **'Advanced'**
  String get selfHostedAdvanced;

  /// No description provided for @selfHostedReasoningMapping.
  ///
  /// In en, this message translates to:
  /// **'Reasoning parameter mapping'**
  String get selfHostedReasoningMapping;

  /// No description provided for @selfHostedReasoningMappingHint.
  ///
  /// In en, this message translates to:
  /// **'JSON snapshot: standard × level → request body params'**
  String get selfHostedReasoningMappingHint;

  /// No description provided for @selfHostedAdvancedConfig.
  ///
  /// In en, this message translates to:
  /// **'Advanced config (JSON)'**
  String get selfHostedAdvancedConfig;

  /// No description provided for @selfHostedProbe.
  ///
  /// In en, this message translates to:
  /// **'Probe models from endpoint'**
  String get selfHostedProbe;

  /// No description provided for @selfHostedProbeEmpty.
  ///
  /// In en, this message translates to:
  /// **'Endpoint returned no models'**
  String get selfHostedProbeEmpty;

  /// No description provided for @selfHostedProbePick.
  ///
  /// In en, this message translates to:
  /// **'Pick a model ID'**
  String get selfHostedProbePick;

  /// No description provided for @selfHostedSubmit.
  ///
  /// In en, this message translates to:
  /// **'Add'**
  String get selfHostedSubmit;

  /// No description provided for @selfHostedSaving.
  ///
  /// In en, this message translates to:
  /// **'Adding…'**
  String get selfHostedSaving;

  /// No description provided for @smartConfigBadge.
  ///
  /// In en, this message translates to:
  /// **'Smart config'**
  String get smartConfigBadge;

  /// No description provided for @inputTypeText.
  ///
  /// In en, this message translates to:
  /// **'Text'**
  String get inputTypeText;

  /// No description provided for @inputTypeImage.
  ///
  /// In en, this message translates to:
  /// **'Image'**
  String get inputTypeImage;

  /// No description provided for @inputTypeAudio.
  ///
  /// In en, this message translates to:
  /// **'Audio'**
  String get inputTypeAudio;

  /// No description provided for @inputTypeVideo.
  ///
  /// In en, this message translates to:
  /// **'Video'**
  String get inputTypeVideo;

  /// No description provided for @voiceNoteBrainAsrPending.
  ///
  /// In en, this message translates to:
  /// **'Voice transcription is not wired to the brain\'s speech-recognition face yet — type your question, or wait until it is connected.'**
  String get voiceNoteBrainAsrPending;

  /// No description provided for @zitiMode.
  ///
  /// In en, this message translates to:
  /// **'Role'**
  String get zitiMode;

  /// No description provided for @zitiModeOff.
  ///
  /// In en, this message translates to:
  /// **'No zero trust'**
  String get zitiModeOff;

  /// No description provided for @zitiModeOffDesc.
  ///
  /// In en, this message translates to:
  /// **'This device runs its own brain and stays off the zero-trust network'**
  String get zitiModeOffDesc;

  /// No description provided for @zitiModeClient.
  ///
  /// In en, this message translates to:
  /// **'Reach a remote brain'**
  String get zitiModeClient;

  /// No description provided for @zitiModeClientDesc.
  ///
  /// In en, this message translates to:
  /// **'No local brain — the zero-trust proxy sits on that port'**
  String get zitiModeClientDesc;

  /// No description provided for @zitiModeServer.
  ///
  /// In en, this message translates to:
  /// **'Publish this brain'**
  String get zitiModeServer;

  /// No description provided for @zitiModeServerDesc.
  ///
  /// In en, this message translates to:
  /// **'Publish this device\'s brain to the zero-trust network so others can use it'**
  String get zitiModeServerDesc;

  /// No description provided for @zitiService.
  ///
  /// In en, this message translates to:
  /// **'Service'**
  String get zitiService;

  /// No description provided for @zitiServicePlaceholder.
  ///
  /// In en, this message translates to:
  /// **'shadow-brain'**
  String get zitiServicePlaceholder;

  /// No description provided for @zitiServiceHint.
  ///
  /// In en, this message translates to:
  /// **'The zero-trust service to dial or publish'**
  String get zitiServiceHint;

  /// No description provided for @zitiIdentity.
  ///
  /// In en, this message translates to:
  /// **'Identity'**
  String get zitiIdentity;

  /// No description provided for @zitiIdentityNone.
  ///
  /// In en, this message translates to:
  /// **'No identity imported yet'**
  String get zitiIdentityNone;

  /// No description provided for @zitiIdentityLoaded.
  ///
  /// In en, this message translates to:
  /// **'Imported: controller {api} · identity {id}'**
  String zitiIdentityLoaded(String api, String id);

  /// No description provided for @zitiIdentityLoadedNoId.
  ///
  /// In en, this message translates to:
  /// **'Imported: controller {api}'**
  String zitiIdentityLoadedNoId(String api);

  /// No description provided for @zitiIdentityPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Paste the identity JSON (ztAPI / id / ca / cert / key)'**
  String get zitiIdentityPlaceholder;

  /// No description provided for @zitiIdentityHint.
  ///
  /// In en, this message translates to:
  /// **'The identity must carry inline ca / cert / key PEMs; a file path is rejected explicitly (that file does not exist here)'**
  String get zitiIdentityHint;

  /// No description provided for @zitiImport.
  ///
  /// In en, this message translates to:
  /// **'Import identity'**
  String get zitiImport;

  /// No description provided for @zitiClearIdentity.
  ///
  /// In en, this message translates to:
  /// **'Delete identity'**
  String get zitiClearIdentity;

  /// No description provided for @zitiIdentityImportTitle.
  ///
  /// In en, this message translates to:
  /// **'Paste the identity JSON'**
  String get zitiIdentityImportTitle;

  /// No description provided for @zitiLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not read the zero-trust config'**
  String get zitiLoadFailed;

  /// No description provided for @zitiSavedHint.
  ///
  /// In en, this message translates to:
  /// **'Saved (restart the app to apply)'**
  String get zitiSavedHint;

  /// No description provided for @zitiRestartHint.
  ///
  /// In en, this message translates to:
  /// **'The zero-trust role is fixed at startup ⇒ saving only writes the file; restart the app to apply.'**
  String get zitiRestartHint;

  /// No description provided for @zitiSecretHint.
  ///
  /// In en, this message translates to:
  /// **'The identity holds a private key and lives in the app-private directory; shadow key / admin token stay in the host, not here.'**
  String get zitiSecretHint;

  /// No description provided for @zitiImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Import failed'**
  String get zitiImportFailed;

  /// No description provided for @zitiSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Save failed'**
  String get zitiSaveFailed;

  /// No description provided for @capabilityDefaultsUnusableNow.
  ///
  /// In en, this message translates to:
  /// **'These tiers point at a model this brain has not registered - the setting is saved, but it cannot run until the engine is registered.'**
  String get capabilityDefaultsUnusableNow;

  /// No description provided for @capabilityDefaultsUnservedNow.
  ///
  /// In en, this message translates to:
  /// **'These tiers are not served by this brain yet (no endpoint behind them) - the setting is saved, but the brain cannot run them yet.'**
  String get capabilityDefaultsUnservedNow;

  /// No description provided for @capabilityDefaultsRepairUnusable.
  ///
  /// In en, this message translates to:
  /// **'Reset these tiers (set to \"not set\")'**
  String get capabilityDefaultsRepairUnusable;

  /// No description provided for @capabilityDefaultsRepaired.
  ///
  /// In en, this message translates to:
  /// **'Reset the default of {count} tier(s) (set to \"not set\")'**
  String capabilityDefaultsRepaired(int count);

  /// No description provided for @providersDownloadModels.
  ///
  /// In en, this message translates to:
  /// **'Download local models'**
  String get providersDownloadModels;

  /// No description provided for @providersDownloadedOnly.
  ///
  /// In en, this message translates to:
  /// **'Downloaded'**
  String get providersDownloadedOnly;

  /// No description provided for @providersDownloadAction.
  ///
  /// In en, this message translates to:
  /// **'Download'**
  String get providersDownloadAction;

  /// No description provided for @providersDownloading.
  ///
  /// In en, this message translates to:
  /// **'Downloading…'**
  String get providersDownloading;

  /// No description provided for @providersDeleteAction.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get providersDeleteAction;

  /// No description provided for @providersDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete this model?'**
  String get providersDeleteTitle;

  /// No description provided for @providersDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This will delete the downloaded weights of {model}. You can download it again later.'**
  String providersDeleteBody(String model);

  /// No description provided for @providersDeleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get providersDeleteConfirm;

  /// No description provided for @providersDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'Delete failed'**
  String get providersDeleteFailed;

  /// No description provided for @providersTestInference.
  ///
  /// In en, this message translates to:
  /// **'Test inference'**
  String get providersTestInference;

  /// No description provided for @providersTestingInference.
  ///
  /// In en, this message translates to:
  /// **'Running inference test…'**
  String get providersTestingInference;

  /// No description provided for @providersTestOk.
  ///
  /// In en, this message translates to:
  /// **'Test passed'**
  String get providersTestOk;

  /// No description provided for @providersTestFailed.
  ///
  /// In en, this message translates to:
  /// **'Test failed'**
  String get providersTestFailed;

  /// No description provided for @providersTestRegistered.
  ///
  /// In en, this message translates to:
  /// **'Registered automatically'**
  String get providersTestRegistered;

  /// No description provided for @providersTestLatency.
  ///
  /// In en, this message translates to:
  /// **'Took {ms}'**
  String providersTestLatency(Object ms);

  /// No description provided for @providersDownloadFailed.
  ///
  /// In en, this message translates to:
  /// **'Download failed'**
  String get providersDownloadFailed;

  /// No description provided for @providersDownloadNoLocal.
  ///
  /// In en, this message translates to:
  /// **'No downloaded local models yet'**
  String get providersDownloadNoLocal;

  /// No description provided for @providersDownloadRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get providersDownloadRetry;

  /// No description provided for @providersDownloadDone.
  ///
  /// In en, this message translates to:
  /// **'Download complete'**
  String get providersDownloadDone;

  /// No description provided for @providersDownloadProgress.
  ///
  /// In en, this message translates to:
  /// **'Downloading {received} / {total}'**
  String providersDownloadProgress(int received, int total);

  /// No description provided for @providersDownloadReceived.
  ///
  /// In en, this message translates to:
  /// **'{received} downloaded'**
  String providersDownloadReceived(int received);

  /// No description provided for @providersDownloadEmpty.
  ///
  /// In en, this message translates to:
  /// **'The brain returned no model catalog'**
  String get providersDownloadEmpty;

  /// No description provided for @providersDownloadRecommended.
  ///
  /// In en, this message translates to:
  /// **'Recommended'**
  String get providersDownloadRecommended;

  /// No description provided for @providersDownloadTooLarge.
  ///
  /// In en, this message translates to:
  /// **'Models that exceed device memory ({count})'**
  String providersDownloadTooLarge(Object count);

  /// No description provided for @providersDownloadTooLargeHint.
  ///
  /// In en, this message translates to:
  /// **'Judged to need more memory than this device allows — they would not run even if downloaded'**
  String get providersDownloadTooLargeHint;

  /// No description provided for @providersDownloadLegacy.
  ///
  /// In en, this message translates to:
  /// **'Legacy model library ({count})'**
  String providersDownloadLegacy(int count);

  /// No description provided for @providersDownloadLegacyHint.
  ///
  /// In en, this message translates to:
  /// **'Older-generation models: no longer recommended, still downloadable.'**
  String get providersDownloadLegacyHint;

  /// No description provided for @clientToolsImageGenerated.
  ///
  /// In en, this message translates to:
  /// **'Generated {count} image(s) ({size}) and showed them to the user.'**
  String clientToolsImageGenerated(int count, String size);

  /// No description provided for @clientToolsVideoGenerated.
  ///
  /// In en, this message translates to:
  /// **'The video was generated and shown to the user: {url}'**
  String clientToolsVideoGenerated(String url);

  /// No description provided for @clientToolsVideoProcessing.
  ///
  /// In en, this message translates to:
  /// **'The video is still rendering (task {taskId}, model {model}) — ask me again in a moment to fetch it.'**
  String clientToolsVideoProcessing(String taskId, String model);

  /// No description provided for @imageActionSaveToGallery.
  ///
  /// In en, this message translates to:
  /// **'Save to album'**
  String get imageActionSaveToGallery;

  /// No description provided for @imageActionShareToWeChat.
  ///
  /// In en, this message translates to:
  /// **'Share to WeChat'**
  String get imageActionShareToWeChat;

  /// No description provided for @imageActionSaved.
  ///
  /// In en, this message translates to:
  /// **'Saved to album'**
  String get imageActionSaved;

  /// No description provided for @imageActionSharedToWeChat.
  ///
  /// In en, this message translates to:
  /// **'Shared to WeChat'**
  String get imageActionSharedToWeChat;

  /// No description provided for @imageActionSharedSystem.
  ///
  /// In en, this message translates to:
  /// **'WeChat was not found — opened the system share sheet'**
  String get imageActionSharedSystem;

  /// No description provided for @imageActionSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not save: {reason}'**
  String imageActionSaveFailed(String reason);

  /// No description provided for @imageActionShareFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not share: {reason}'**
  String imageActionShareFailed(String reason);

  /// No description provided for @imageActionNoImage.
  ///
  /// In en, this message translates to:
  /// **'That image can no longer be read (it may have been cleaned up)'**
  String get imageActionNoImage;

  /// No description provided for @libraryTitle.
  ///
  /// In en, this message translates to:
  /// **'Library'**
  String get libraryTitle;

  /// No description provided for @libraryFilterAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get libraryFilterAll;

  /// No description provided for @libraryFilterDocuments.
  ///
  /// In en, this message translates to:
  /// **'Documents'**
  String get libraryFilterDocuments;

  /// No description provided for @libraryFilterImages.
  ///
  /// In en, this message translates to:
  /// **'Images'**
  String get libraryFilterImages;

  /// No description provided for @libraryFilterVideos.
  ///
  /// In en, this message translates to:
  /// **'Videos'**
  String get libraryFilterVideos;

  /// No description provided for @libraryFilterReports.
  ///
  /// In en, this message translates to:
  /// **'Reports'**
  String get libraryFilterReports;

  /// No description provided for @libraryEmpty.
  ///
  /// In en, this message translates to:
  /// **'No files here yet. Images and videos generated in chat are archived here automatically; files you upload are listed here too.'**
  String get libraryEmpty;

  /// No description provided for @libraryEmptyCategory.
  ///
  /// In en, this message translates to:
  /// **'This category is still empty.'**
  String get libraryEmptyCategory;

  /// No description provided for @libraryKindArtifact.
  ///
  /// In en, this message translates to:
  /// **'Artifact'**
  String get libraryKindArtifact;

  /// No description provided for @libraryKindFile.
  ///
  /// In en, this message translates to:
  /// **'File'**
  String get libraryKindFile;

  /// No description provided for @libraryOpenReport.
  ///
  /// In en, this message translates to:
  /// **'Open report'**
  String get libraryOpenReport;

  /// No description provided for @libraryOpenDocument.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get libraryOpenDocument;

  /// No description provided for @libraryDownloadFile.
  ///
  /// In en, this message translates to:
  /// **'Download to this device'**
  String get libraryDownloadFile;

  /// No description provided for @libraryCannotPreview.
  ///
  /// In en, this message translates to:
  /// **'This one cannot be previewed in the app ({mime}) — download it and open it locally.'**
  String libraryCannotPreview(String mime);

  /// No description provided for @libraryReportLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'This one could not be read: {reason}'**
  String libraryReportLoadFailed(String reason);

  /// No description provided for @libraryLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not read the library: {error}'**
  String libraryLoadFailed(String error);

  /// No description provided for @libraryDownloadVideo.
  ///
  /// In en, this message translates to:
  /// **'Download to device'**
  String get libraryDownloadVideo;

  /// No description provided for @libraryPlayVideo.
  ///
  /// In en, this message translates to:
  /// **'Play video'**
  String get libraryPlayVideo;

  /// No description provided for @libraryDownloadedTo.
  ///
  /// In en, this message translates to:
  /// **'Downloaded to {path}'**
  String libraryDownloadedTo(String path);

  /// No description provided for @libraryDeleteBytesRemain.
  ///
  /// In en, this message translates to:
  /// **'Deleted from the index, but the bytes remain: {error}'**
  String libraryDeleteBytesRemain(String error);

  /// No description provided for @libraryDeleteFailed.
  ///
  /// In en, this message translates to:
  /// **'The index entry was not deleted'**
  String get libraryDeleteFailed;

  /// No description provided for @lobePrefrontal.
  ///
  /// In en, this message translates to:
  /// **'Prefrontal Lobe'**
  String get lobePrefrontal;

  /// No description provided for @lobeTemporal.
  ///
  /// In en, this message translates to:
  /// **'Temporal Lobe'**
  String get lobeTemporal;

  /// No description provided for @lobeParietal.
  ///
  /// In en, this message translates to:
  /// **'Parietal Lobe'**
  String get lobeParietal;

  /// No description provided for @lobeOccipital.
  ///
  /// In en, this message translates to:
  /// **'Occipital Lobe'**
  String get lobeOccipital;

  /// No description provided for @lobeHippocampus.
  ///
  /// In en, this message translates to:
  /// **'Hippocampus'**
  String get lobeHippocampus;

  /// No description provided for @lobeAmygdala.
  ///
  /// In en, this message translates to:
  /// **'Amygdala'**
  String get lobeAmygdala;

  /// No description provided for @navTabMemory.
  ///
  /// In en, this message translates to:
  /// **'Memory'**
  String get navTabMemory;

  /// No description provided for @memoryTabLibrary.
  ///
  /// In en, this message translates to:
  /// **'Library'**
  String get memoryTabLibrary;

  /// No description provided for @memoryFactsTab.
  ///
  /// In en, this message translates to:
  /// **'Ontology'**
  String get memoryFactsTab;

  /// No description provided for @memoryFactsSubGraph.
  ///
  /// In en, this message translates to:
  /// **'Graph'**
  String get memoryFactsSubGraph;

  /// No description provided for @memoryFactsMine.
  ///
  /// In en, this message translates to:
  /// **'My models'**
  String get memoryFactsMine;

  /// No description provided for @memoryFactsSchema.
  ///
  /// In en, this message translates to:
  /// **'Ontology models'**
  String get memoryFactsSchema;

  /// No description provided for @memoryFactsSchemaEmpty.
  ///
  /// In en, this message translates to:
  /// **'No ontology models yet'**
  String get memoryFactsSchemaEmpty;

  /// No description provided for @memoryFactsEmpty.
  ///
  /// In en, this message translates to:
  /// **'No ontology facts yet'**
  String get memoryFactsEmpty;

  /// No description provided for @memoryFactsUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Cannot reach the ontology face'**
  String get memoryFactsUnreadable;

  /// No description provided for @memoryFactsSourceTaught.
  ///
  /// In en, this message translates to:
  /// **'user-added'**
  String get memoryFactsSourceTaught;

  /// No description provided for @memoryFactsSourceImported.
  ///
  /// In en, this message translates to:
  /// **'imported'**
  String get memoryFactsSourceImported;

  /// No description provided for @memoryFactsSourceBuiltin.
  ///
  /// In en, this message translates to:
  /// **'built-in'**
  String get memoryFactsSourceBuiltin;

  /// No description provided for @memoryFactsKindClass.
  ///
  /// In en, this message translates to:
  /// **'Class'**
  String get memoryFactsKindClass;

  /// No description provided for @memoryFactsKindRelation.
  ///
  /// In en, this message translates to:
  /// **'Relation'**
  String get memoryFactsKindRelation;

  /// No description provided for @memoryFactsKindAttribute.
  ///
  /// In en, this message translates to:
  /// **'Attribute'**
  String get memoryFactsKindAttribute;

  /// No description provided for @memoryTabGraph.
  ///
  /// In en, this message translates to:
  /// **'Ontology Graph'**
  String get memoryTabGraph;

  /// No description provided for @memoryTabOntology.
  ///
  /// In en, this message translates to:
  /// **'Ontology Memory'**
  String get memoryTabOntology;

  /// No description provided for @memoryTabExperience.
  ///
  /// In en, this message translates to:
  /// **'Task Experience'**
  String get memoryTabExperience;

  /// No description provided for @memoryRowsTitle.
  ///
  /// In en, this message translates to:
  /// **'Memory rows'**
  String get memoryRowsTitle;

  /// No description provided for @memoryGraphCenterLabel.
  ///
  /// In en, this message translates to:
  /// **'Center node'**
  String get memoryGraphCenterLabel;

  /// No description provided for @memoryGraphNoCenter.
  ///
  /// In en, this message translates to:
  /// **'There is no self node yet — the graph has no node for yourself.'**
  String get memoryGraphNoCenter;

  /// No description provided for @memoryGraphBackToSelf.
  ///
  /// In en, this message translates to:
  /// **'Back to myself'**
  String get memoryGraphBackToSelf;

  /// No description provided for @memoryGraphNodeList.
  ///
  /// In en, this message translates to:
  /// **'Nodes (tap one to make it the center)'**
  String get memoryGraphNodeList;

  /// No description provided for @memoryGraphCounts.
  ///
  /// In en, this message translates to:
  /// **'{shownNodes} nodes on the canvas · {shownEdges} relations ({totalNodes} nodes in the graph)'**
  String memoryGraphCounts(
    Object shownNodes,
    Object shownEdges,
    Object totalNodes,
  );

  /// No description provided for @memoryGraphEmpty.
  ///
  /// In en, this message translates to:
  /// **'The graph has no nodes yet.'**
  String get memoryGraphEmpty;

  /// No description provided for @memoryGraphUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Cannot read the ontology graph'**
  String get memoryGraphUnreadable;

  /// No description provided for @memoryGraphReload.
  ///
  /// In en, this message translates to:
  /// **'Reload'**
  String get memoryGraphReload;

  /// No description provided for @memoryGraphCopyJson.
  ///
  /// In en, this message translates to:
  /// **'Copy as JSON'**
  String get memoryGraphCopyJson;

  /// No description provided for @memoryExperienceSuccess.
  ///
  /// In en, this message translates to:
  /// **'Successful workflow experience'**
  String get memoryExperienceSuccess;

  /// No description provided for @memoryExperienceFailure.
  ///
  /// In en, this message translates to:
  /// **'Failed workflow experience'**
  String get memoryExperienceFailure;

  /// No description provided for @memoryExperienceEmpty.
  ///
  /// In en, this message translates to:
  /// **'Nothing recorded here yet.'**
  String get memoryExperienceEmpty;

  /// No description provided for @memoryExperienceUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Cannot read the execution traces'**
  String get memoryExperienceUnreadable;

  /// No description provided for @memoryExperienceUnknown.
  ///
  /// In en, this message translates to:
  /// **'{count} more traces have no quality score — neither a success nor a failure.'**
  String memoryExperienceUnknown(Object count);

  /// No description provided for @memoryExperienceNoInput.
  ///
  /// In en, this message translates to:
  /// **'(no input was recorded for this run)'**
  String get memoryExperienceNoInput;

  /// No description provided for @memoryExperienceMeta.
  ///
  /// In en, this message translates to:
  /// **'source {source} · quality {score}'**
  String memoryExperienceMeta(Object source, Object score);

  /// No description provided for @capabilityTabModels.
  ///
  /// In en, this message translates to:
  /// **'Models'**
  String get capabilityTabModels;

  /// No description provided for @capabilityTabSystem.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get capabilityTabSystem;

  /// No description provided for @capabilitySectionDefaults.
  ///
  /// In en, this message translates to:
  /// **'Default models'**
  String get capabilitySectionDefaults;

  /// No description provided for @capabilitySectionResources.
  ///
  /// In en, this message translates to:
  /// **'Models & resources'**
  String get capabilitySectionResources;

  /// No description provided for @capabilitySectionLobes.
  ///
  /// In en, this message translates to:
  /// **'Lobes'**
  String get capabilitySectionLobes;

  /// No description provided for @capabilityCardGlobalDefaults.
  ///
  /// In en, this message translates to:
  /// **'Global default models'**
  String get capabilityCardGlobalDefaults;

  /// No description provided for @capabilityCardDefaultsDesc.
  ///
  /// In en, this message translates to:
  /// **'Configured on the Agents page'**
  String get capabilityCardDefaultsDesc;

  /// No description provided for @brainStartupStarting.
  ///
  /// In en, this message translates to:
  /// **'Starting the brain...'**
  String get brainStartupStarting;

  /// No description provided for @brainStartupStopping.
  ///
  /// In en, this message translates to:
  /// **'Stopping the brain...'**
  String get brainStartupStopping;

  /// No description provided for @brainStartupFailed.
  ///
  /// In en, this message translates to:
  /// **'The brain didn\'t start'**
  String get brainStartupFailed;

  /// No description provided for @brainStartupUnknownError.
  ///
  /// In en, this message translates to:
  /// **'No reason reported (check the logs)'**
  String get brainStartupUnknownError;

  /// No description provided for @brainStartupStopped.
  ///
  /// In en, this message translates to:
  /// **'The brain is stopped'**
  String get brainStartupStopped;

  /// No description provided for @brainStartupStoppedHint.
  ///
  /// In en, this message translates to:
  /// **'You stopped the brain earlier - press Start to bring it back.'**
  String get brainStartupStoppedHint;

  /// No description provided for @brainStartupHint.
  ///
  /// In en, this message translates to:
  /// **'The first start takes a few seconds - pages wait instead of erroring.'**
  String get brainStartupHint;

  /// No description provided for @brainStartupRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get brainStartupRetry;

  /// No description provided for @brainStartupStart.
  ///
  /// In en, this message translates to:
  /// **'Start brain'**
  String get brainStartupStart;

  /// No description provided for @memoryManageTitle.
  ///
  /// In en, this message translates to:
  /// **'Memory management'**
  String get memoryManageTitle;

  /// No description provided for @memoryManageReload.
  ///
  /// In en, this message translates to:
  /// **'Reload'**
  String get memoryManageReload;

  /// No description provided for @memoryManageCounts.
  ///
  /// In en, this message translates to:
  /// **'{hot} hot (not in the vector space yet) · {cold} cold'**
  String memoryManageCounts(int hot, int cold);

  /// No description provided for @memoryManageHot.
  ///
  /// In en, this message translates to:
  /// **'Hot'**
  String get memoryManageHot;

  /// No description provided for @memoryManageCold.
  ///
  /// In en, this message translates to:
  /// **'Cold'**
  String get memoryManageCold;

  /// No description provided for @memoryManageGraph.
  ///
  /// In en, this message translates to:
  /// **'Graph'**
  String get memoryManageGraph;

  /// No description provided for @memoryManageDocuments.
  ///
  /// In en, this message translates to:
  /// **'Documents'**
  String get memoryManageDocuments;

  /// No description provided for @memoryManageHotHint.
  ///
  /// In en, this message translates to:
  /// **'Just written, not in the vector space yet'**
  String get memoryManageHotHint;

  /// No description provided for @memoryManageColdHint.
  ///
  /// In en, this message translates to:
  /// **'In the vector space — findable by meaning'**
  String get memoryManageColdHint;

  /// No description provided for @memoryManageGraphHint.
  ///
  /// In en, this message translates to:
  /// **'Ontology graph: nodes and relations'**
  String get memoryManageGraphHint;

  /// No description provided for @memoryManageDocumentsHint.
  ///
  /// In en, this message translates to:
  /// **'Library: files, text and vectors'**
  String get memoryManageDocumentsHint;

  /// No description provided for @memoryManageSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Find by file name, by content or by meaning'**
  String get memoryManageSearchHint;

  /// No description provided for @memoryManageSearchByName.
  ///
  /// In en, this message translates to:
  /// **'By file name'**
  String get memoryManageSearchByName;

  /// No description provided for @memoryManageSearchByContent.
  ///
  /// In en, this message translates to:
  /// **'By content'**
  String get memoryManageSearchByContent;

  /// No description provided for @memoryManageSearchByMeaning.
  ///
  /// In en, this message translates to:
  /// **'By meaning'**
  String get memoryManageSearchByMeaning;

  /// No description provided for @memoryManageSearchEmpty.
  ///
  /// In en, this message translates to:
  /// **'No hits.'**
  String get memoryManageSearchEmpty;

  /// No description provided for @memoryManageNoDocuments.
  ///
  /// In en, this message translates to:
  /// **'No documents yet.'**
  String get memoryManageNoDocuments;

  /// No description provided for @memoryManageTextSourceCaller.
  ///
  /// In en, this message translates to:
  /// **'Text: supplied by the caller'**
  String get memoryManageTextSourceCaller;

  /// No description provided for @memoryManageTextSourceBytes.
  ///
  /// In en, this message translates to:
  /// **'Text: the file itself is text'**
  String get memoryManageTextSourceBytes;

  /// No description provided for @memoryManageTextSourceOcr.
  ///
  /// In en, this message translates to:
  /// **'Text: read by OCR'**
  String get memoryManageTextSourceOcr;

  /// No description provided for @memoryManageTextSourceVision.
  ///
  /// In en, this message translates to:
  /// **'Text: read by image understanding'**
  String get memoryManageTextSourceVision;

  /// No description provided for @memoryManageTextSourceNone.
  ///
  /// In en, this message translates to:
  /// **'Text: none (findable by file name only)'**
  String get memoryManageTextSourceNone;

  /// No description provided for @memoryManageTextSourceUnknown.
  ///
  /// In en, this message translates to:
  /// **'Text: source not recorded'**
  String get memoryManageTextSourceUnknown;

  /// No description provided for @memoryManageVectorSourceModel.
  ///
  /// In en, this message translates to:
  /// **'Vector: from an embedding model'**
  String get memoryManageVectorSourceModel;

  /// No description provided for @memoryManageVectorSourceMultimodal.
  ///
  /// In en, this message translates to:
  /// **'Vector: from a multimodal embedding model'**
  String get memoryManageVectorSourceMultimodal;

  /// No description provided for @memoryManageVectorSourceHashBag.
  ///
  /// In en, this message translates to:
  /// **'Vector: hash-bag fallback (no embedding model on this machine — no meaning)'**
  String get memoryManageVectorSourceHashBag;

  /// No description provided for @memoryManageVectorSourceUnknown.
  ///
  /// In en, this message translates to:
  /// **'Vector: source not recorded'**
  String get memoryManageVectorSourceUnknown;

  /// No description provided for @memoryManageHotEmpty.
  ///
  /// In en, this message translates to:
  /// **'The hot layer is empty - the rows just written have not been promoted to the cold layer yet.'**
  String get memoryManageHotEmpty;

  /// No description provided for @memoryManageColdEmpty.
  ///
  /// In en, this message translates to:
  /// **'The cold layer is empty.'**
  String get memoryManageColdEmpty;

  /// No description provided for @memoryManageFromChat.
  ///
  /// In en, this message translates to:
  /// **'Memories grow from chat — things you say and relationships you teach.'**
  String get memoryManageFromChat;

  /// No description provided for @memoryGoToChat.
  ///
  /// In en, this message translates to:
  /// **'Open chat'**
  String get memoryGoToChat;

  /// No description provided for @memoryExperienceUnscored.
  ///
  /// In en, this message translates to:
  /// **'Unscored'**
  String get memoryExperienceUnscored;

  /// No description provided for @memoryExperienceNoScore.
  ///
  /// In en, this message translates to:
  /// **'no score'**
  String get memoryExperienceNoScore;

  /// No description provided for @memoryManagePickHint.
  ///
  /// In en, this message translates to:
  /// **'Pick a category above to list its items here.'**
  String get memoryManagePickHint;

  /// No description provided for @commonOk.
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get commonOk;

  /// No description provided for @flowRunCompletedNoOutput.
  ///
  /// In en, this message translates to:
  /// **'The run finished with no output.'**
  String get flowRunCompletedNoOutput;

  /// No description provided for @hubCountActive.
  ///
  /// In en, this message translates to:
  /// **'{count} active'**
  String hubCountActive(int count);

  /// No description provided for @hubCountServers.
  ///
  /// In en, this message translates to:
  /// **'{count} servers'**
  String hubCountServers(int count);

  /// No description provided for @hubCountFlows.
  ///
  /// In en, this message translates to:
  /// **'{count} flows'**
  String hubCountFlows(int count);

  /// No description provided for @hubCountOnline.
  ///
  /// In en, this message translates to:
  /// **'{count} online'**
  String hubCountOnline(int count);

  /// No description provided for @hubCountModels.
  ///
  /// In en, this message translates to:
  /// **'{count} downloaded'**
  String hubCountModels(int count);

  /// No description provided for @surfaceOntologyBrowser.
  ///
  /// In en, this message translates to:
  /// **'Ontology browser'**
  String get surfaceOntologyBrowser;

  /// No description provided for @ontologyBrowserTitle.
  ///
  /// In en, this message translates to:
  /// **'Ontology browser'**
  String get ontologyBrowserTitle;

  /// No description provided for @ontologyBrowserTabStructure.
  ///
  /// In en, this message translates to:
  /// **'Structure'**
  String get ontologyBrowserTabStructure;

  /// No description provided for @ontologyBrowserTabData.
  ///
  /// In en, this message translates to:
  /// **'Data'**
  String get ontologyBrowserTabData;

  /// No description provided for @ontologyBrowserTabQuery.
  ///
  /// In en, this message translates to:
  /// **'Query'**
  String get ontologyBrowserTabQuery;

  /// No description provided for @ontologyBrowserSubjectHint.
  ///
  /// In en, this message translates to:
  /// **'Subject (blank = all)'**
  String get ontologyBrowserSubjectHint;

  /// No description provided for @ontologyBrowserPrefixHint.
  ///
  /// In en, this message translates to:
  /// **'Predicate prefix'**
  String get ontologyBrowserPrefixHint;

  /// No description provided for @ontologyBrowserApply.
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get ontologyBrowserApply;

  /// No description provided for @ontologyBrowserLoadMore.
  ///
  /// In en, this message translates to:
  /// **'Load more'**
  String get ontologyBrowserLoadMore;

  /// No description provided for @ontologyBrowserTruncated.
  ///
  /// In en, this message translates to:
  /// **'More rows exist beyond this page limit'**
  String get ontologyBrowserTruncated;

  /// No description provided for @ontologyBrowserEmpty.
  ///
  /// In en, this message translates to:
  /// **'No matching triples'**
  String get ontologyBrowserEmpty;

  /// No description provided for @ontologyBrowserEntityTitle.
  ///
  /// In en, this message translates to:
  /// **'Entity profile'**
  String get ontologyBrowserEntityTitle;

  /// No description provided for @ontologyBrowserEntityClasses.
  ///
  /// In en, this message translates to:
  /// **'Classes'**
  String get ontologyBrowserEntityClasses;

  /// No description provided for @ontologyBrowserEntityAttributes.
  ///
  /// In en, this message translates to:
  /// **'Attributes'**
  String get ontologyBrowserEntityAttributes;

  /// No description provided for @ontologyBrowserEntityRelations.
  ///
  /// In en, this message translates to:
  /// **'Relations'**
  String get ontologyBrowserEntityRelations;

  /// No description provided for @ontologyBrowserSqlHint.
  ///
  /// In en, this message translates to:
  /// **'Columns: subject, predicate, object_value, source_kind, created_at, ...'**
  String get ontologyBrowserSqlHint;

  /// No description provided for @ontologyBrowserSqlRun.
  ///
  /// In en, this message translates to:
  /// **'Run'**
  String get ontologyBrowserSqlRun;

  /// No description provided for @ontologyBrowserSqlRows.
  ///
  /// In en, this message translates to:
  /// **'{count} rows'**
  String ontologyBrowserSqlRows(int count);

  /// No description provided for @bookkeepingReverses.
  ///
  /// In en, this message translates to:
  /// **'Reversal'**
  String get bookkeepingReverses;

  /// No description provided for @bookkeepingDirectionExpense.
  ///
  /// In en, this message translates to:
  /// **'Expense'**
  String get bookkeepingDirectionExpense;

  /// No description provided for @bookkeepingDirectionIncome.
  ///
  /// In en, this message translates to:
  /// **'Income'**
  String get bookkeepingDirectionIncome;

  /// No description provided for @bookkeepingCatFood.
  ///
  /// In en, this message translates to:
  /// **'Food'**
  String get bookkeepingCatFood;

  /// No description provided for @bookkeepingCatTransport.
  ///
  /// In en, this message translates to:
  /// **'Transport'**
  String get bookkeepingCatTransport;

  /// No description provided for @bookkeepingCatShopping.
  ///
  /// In en, this message translates to:
  /// **'Shopping'**
  String get bookkeepingCatShopping;

  /// No description provided for @bookkeepingCatHousing.
  ///
  /// In en, this message translates to:
  /// **'Housing'**
  String get bookkeepingCatHousing;

  /// No description provided for @bookkeepingCatEntertainment.
  ///
  /// In en, this message translates to:
  /// **'Entertainment'**
  String get bookkeepingCatEntertainment;

  /// No description provided for @bookkeepingCatMedical.
  ///
  /// In en, this message translates to:
  /// **'Medical'**
  String get bookkeepingCatMedical;

  /// No description provided for @bookkeepingCatEducation.
  ///
  /// In en, this message translates to:
  /// **'Education'**
  String get bookkeepingCatEducation;

  /// No description provided for @bookkeepingCatSalary.
  ///
  /// In en, this message translates to:
  /// **'Salary'**
  String get bookkeepingCatSalary;

  /// No description provided for @bookkeepingCatRedPacket.
  ///
  /// In en, this message translates to:
  /// **'Red packet'**
  String get bookkeepingCatRedPacket;

  /// No description provided for @bookkeepingCatRefund.
  ///
  /// In en, this message translates to:
  /// **'Refund'**
  String get bookkeepingCatRefund;

  /// No description provided for @bookkeepingCatOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get bookkeepingCatOther;

  /// No description provided for @bookkeepingCardPending.
  ///
  /// In en, this message translates to:
  /// **'Pending entry'**
  String get bookkeepingCardPending;

  /// No description provided for @bookkeepingCardCommitted.
  ///
  /// In en, this message translates to:
  /// **'Recorded'**
  String get bookkeepingCardCommitted;

  /// No description provided for @bookkeepingCardFailed.
  ///
  /// In en, this message translates to:
  /// **'Recording failed'**
  String get bookkeepingCardFailed;

  /// No description provided for @bookkeepingCardMissing.
  ///
  /// In en, this message translates to:
  /// **'Missing: '**
  String get bookkeepingCardMissing;

  /// No description provided for @bookkeepingCardMerchant.
  ///
  /// In en, this message translates to:
  /// **'Merchant'**
  String get bookkeepingCardMerchant;

  /// No description provided for @bookkeepingCardCategory.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get bookkeepingCardCategory;

  /// No description provided for @bookkeepingCardNote.
  ///
  /// In en, this message translates to:
  /// **'Note'**
  String get bookkeepingCardNote;

  /// No description provided for @bookkeepingCardEntryId.
  ///
  /// In en, this message translates to:
  /// **'Entry id'**
  String get bookkeepingCardEntryId;

  /// No description provided for @memoryRetentionTitle.
  ///
  /// In en, this message translates to:
  /// **'Memory retention'**
  String get memoryRetentionTitle;

  /// No description provided for @memoryRetentionDesc.
  ///
  /// In en, this message translates to:
  /// **'How long to keep what the user has told you. Past the retention window a memory stops being recalled immediately, and the row is deleted from storage on the next sweep.'**
  String get memoryRetentionDesc;

  /// No description provided for @memoryRetentionEnabled.
  ///
  /// In en, this message translates to:
  /// **'Enabled'**
  String get memoryRetentionEnabled;

  /// No description provided for @memoryRetentionDisabled.
  ///
  /// In en, this message translates to:
  /// **'Not enabled'**
  String get memoryRetentionDisabled;

  /// No description provided for @memoryRetentionEmptyMeansNever.
  ///
  /// In en, this message translates to:
  /// **'Leave empty to never forget automatically'**
  String get memoryRetentionEmptyMeansNever;

  /// No description provided for @memoryRetentionPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Days, e.g. 30'**
  String get memoryRetentionPlaceholder;

  /// No description provided for @memoryRetentionSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get memoryRetentionSave;

  /// No description provided for @memoryRetentionSaved.
  ///
  /// In en, this message translates to:
  /// **'Saved.'**
  String get memoryRetentionSaved;

  /// No description provided for @memoryRetentionUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Could not read this setting'**
  String get memoryRetentionUnreadable;

  /// No description provided for @memoryRetentionInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a positive whole number of days'**
  String get memoryRetentionInvalid;

  /// No description provided for @memoryRetentionTooLarge.
  ///
  /// In en, this message translates to:
  /// **'At most 3650 days (ten years)'**
  String get memoryRetentionTooLarge;

  /// No description provided for @memoryRetentionTakesEffect.
  ///
  /// In en, this message translates to:
  /// **'After saving: expired memories stop being recalled immediately; the stored rows are deleted on the next sweep (one hour by default).'**
  String get memoryRetentionTakesEffect;

  /// No description provided for @memoryResetTitle.
  ///
  /// In en, this message translates to:
  /// **'Wipe this brain\'s memory, category by category'**
  String get memoryResetTitle;

  /// No description provided for @memoryResetDesc.
  ///
  /// In en, this message translates to:
  /// **'Wipe by category: memory & graph, the face library, the voiceprint library, files (the document index). Every button asks you to type a confirmation; there is also a wipe-all button.'**
  String get memoryResetDesc;

  /// No description provided for @memoryResetKeeps.
  ///
  /// In en, this message translates to:
  /// **'No button touches: chat history, bookkeeping, identity and persona, or ontology template packages. The files button only clears the index — your original files on this device are not touched.'**
  String get memoryResetKeeps;

  /// No description provided for @memoryRowMemoriesTitle.
  ///
  /// In en, this message translates to:
  /// **'Memory & graph'**
  String get memoryRowMemoriesTitle;

  /// No description provided for @memoryRowMemoriesDesc.
  ///
  /// In en, this message translates to:
  /// **'Hot memories, cold memories, flashes, graph facts and graph nodes — back to a freshly installed brain (the built-in skeleton comes back on its own).'**
  String get memoryRowMemoriesDesc;

  /// No description provided for @memoryWipeFacesTitle.
  ///
  /// In en, this message translates to:
  /// **'Wipe the face library'**
  String get memoryWipeFacesTitle;

  /// No description provided for @memoryWipeFacesDesc.
  ///
  /// In en, this message translates to:
  /// **'Deletes every enrolled face and its person links — afterwards these faces can no longer be recognized.'**
  String get memoryWipeFacesDesc;

  /// No description provided for @memoryWipeVoiceprintsTitle.
  ///
  /// In en, this message translates to:
  /// **'Wipe the voiceprint library'**
  String get memoryWipeVoiceprintsTitle;

  /// No description provided for @memoryWipeVoiceprintsDesc.
  ///
  /// In en, this message translates to:
  /// **'Deletes every enrolled voiceprint — afterwards these voices can no longer be recognized.'**
  String get memoryWipeVoiceprintsDesc;

  /// No description provided for @memoryWipeDocumentsTitle.
  ///
  /// In en, this message translates to:
  /// **'Wipe files (document index)'**
  String get memoryWipeDocumentsTitle;

  /// No description provided for @memoryWipeDocumentsDesc.
  ///
  /// In en, this message translates to:
  /// **'Deletes the library\'s whole index (text and vectors). The original files on your device are not touched.'**
  String get memoryWipeDocumentsDesc;

  /// No description provided for @memoryWipeAllTitle.
  ///
  /// In en, this message translates to:
  /// **'Wipe everything'**
  String get memoryWipeAllTitle;

  /// No description provided for @memoryWipeAllDesc.
  ///
  /// In en, this message translates to:
  /// **'Runs all four in order: faces → voiceprints → files → memory & graph.'**
  String get memoryWipeAllDesc;

  /// No description provided for @memoryWipeAction.
  ///
  /// In en, this message translates to:
  /// **'Wipe'**
  String get memoryWipeAction;

  /// No description provided for @memoryWipeConfirmAction.
  ///
  /// In en, this message translates to:
  /// **'Confirm delete'**
  String get memoryWipeConfirmAction;

  /// No description provided for @memoryWipeResult.
  ///
  /// In en, this message translates to:
  /// **'Deleted {count} item(s).'**
  String memoryWipeResult(int count);

  /// No description provided for @memoryResetPhrase.
  ///
  /// In en, this message translates to:
  /// **'RESET ALL'**
  String get memoryResetPhrase;

  /// No description provided for @memoryResetConfirmLabel.
  ///
  /// In en, this message translates to:
  /// **'Type \"{phrase}\" to confirm'**
  String memoryResetConfirmLabel(String phrase);

  /// No description provided for @memoryResetAction.
  ///
  /// In en, this message translates to:
  /// **'Reset all memories'**
  String get memoryResetAction;

  /// No description provided for @memoryResetWorking.
  ///
  /// In en, this message translates to:
  /// **'Clearing…'**
  String get memoryResetWorking;

  /// No description provided for @memoryResetMismatch.
  ///
  /// In en, this message translates to:
  /// **'The phrase does not match word for word.'**
  String get memoryResetMismatch;

  /// No description provided for @memoryResetResult.
  ///
  /// In en, this message translates to:
  /// **'Deleted {memories} memories, {triples} graph facts, {nodes} graph nodes.'**
  String memoryResetResult(int memories, int triples, int nodes);

  /// No description provided for @memoryResetPartial.
  ///
  /// In en, this message translates to:
  /// **'Deleted {memories} memories, {triples} graph facts, {nodes} graph nodes; {failed} could not be deleted (you can try again).'**
  String memoryResetPartial(int memories, int triples, int nodes, int failed);

  /// No description provided for @memoryResetCapped.
  ///
  /// In en, this message translates to:
  /// **'The listing hit its limit — there may be memories that were not listed.'**
  String get memoryResetCapped;

  /// No description provided for @memoryResetEmpty.
  ///
  /// In en, this message translates to:
  /// **'This brain had no memories to begin with.'**
  String get memoryResetEmpty;

  /// No description provided for @memoryResetFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not reset: {reason}'**
  String memoryResetFailed(String reason);

  /// No description provided for @debugLanTitle.
  ///
  /// In en, this message translates to:
  /// **'Debug surface (LAN · no auth)'**
  String get debugLanTitle;

  /// No description provided for @debugLanWarning.
  ///
  /// In en, this message translates to:
  /// **'When on, anyone on the same LAN can read and write this brain\'s memory and configuration. Turn it off when done.'**
  String get debugLanWarning;

  /// No description provided for @debugLanSwitch.
  ///
  /// In en, this message translates to:
  /// **'Expose the brain API to the LAN'**
  String get debugLanSwitch;

  /// No description provided for @debugLanStatusUnknown.
  ///
  /// In en, this message translates to:
  /// **'Debug surface: reading…'**
  String get debugLanStatusUnknown;

  /// No description provided for @debugLanStatusOff.
  ///
  /// In en, this message translates to:
  /// **'Debug surface: off'**
  String get debugLanStatusOff;

  /// No description provided for @debugLanStatusListening.
  ///
  /// In en, this message translates to:
  /// **'Debug surface: listening on {port} (no auth)'**
  String debugLanStatusListening(int port);

  /// No description provided for @debugLanStatusFailed.
  ///
  /// In en, this message translates to:
  /// **'Debug surface: failed to start (see the device log)'**
  String get debugLanStatusFailed;

  /// No description provided for @debugLanStatusUnsupported.
  ///
  /// In en, this message translates to:
  /// **'Debug surface: not supported by the installed build'**
  String get debugLanStatusUnsupported;

  /// No description provided for @debugLanShowAddresses.
  ///
  /// In en, this message translates to:
  /// **'Show this device\'s addresses'**
  String get debugLanShowAddresses;

  /// No description provided for @debugLanRestart.
  ///
  /// In en, this message translates to:
  /// **'Restart brain'**
  String get debugLanRestart;

  /// No description provided for @debugLanRestartHint.
  ///
  /// In en, this message translates to:
  /// **'Changes take effect after restarting the brain.'**
  String get debugLanRestartHint;

  /// No description provided for @debugLanThisDevice.
  ///
  /// In en, this message translates to:
  /// **'this device\'s IP'**
  String get debugLanThisDevice;

  /// No description provided for @voiceprintTitle.
  ///
  /// In en, this message translates to:
  /// **'Voiceprint'**
  String get voiceprintTitle;

  /// No description provided for @voiceprintDesc.
  ///
  /// In en, this message translates to:
  /// **'Enroll your own voice so this brain can tell who is speaking. Voiceprint vectors live only in hippocampus and are matched only on this device.'**
  String get voiceprintDesc;

  /// No description provided for @voiceprintEnroll.
  ///
  /// In en, this message translates to:
  /// **'Enroll voice'**
  String get voiceprintEnroll;

  /// No description provided for @voiceprintEnrollStop.
  ///
  /// In en, this message translates to:
  /// **'Stop and enroll'**
  String get voiceprintEnrollStop;

  /// No description provided for @voiceprintIdentify.
  ///
  /// In en, this message translates to:
  /// **'Who is this?'**
  String get voiceprintIdentify;

  /// No description provided for @voiceprintIdentifyStop.
  ///
  /// In en, this message translates to:
  /// **'Stop and identify'**
  String get voiceprintIdentifyStop;

  /// No description provided for @voiceprintRecording.
  ///
  /// In en, this message translates to:
  /// **'Recording… (tap again to finish)'**
  String get voiceprintRecording;

  /// No description provided for @voiceprintWorking.
  ///
  /// In en, this message translates to:
  /// **'Working…'**
  String get voiceprintWorking;

  /// No description provided for @voiceprintNeedIdentity.
  ///
  /// In en, this message translates to:
  /// **'Create your account identity first, then enroll your voice'**
  String get voiceprintNeedIdentity;

  /// No description provided for @voiceprintEnrollOk.
  ///
  /// In en, this message translates to:
  /// **'Enrolled · {count} samples for this person ({dim} dims)'**
  String voiceprintEnrollOk(String count, String dim);

  /// No description provided for @voiceprintIsYou.
  ///
  /// In en, this message translates to:
  /// **'It\'s you (similarity {sim}, confirmed)'**
  String voiceprintIsYou(String sim);

  /// No description provided for @voiceprintOther.
  ///
  /// In en, this message translates to:
  /// **'Someone else: {person} (similarity {sim}, confirmed)'**
  String voiceprintOther(String person, String sim);

  /// No description provided for @voiceprintCandidate.
  ///
  /// In en, this message translates to:
  /// **'Gray-zone candidate: {person} (similarity {sim}, needs confirmation)'**
  String voiceprintCandidate(String person, String sim);

  /// No description provided for @voiceprintNoMatch.
  ///
  /// In en, this message translates to:
  /// **'No match — this voice may not be enrolled yet'**
  String get voiceprintNoMatch;

  /// No description provided for @voiceprintFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed: {reason}'**
  String voiceprintFailed(String reason);

  /// No description provided for @legacyImportTitle.
  ///
  /// In en, this message translates to:
  /// **'Legacy data import'**
  String get legacyImportTitle;

  /// No description provided for @legacyImportDesc.
  ///
  /// In en, this message translates to:
  /// **'Bring the old com.ibloc.debug package’s call records, recordings and voiceprints into this app.'**
  String get legacyImportDesc;

  /// No description provided for @legacyImportNoBundle.
  ///
  /// In en, this message translates to:
  /// **'No migration bundle found'**
  String get legacyImportNoBundle;

  /// No description provided for @legacyImportDetected.
  ///
  /// In en, this message translates to:
  /// **'Bundle found: {records} call records · {recordings} recordings · {voiceprints} voiceprints'**
  String legacyImportDetected(int records, int recordings, int voiceprints);

  /// No description provided for @legacyImportBundleHint.
  ///
  /// In en, this message translates to:
  /// **'Source: {package} ({version})'**
  String legacyImportBundleHint(String package, String version);

  /// No description provided for @legacyImportAction.
  ///
  /// In en, this message translates to:
  /// **'Import into this app'**
  String get legacyImportAction;

  /// No description provided for @legacyImportActionDesc.
  ///
  /// In en, this message translates to:
  /// **'Copies the bundle into this app’s private storage. The old package is only read, never modified.'**
  String get legacyImportActionDesc;

  /// No description provided for @legacyImportRunning.
  ///
  /// In en, this message translates to:
  /// **'Importing…'**
  String get legacyImportRunning;

  /// No description provided for @legacyImportDone.
  ///
  /// In en, this message translates to:
  /// **'Imported {records} records · {recordings} recordings · {voiceprints} voiceprints\nReport: {path}'**
  String legacyImportDone(
    int records,
    int recordings,
    int voiceprints,
    String path,
  );

  /// No description provided for @legacyImportClose.
  ///
  /// In en, this message translates to:
  /// **'Got it'**
  String get legacyImportClose;

  /// No description provided for @legacyImportUnreadable.
  ///
  /// In en, this message translates to:
  /// **'Cannot read the legacy package data'**
  String get legacyImportUnreadable;

  /// No description provided for @legacyImportRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get legacyImportRetry;

  /// No description provided for @legacyImportFailed.
  ///
  /// In en, this message translates to:
  /// **'Import failed: {reason}'**
  String legacyImportFailed(String reason);

  /// No description provided for @legacyImportArchived.
  ///
  /// In en, this message translates to:
  /// **'Archived: {records} records · {recordings} recordings'**
  String legacyImportArchived(int records, int recordings);

  /// No description provided for @legacyImportArchivePath.
  ///
  /// In en, this message translates to:
  /// **'Archive: {path}'**
  String legacyImportArchivePath(String path);

  /// No description provided for @legacyArchiveTitle.
  ///
  /// In en, this message translates to:
  /// **'Legacy data'**
  String get legacyArchiveTitle;

  /// No description provided for @legacyArchiveEmpty.
  ///
  /// In en, this message translates to:
  /// **'No legacy data imported yet'**
  String get legacyArchiveEmpty;

  /// No description provided for @legacyArchiveRecordLine.
  ///
  /// In en, this message translates to:
  /// **'{time} · {direction} · {transcript} · {recordings} recordings'**
  String legacyArchiveRecordLine(
    String time,
    String direction,
    String transcript,
    int recordings,
  );

  /// No description provided for @legacyArchiveNoTranscript.
  ///
  /// In en, this message translates to:
  /// **'(no transcript)'**
  String get legacyArchiveNoTranscript;

  /// No description provided for @legacyArchiveFieldNumber.
  ///
  /// In en, this message translates to:
  /// **'Number: {number}'**
  String legacyArchiveFieldNumber(String number);

  /// No description provided for @legacyArchiveFieldTime.
  ///
  /// In en, this message translates to:
  /// **'Time: {time}'**
  String legacyArchiveFieldTime(String time);

  /// No description provided for @legacyArchiveFieldDirection.
  ///
  /// In en, this message translates to:
  /// **'Direction: {direction}'**
  String legacyArchiveFieldDirection(String direction);

  /// No description provided for @legacyArchiveFieldStatus.
  ///
  /// In en, this message translates to:
  /// **'Status: {status}'**
  String legacyArchiveFieldStatus(String status);

  /// No description provided for @legacyArchiveFieldRecordings.
  ///
  /// In en, this message translates to:
  /// **'Recordings: {count}'**
  String legacyArchiveFieldRecordings(int count);

  /// No description provided for @legacyArchiveFieldVerdict.
  ///
  /// In en, this message translates to:
  /// **'Verdict: {category} (risk {score}) — {reason}'**
  String legacyArchiveFieldVerdict(String category, int score, String reason);

  /// No description provided for @legacyArchiveVerdictPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'This verdict was a placeholder in the old package, not a real verdict.'**
  String get legacyArchiveVerdictPlaceholder;

  /// No description provided for @legacyArchiveFieldTranscript.
  ///
  /// In en, this message translates to:
  /// **'Transcript'**
  String get legacyArchiveFieldTranscript;

  /// No description provided for @legacyImportArchiveDamaged.
  ///
  /// In en, this message translates to:
  /// **'Archive is incomplete: {reason}'**
  String legacyImportArchiveDamaged(String reason);

  /// No description provided for @lanSharedTitle.
  ///
  /// In en, this message translates to:
  /// **'LAN brain sharing'**
  String get lanSharedTitle;

  /// No description provided for @lanSharedDesc.
  ///
  /// In en, this message translates to:
  /// **'Share your brain with whitelisted devices on the same network.'**
  String get lanSharedDesc;

  /// No description provided for @lanSharedEnable.
  ///
  /// In en, this message translates to:
  /// **'Allow LAN sharing'**
  String get lanSharedEnable;

  /// No description provided for @lanSharedEnableHint.
  ///
  /// In en, this message translates to:
  /// **'Off by default. When on, only whitelisted devices can use your brain.'**
  String get lanSharedEnableHint;

  /// No description provided for @lanSharedCurrent.
  ///
  /// In en, this message translates to:
  /// **'Current network'**
  String get lanSharedCurrent;

  /// No description provided for @lanSharedCurrentWifi.
  ///
  /// In en, this message translates to:
  /// **'Wi-Fi: {ssid}'**
  String lanSharedCurrentWifi(String ssid);

  /// No description provided for @lanSharedCurrentCidr.
  ///
  /// In en, this message translates to:
  /// **'Subnet: {cidr}'**
  String lanSharedCurrentCidr(String cidr);

  /// No description provided for @lanSharedCurrentKind.
  ///
  /// In en, this message translates to:
  /// **'Network type: {kind}'**
  String lanSharedCurrentKind(String kind);

  /// No description provided for @lanSharedIdentityUnknown.
  ///
  /// In en, this message translates to:
  /// **'Current network unavailable (the system has not reported it yet)'**
  String get lanSharedIdentityUnknown;

  /// No description provided for @lanSharedDegraded.
  ///
  /// In en, this message translates to:
  /// **'Degraded'**
  String get lanSharedDegraded;

  /// No description provided for @lanSharedNoSsid.
  ///
  /// In en, this message translates to:
  /// **'Wi-Fi name unavailable => judging by subnet only'**
  String get lanSharedNoSsid;

  /// No description provided for @lanSharedNoCidr.
  ///
  /// In en, this message translates to:
  /// **'Current subnet unavailable => sharing paused'**
  String get lanSharedNoCidr;

  /// No description provided for @lanSharedCellular.
  ///
  /// In en, this message translates to:
  /// **'On cellular => LAN sharing does not apply'**
  String get lanSharedCellular;

  /// No description provided for @lanSharedPeers.
  ///
  /// In en, this message translates to:
  /// **'Nearby brain devices'**
  String get lanSharedPeers;

  /// No description provided for @lanSharedNoPeers.
  ///
  /// In en, this message translates to:
  /// **'No nearby brain devices found yet.'**
  String get lanSharedNoPeers;

  /// No description provided for @lanSharedAdd.
  ///
  /// In en, this message translates to:
  /// **'Add to whitelist'**
  String get lanSharedAdd;

  /// No description provided for @lanSharedEntries.
  ///
  /// In en, this message translates to:
  /// **'Whitelisted devices'**
  String get lanSharedEntries;

  /// No description provided for @lanSharedEmpty.
  ///
  /// In en, this message translates to:
  /// **'No whitelisted devices yet.'**
  String get lanSharedEmpty;

  /// No description provided for @lanSharedRemove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get lanSharedRemove;

  /// No description provided for @lanSharedEntryDims.
  ///
  /// In en, this message translates to:
  /// **'Requires: {dims}'**
  String lanSharedEntryDims(String dims);

  /// No description provided for @lanPairTitle.
  ///
  /// In en, this message translates to:
  /// **'LAN pairing'**
  String get lanPairTitle;

  /// No description provided for @lanPairTitleHint.
  ///
  /// In en, this message translates to:
  /// **'Start a pairing, enter a code, approve or refuse, check status, revoke.'**
  String get lanPairTitleHint;

  /// No description provided for @lanPairProviderTitle.
  ///
  /// In en, this message translates to:
  /// **'I provide (peers connect to me)'**
  String get lanPairProviderTitle;

  /// No description provided for @lanPairConsumerTitle.
  ///
  /// In en, this message translates to:
  /// **'I consume (I connect to a peer)'**
  String get lanPairConsumerTitle;

  /// No description provided for @lanPairAddress.
  ///
  /// In en, this message translates to:
  /// **'This device address'**
  String get lanPairAddress;

  /// No description provided for @lanPairBegin.
  ///
  /// In en, this message translates to:
  /// **'Generate a pairing code'**
  String get lanPairBegin;

  /// No description provided for @lanPairCodeHint.
  ///
  /// In en, this message translates to:
  /// **'Give this code to the peer in person (out of band)'**
  String get lanPairCodeHint;

  /// No description provided for @lanPairCode.
  ///
  /// In en, this message translates to:
  /// **'Pairing code'**
  String get lanPairCode;

  /// No description provided for @lanPairClaims.
  ///
  /// In en, this message translates to:
  /// **'Pending requests'**
  String get lanPairClaims;

  /// No description provided for @lanPairNoPending.
  ///
  /// In en, this message translates to:
  /// **'No pending requests'**
  String get lanPairNoPending;

  /// No description provided for @lanPairCapabilities.
  ///
  /// In en, this message translates to:
  /// **'What to share'**
  String get lanPairCapabilities;

  /// No description provided for @lanPairTierInference.
  ///
  /// In en, this message translates to:
  /// **'Model inference'**
  String get lanPairTierInference;

  /// No description provided for @lanPairTierFiles.
  ///
  /// In en, this message translates to:
  /// **'Model file distribution'**
  String get lanPairTierFiles;

  /// No description provided for @lanPairTierMemory.
  ///
  /// In en, this message translates to:
  /// **'Memory area'**
  String get lanPairTierMemory;

  /// No description provided for @lanPairTierAgents.
  ///
  /// In en, this message translates to:
  /// **'Per-agent'**
  String get lanPairTierAgents;

  /// No description provided for @lanPairTierPending.
  ///
  /// In en, this message translates to:
  /// **'Not available in this cut (blade 3)'**
  String get lanPairTierPending;

  /// No description provided for @lanPairMemoryReadOnly.
  ///
  /// In en, this message translates to:
  /// **'Memory is read-only in v1'**
  String get lanPairMemoryReadOnly;

  /// No description provided for @lanPairApprove.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get lanPairApprove;

  /// No description provided for @lanPairDeny.
  ///
  /// In en, this message translates to:
  /// **'Refuse'**
  String get lanPairDeny;

  /// No description provided for @lanPairGrants.
  ///
  /// In en, this message translates to:
  /// **'Established pairings'**
  String get lanPairGrants;

  /// No description provided for @lanPairEmptyGrants.
  ///
  /// In en, this message translates to:
  /// **'No pairings yet'**
  String get lanPairEmptyGrants;

  /// No description provided for @lanPairHost.
  ///
  /// In en, this message translates to:
  /// **'Peer address'**
  String get lanPairHost;

  /// No description provided for @lanPairPort.
  ///
  /// In en, this message translates to:
  /// **'Port'**
  String get lanPairPort;

  /// No description provided for @lanPairChoosePeer.
  ///
  /// In en, this message translates to:
  /// **'Pick a peer'**
  String get lanPairChoosePeer;

  /// No description provided for @lanPairEnterCode.
  ///
  /// In en, this message translates to:
  /// **'Enter pairing code'**
  String get lanPairEnterCode;

  /// No description provided for @lanPairClaim.
  ///
  /// In en, this message translates to:
  /// **'Connect'**
  String get lanPairClaim;

  /// No description provided for @lanPairTickets.
  ///
  /// In en, this message translates to:
  /// **'Connected peers'**
  String get lanPairTickets;

  /// No description provided for @lanPairNoTickets.
  ///
  /// In en, this message translates to:
  /// **'No connected peers yet'**
  String get lanPairNoTickets;

  /// No description provided for @lanPairAudit.
  ///
  /// In en, this message translates to:
  /// **'Audit log'**
  String get lanPairAudit;

  /// No description provided for @lanPairNoAudit.
  ///
  /// In en, this message translates to:
  /// **'No audit records yet'**
  String get lanPairNoAudit;

  /// No description provided for @lanPairClaimState.
  ///
  /// In en, this message translates to:
  /// **'Status: {state}'**
  String lanPairClaimState(String state);

  /// No description provided for @lanPairReserved.
  ///
  /// In en, this message translates to:
  /// **'Not available in this release (reserved)'**
  String get lanPairReserved;

  /// No description provided for @lanPairIdentityUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Current network identity unavailable'**
  String get lanPairIdentityUnavailable;

  /// No description provided for @lanPairIdentityUnavailableHint.
  ///
  /// In en, this message translates to:
  /// **'The Wi-Fi name cannot be read (Android 12 and below need the location permission) => peers whose whitelist entry requires the Wi-Fi name cannot connect; make the entry subnet-only instead.'**
  String get lanPairIdentityUnavailableHint;

  /// No description provided for @layoutBrandName.
  ///
  /// In en, this message translates to:
  /// **'Shadow'**
  String get layoutBrandName;

  /// No description provided for @layoutBrandSubtitle.
  ///
  /// In en, this message translates to:
  /// **'影'**
  String get layoutBrandSubtitle;

  /// No description provided for @neuronFailureInsufficientDiskSpace.
  ///
  /// In en, this message translates to:
  /// **'Not enough disk space'**
  String get neuronFailureInsufficientDiskSpace;

  /// No description provided for @neuronFailureNetwork.
  ///
  /// In en, this message translates to:
  /// **'Network failure'**
  String get neuronFailureNetwork;

  /// No description provided for @neuronFailureVerification.
  ///
  /// In en, this message translates to:
  /// **'Verification failed (sha256 mismatch)'**
  String get neuronFailureVerification;

  /// No description provided for @neuronFailureSourceUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Download source unavailable'**
  String get neuronFailureSourceUnavailable;

  /// No description provided for @neuronFailureOther.
  ///
  /// In en, this message translates to:
  /// **'Other failure'**
  String get neuronFailureOther;

  /// No description provided for @neuronRemovalDeleted.
  ///
  /// In en, this message translates to:
  /// **'Removed'**
  String get neuronRemovalDeleted;

  /// No description provided for @neuronRemovalNotInstalled.
  ///
  /// In en, this message translates to:
  /// **'Was not installed (idempotent success)'**
  String get neuronRemovalNotInstalled;

  /// No description provided for @neuronRemovalPartial.
  ///
  /// In en, this message translates to:
  /// **'Only partially removed'**
  String get neuronRemovalPartial;

  /// No description provided for @neuronDownloadPickSource.
  ///
  /// In en, this message translates to:
  /// **'Pick a download source'**
  String get neuronDownloadPickSource;

  /// No description provided for @neuronDownloadSourceAuto.
  ///
  /// In en, this message translates to:
  /// **'Automatic (fall back by priority)'**
  String get neuronDownloadSourceAuto;

  /// No description provided for @neuronDownloadSourceUnreachable.
  ///
  /// In en, this message translates to:
  /// **'This source is unreachable right now'**
  String get neuronDownloadSourceUnreachable;

  /// No description provided for @neuronUnavailableTitle.
  ///
  /// In en, this message translates to:
  /// **'Models that cannot be downloaded / used right now (neuron says why)'**
  String get neuronUnavailableTitle;

  /// No description provided for @neuronUnavailableUnsupported.
  ///
  /// In en, this message translates to:
  /// **'Explicitly unsupported by neuron'**
  String get neuronUnavailableUnsupported;

  /// No description provided for @neuronUnavailableRuntimeOnly.
  ///
  /// In en, this message translates to:
  /// **'Supported, but there is no one-click download'**
  String get neuronUnavailableRuntimeOnly;

  /// No description provided for @neuronUnavailableUnknown.
  ///
  /// In en, this message translates to:
  /// **'neuron gave no reason'**
  String get neuronUnavailableUnknown;

  /// No description provided for @neuronCategoryLocalReady.
  ///
  /// In en, this message translates to:
  /// **'Local (ready)'**
  String get neuronCategoryLocalReady;

  /// No description provided for @neuronCategoryLocalDownloadable.
  ///
  /// In en, this message translates to:
  /// **'Local (downloadable)'**
  String get neuronCategoryLocalDownloadable;

  /// No description provided for @neuronCategoryRuntimeOnly.
  ///
  /// In en, this message translates to:
  /// **'Supported, but there is no one-click download'**
  String get neuronCategoryRuntimeOnly;

  /// No description provided for @neuronCategoryCloudOnly.
  ///
  /// In en, this message translates to:
  /// **'Cloud API only (no open weights)'**
  String get neuronCategoryCloudOnly;

  /// No description provided for @neuronCategoryHardwareInsufficient.
  ///
  /// In en, this message translates to:
  /// **'Hardware insufficient (does not fit this machine)'**
  String get neuronCategoryHardwareInsufficient;

  /// No description provided for @neuronCategoryArchitectureUnsupported.
  ///
  /// In en, this message translates to:
  /// **'Architecture unsupported'**
  String get neuronCategoryArchitectureUnsupported;

  /// No description provided for @neuronTypeFaceUnavailable.
  ///
  /// In en, this message translates to:
  /// **'The model-type face could not be read — the groups below fall back to the old engine grouping for now (download and removal still work).'**
  String get neuronTypeFaceUnavailable;

  /// No description provided for @neuronTypeUnknownGroup.
  ///
  /// In en, this message translates to:
  /// **'neuron gave no type'**
  String get neuronTypeUnknownGroup;

  /// No description provided for @proactiveTitle.
  ///
  /// In en, this message translates to:
  /// **'Proactive update'**
  String get proactiveTitle;

  /// No description provided for @proactiveNotificationText.
  ///
  /// In en, this message translates to:
  /// **'{label}: {body}'**
  String proactiveNotificationText(String label, String body);

  /// No description provided for @chatTimelineTitle.
  ///
  /// In en, this message translates to:
  /// **'Chat history'**
  String get chatTimelineTitle;

  /// No description provided for @chatTimelineEmptyTitle.
  ///
  /// In en, this message translates to:
  /// **'No chat history yet'**
  String get chatTimelineEmptyTitle;

  /// No description provided for @chatTimelineEmptyHint.
  ///
  /// In en, this message translates to:
  /// **'Say the first thing — the history stays right here'**
  String get chatTimelineEmptyHint;

  /// No description provided for @chatTimelineNoHistory.
  ///
  /// In en, this message translates to:
  /// **'Nothing older'**
  String get chatTimelineNoHistory;

  /// No description provided for @chatTimelineLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'History could not be loaded: {error}'**
  String chatTimelineLoadFailed(String error);

  /// No description provided for @chatTimelineRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get chatTimelineRetry;

  /// No description provided for @chatTimelineJumpToLatest.
  ///
  /// In en, this message translates to:
  /// **'Jump to latest'**
  String get chatTimelineJumpToLatest;

  /// No description provided for @chatTimelineLoadingOlder.
  ///
  /// In en, this message translates to:
  /// **'Loading older messages…'**
  String get chatTimelineLoadingOlder;

  /// No description provided for @chatTimelineRecallUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This one cannot answer yet: history search is not connected'**
  String get chatTimelineRecallUnavailable;

  /// No description provided for @chatTimelineRecallUnavailableHint.
  ///
  /// In en, this message translates to:
  /// **'Scroll up for now, or wait for the interface'**
  String get chatTimelineRecallUnavailableHint;

  /// No description provided for @chatTimelineRecallHitsTitle.
  ///
  /// In en, this message translates to:
  /// **'Cited these'**
  String get chatTimelineRecallHitsTitle;

  /// No description provided for @chatTimelineCitedByRecall.
  ///
  /// In en, this message translates to:
  /// **'Cited by search'**
  String get chatTimelineCitedByRecall;

  /// No description provided for @chatTimelineSelectionMode.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get chatTimelineSelectionMode;

  /// No description provided for @chatTimelineSelectionCount.
  ///
  /// In en, this message translates to:
  /// **'{count} selected'**
  String chatTimelineSelectionCount(int count);

  /// No description provided for @chatTimelineCopySelectionJson.
  ///
  /// In en, this message translates to:
  /// **'Copy as chat history JSON'**
  String get chatTimelineCopySelectionJson;

  /// No description provided for @chatTimelineExitSelection.
  ///
  /// In en, this message translates to:
  /// **'Exit selection'**
  String get chatTimelineExitSelection;

  /// No description provided for @chatTimelineAskHint.
  ///
  /// In en, this message translates to:
  /// **'Looking for something from before? Just ask below — e.g. \"what did we talk about yesterday\"'**
  String get chatTimelineAskHint;

  /// No description provided for @chatTimelineRecallNoMatch.
  ///
  /// In en, this message translates to:
  /// **'Nothing related found'**
  String get chatTimelineRecallNoMatch;

  /// No description provided for @chatTimelineRecallDegraded.
  ///
  /// In en, this message translates to:
  /// **'Some search sources are not connected — results may be incomplete'**
  String get chatTimelineRecallDegraded;

  /// No description provided for @chatTimelineNotLoadedYet.
  ///
  /// In en, this message translates to:
  /// **'That one is not loaded yet — scroll up'**
  String get chatTimelineNotLoadedYet;

  /// No description provided for @chatTimelineRecallNoHistory.
  ///
  /// In en, this message translates to:
  /// **'No chat history yet'**
  String get chatTimelineRecallNoHistory;

  /// No description provided for @chatTimelineRecallPending.
  ///
  /// In en, this message translates to:
  /// **'Searching history…'**
  String get chatTimelineRecallPending;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'zh'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'zh':
      return AppLocalizationsZh();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}

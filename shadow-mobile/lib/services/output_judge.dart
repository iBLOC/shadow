/// Judges one generated text: **did the backend really answer?**
///
/// ⚠️ **「出了字」不等于「出了人话」。**
///
/// GPU legs (OpenCL / Vulkan) do not answer on a real phone: the bench
/// measured OpenCL returning "all F" garbage and Vulkan hanging silently
/// (`bench-tools/android-bench-results/REPORT.md`, section 二).
/// Garbage still has characters ⇒ ⇒ it still converts into a token count
/// ⇒ ⇒ it still produces a **plausible speed** ⇒ ⇒ a **fake number** in the
/// profile — the same "failure that looks like success" family as the
/// bridge's stub mode, one level deeper.
///
/// ⇒ ⇒ So a run has to be judged on the **text**, not on the clock.
///
/// This file is deliberately **pure Dart** (no Flutter, no plugin) ⇒ ⇒ the
/// judgement is unit-testable without a device.
library;

/// The verdict for one generated text.
class OutputJudge {
  const OutputJudge.ok(this.text) : reason = null;

  const OutputJudge.fail(this.reason) : text = null;

  /// The usable text (null when the run failed).
  final String? text;

  /// Why the run failed (null when it succeeded).
  final String? reason;

  /// True when the text looks like a real answer.
  bool get ok => text != null;

  /// Shortest text we are willing to measure.
  ///
  /// The token count is **derived** from the character count (chars / 4),
  /// so a text shorter than this cannot carry a meaningful number - and a
  /// two-character answer is itself a sign that nothing really ran.
  static const int minChars = 8;

  /// The share the single most common character may take.
  ///
  /// Real prose never has one character above ~40%. The measured OpenCL
  /// garbage ("FFFFFFFF…") sits at 100%.
  static const double maxCharShare = 0.5;

  /// Judge one raw generation.
  ///
  /// Returns [OutputJudge.fail] with the reason when the text cannot be
  /// trusted, so the caller records a **failed run** instead of a speed.
  static OutputJudge judge(String? raw) {
    final trimmed = (raw ?? '').trim();
    if (trimmed.isEmpty) {
      return const OutputJudge.fail('generation produced no text');
    }
    if (trimmed.length < minChars) {
      return OutputJudge.fail(
          'generation produced only ${trimmed.length} chars (too short to measure)');
    }

    final counts = <String, int>{};
    var nonSpace = 0;
    for (final rune in trimmed.runes) {
      final ch = String.fromCharCode(rune);
      if (ch.trim().isEmpty) continue;
      nonSpace++;
      counts[ch] = (counts[ch] ?? 0) + 1;
    }
    if (nonSpace == 0) {
      return const OutputJudge.fail('generation produced only whitespace');
    }

    var top = 0;
    for (final n in counts.values) {
      if (n > top) top = n;
    }
    final share = top / nonSpace;
    if (share > maxCharShare) {
      return OutputJudge.fail('generation looks degenerate '
          '(one character is ${(share * 100).round()}% of the output)');
    }

    return OutputJudge.ok(trimmed);
  }
}

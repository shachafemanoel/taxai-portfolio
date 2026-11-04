import Foundation

/// Tolerant decode/merge for `DocumentEntity.reviewReasonsRaw` during legacy repair.
enum ReviewReasonsRepair {
  static func decodeTolerant(_ raw: String?) -> (reasons: [String], wasMalformed: Bool) {
    guard let raw, !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      return ([], false)
    }
    guard let data = raw.data(using: .utf8),
          let decoded = try? JSONDecoder().decode([String].self, from: data)
    else {
      return ([], true)
    }
    return (decoded, false)
  }

  /// Preserves existing reasons, dedupes, tolerates malformed JSON, and re-encodes.
  static func merge(
    existing raw: String?,
    adding newReasons: [String],
    repairMalformed: Bool
  ) -> String? {
    let (existing, wasMalformed) = decodeTolerant(raw)
    var merged = existing
    if repairMalformed, wasMalformed {
      merged.append("malformed_review_reasons_repaired")
    }
    for reason in newReasons where !reason.isEmpty {
      if !merged.contains(reason) {
        merged.append(reason)
      }
    }
    merged.sort()
    return DocumentReviewValidation.encodeReasons(merged)
  }
}

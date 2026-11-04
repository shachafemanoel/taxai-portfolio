import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("ReviewReasonsRepair")
struct ReviewReasonsRepairTests {
  @Test("Decodes valid JSON reasons")
  func decodesValidJSON() {
    let raw = DocumentReviewValidation.encodeReasons(["missing_invoice_number", "zero_total"])
    let (reasons, malformed) = ReviewReasonsRepair.decodeTolerant(raw)
    #expect(malformed == false)
    #expect(reasons.contains("missing_invoice_number"))
    #expect(reasons.contains("zero_total"))
  }

  @Test("Treats invalid JSON as malformed")
  func treatsInvalidJSONAsMalformed() {
    let (reasons, malformed) = ReviewReasonsRepair.decodeTolerant("not-json")
    #expect(malformed == true)
    #expect(reasons.isEmpty)
  }

  @Test("Merge dedupes and preserves existing reasons")
  func mergeDedupes() {
    let raw = DocumentReviewValidation.encodeReasons(["missing_invoice_number"])
    let merged = ReviewReasonsRepair.merge(
      existing: raw,
      adding: ["missing_invoice_number", "zero_total"],
      repairMalformed: false
    )
    let decoded = DocumentReviewValidation.decodeReasons(merged)
    #expect(decoded == ["missing_invoice_number", "zero_total"])
  }

  @Test("Malformed JSON repair adds repair reason")
  func malformedRepairAddsReason() {
    let merged = ReviewReasonsRepair.merge(
      existing: "{broken",
      adding: ["zero_total"],
      repairMalformed: true
    )
    let decoded = DocumentReviewValidation.decodeReasons(merged)
    #expect(decoded.contains("malformed_review_reasons_repaired"))
    #expect(decoded.contains("zero_total"))
  }
}

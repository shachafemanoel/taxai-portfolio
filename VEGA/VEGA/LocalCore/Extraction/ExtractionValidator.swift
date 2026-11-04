import Foundation

enum ExtractionValidator {
    struct Result: Sendable, Equatable {
        var isValid: Bool { reasons.isEmpty }
        let reasons: [String]
    }

    static func validate(
        subtotal: Double?,
        vat: Double?,
        total: Double?,
        issueDate: Date?,
        supplierName: String?
    ) -> Result {
        var reasons: [String] = []
        if supplierName?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
            reasons.append("missing_supplier")
        }
        if issueDate == nil {
            reasons.append("missing_issue_date")
        }
        if (total ?? 0) <= 0 {
            reasons.append("missing_total")
        }
        if let subtotal, let vat, let total, abs((subtotal + vat) - total) > 0.10 {
            reasons.append("amount_mismatch")
        }
        return Result(reasons: reasons)
    }
}

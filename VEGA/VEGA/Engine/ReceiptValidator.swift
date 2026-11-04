import Foundation

/// Result of validating an extracted receipt/invoice against Israeli tax rules.
struct ReceiptValidation: Sendable, Equatable {
    /// Machine-readable reason codes (also used as review flags).
    var reviewReasons: [String]
    /// 0.0–1.0 confidence derived from the issues found.
    var confidence: Double

    var isValid: Bool { reviewReasons.isEmpty }
    var needsReview: Bool { !reviewReasons.isEmpty }
}

/// On-device validation of extracted receipt/invoice fields.
/// Implements `israeli-receipt-scanner` Step 7.
enum ReceiptValidator {

    /// Tolerance (₪) for arithmetic checks across many rounded line items.
    static let tolerance: Double = 0.10

    static func validate(
        subtotal: Double?,
        vat: Double?,
        total: Double?,
        taxId: String?,
        date: Date?,
        currency: String = "ILS",
        isOsekPatur: Bool = false,
        rate: Double = IsraeliVATEngine.currentRate,
        now: Date = .now
    ) -> ReceiptValidation {
        var reasons: [String] = []

        // 1. total = subtotal + vat
        if let subtotal, let vat, let total, abs(subtotal + vat - total) > tolerance {
            reasons.append("inconsistent_totals")
        }

        // 2. VAT consistent with the 1/6 rule (skip for osek patur, which has no VAT)
        if !isOsekPatur, let total, total > 0, let vat {
            let expected = IsraeliVATEngine.vatFromGross(total, rate: rate)
            // Looser tolerance: mixed/zero-rated items legitimately reduce VAT.
            if vat > 0, abs(vat - expected) > max(tolerance, expected * 0.02) {
                reasons.append("suspicious_vat")
            }
        }

        // 3. Osek patur receipts must not carry VAT
        if isOsekPatur, let vat, vat > tolerance {
            reasons.append("osek_patur_with_vat")
        }

        // 4. Tax ID must be a valid 9-digit Israeli number
        if let taxId, !taxId.isEmpty, !isValidIsraeliID(taxId) {
            reasons.append("invalid_tax_id")
        }

        // 5. Date present and not in the future
        if let date {
            if date > now { reasons.append("future_date") }
        } else {
            reasons.append("missing_date")
        }

        // 6. Missing total is a hard blocker
        if total == nil || (total ?? 0) <= 0 {
            reasons.append("missing_total")
        }

        // 7. Currency must be ILS
        if currency.uppercased() != "ILS" {
            reasons.append("non_ils_currency")
        }

        return ReceiptValidation(reviewReasons: reasons, confidence: confidence(for: reasons))
    }

    // MARK: - Confidence

    private static let penalties: [String: Double] = [
        "missing_total": 0.40,
        "inconsistent_totals": 0.30,
        "suspicious_vat": 0.25,
        "osek_patur_with_vat": 0.20,
        "invalid_tax_id": 0.15,
        "missing_date": 0.15,
        "future_date": 0.15,
        "non_ils_currency": 0.20,
    ]

    private static func confidence(for reasons: [String]) -> Double {
        let total = reasons.reduce(0.0) { $0 + (penalties[$1] ?? 0.05) }
        return max(0.0, 1.0 - total)
    }

    // MARK: - Israeli ID / Tax number check digit (Luhn-like, mod 10)

    /// Validates a 9-digit Israeli ID / company / dealer number including its check digit.
    static func isValidIsraeliID(_ raw: String) -> Bool {
        let digits = raw.filter(\.isNumber)
        guard digits.count == 9 else { return false }
        var sum = 0
        for (index, char) in digits.enumerated() {
            guard let d = char.wholeNumberValue else { return false }
            let weight = index % 2 == 0 ? 1 : 2
            let product = d * weight
            sum += product > 9 ? product - 9 : product
        }
        return sum % 10 == 0
    }
}

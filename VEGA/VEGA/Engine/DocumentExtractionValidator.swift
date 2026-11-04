import Foundation

// MARK: - Validation Result

struct ExtractionValidationResult: Sendable, Equatable {
    let reasons: [String]
    let resolvedCurrency: String
    let resolvedTaxPeriod: String?

    var needsReview: Bool { !reasons.isEmpty }
    var validationStatus: String { reasons.isEmpty ? "valid" : "pending" }
}

// MARK: - Validator

/// Deterministic pre-save validation of a `DocumentExtractionSuggestion`.
///
/// Rule: AI suggests. Deterministic code validates. User confirms.
/// This validator runs BEFORE any field is committed to `DocumentEntity`.
enum DocumentExtractionValidator {

    /// Monetary tolerance in minor units (10 agorot = ₪0.10).
    static let toleranceMinor: Int64 = 10

    static func validate(
        _ suggestion: DocumentExtractionSuggestion,
        isExpense: Bool,
        now: Date = .now
    ) -> ExtractionValidationResult {
        var reasons: [String] = []

        // 1. Total must be positive.
        let total = suggestion.totalAmountMinor ?? 0
        if total <= 0 {
            reasons.append("missing_total")
        }

        // 2. VAT must not be negative.
        let vat = suggestion.vatAmountMinor ?? 0
        if vat < 0 {
            reasons.append("negative_vat")
        }

        // 3. Subtotal + VAT ≈ total (within tolerance in minor units).
        if let sub = suggestion.subtotalAmountMinor, total > 0 {
            let reconstructed = sub + vat
            if abs(reconstructed - total) > toleranceMinor {
                reasons.append("inconsistent_totals")
            }
        }

        // 4. Invoice number required for tax invoices.
        let docType = suggestion.documentType ?? ""
        let isTaxInvoice = docType == "tax_invoice" || docType == "tax_invoice_receipt"
        if isTaxInvoice {
            let num = suggestion.invoiceNumber?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if num.isEmpty { reasons.append("missing_invoice_number") }
        }

        // 5. Supplier tax ID required for expense documents.
        if isExpense {
            let taxId = suggestion.supplierTaxId?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if taxId.isEmpty {
                reasons.append("missing_supplier_tax_id")
            } else if !ReceiptValidator.isValidIsraeliID(taxId) {
                reasons.append("invalid_tax_id")
            }
        }

        // 6. Issue date must exist and not be in the future.
        if let date = suggestion.issueDate {
            if date > now { reasons.append("future_date") }
        } else {
            reasons.append("missing_issue_date")
        }

        // 7. VAT plausibility against the 1/6 rule (skip for zero total).
        if total > 0, vat > 0 {
            let totalDouble = Double(total) / 100
            let vatDouble = Double(vat) / 100
            let rate = suggestion.issueDate.map { IsraeliVATEngine.rate(for: $0) } ?? IsraeliVATEngine.currentRate
            let expected = IsraeliVATEngine.vatFromGross(totalDouble, rate: rate)
            let pct = abs(vatDouble - expected) / max(expected, 1)
            if pct > 0.02 {
                reasons.append("suspicious_vat")
            }
        }

        // 8. Currency: default ILS; flag unsupported.
        let currency = normalizedCurrency(suggestion.currency)
        if currency != "ILS" {
            reasons.append("non_ils_currency")
        }

        // 9. Tax period from issue date.
        let taxPeriod: String? = suggestion.issueDate.map { TaxPeriodResolver.bimonthlyPeriod(for: $0) }

        return ExtractionValidationResult(
            reasons: reasons,
            resolvedCurrency: currency,
            resolvedTaxPeriod: taxPeriod
        )
    }

    // MARK: - Helpers

    static func normalizedCurrency(_ raw: String?) -> String {
        let upper = (raw ?? "ILS").trimmingCharacters(in: .whitespaces).uppercased()
        return upper.isEmpty ? "ILS" : upper
    }
}

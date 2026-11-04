import Foundation

/// Client-side sanity checks for extracted document numbers, mirroring the backend
/// rules in `src/lib/invoice-processing/invoice-validation-service.ts`.
///
/// These are **warn-only**: they surface issues to the reviewer but never block
/// saving or approving. Returned codes map to Hebrew via `DocumentReviewReason`.
enum DocumentNumberValidation {

    /// Israeli Tax Authority allocation-number threshold (₪, total incl. VAT).
    static let allocationRequiredThreshold: Double = 25_000

    /// Tolerance (₪) for the totals-reconciliation check.
    static let totalsTolerance: Double = 1.5

    /// Plausible VAT-rate band (vat / subtotal), matching the backend band.
    static let vatRateMin: Double = 0.10
    static let vatRateMax: Double = 0.22

    struct Input {
        var subtotal: Double?
        var vat: Double?
        var total: Double?
        var withholding: Double?
        var invoiceNumber: String?
        var allocationNumber: String?
        /// `true` for income invoices (where allocation numbers apply).
        var isInvoice: Bool
    }

    /// Returns review-reason codes for the given numbers (empty == looks fine).
    static func warnings(for input: Input) -> [String] {
        var codes: [String] = []

        let subtotal = input.subtotal
        let vat = input.vat
        let total = input.total
        let withholding = input.withholding ?? 0

        if let total, total < 0 {
            codes.append("negative_amount")
        }

        // Totals reconciliation: subtotal + vat - withholding ≈ total.
        if let subtotal, let vat, let total,
           abs(subtotal + vat - withholding - total) > totalsTolerance {
            codes.append("totals_mismatch")
        }

        // VAT rate plausibility (only meaningful with a positive subtotal + vat).
        if let subtotal, subtotal > 0, let vat, vat > 0 {
            let rate = vat / subtotal
            if rate < vatRateMin || rate > vatRateMax {
                codes.append("invalid_vat_rate")
            }
        }

        if (input.invoiceNumber?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true) {
            codes.append("missing_invoice_number")
        }

        // Allocation number required for income invoices ≥ ₪25,000 (incl. VAT).
        if input.isInvoice,
           let total, total >= allocationRequiredThreshold,
           (input.allocationNumber?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true) {
            codes.append("missing_allocation_number")
        }

        return codes
    }
}

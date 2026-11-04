import Foundation
import Testing
@testable import VEGA

@Suite("DocumentNumberValidation")
struct DocumentNumberValidationTests {

    private func input(
        subtotal: Double? = nil,
        vat: Double? = nil,
        total: Double? = nil,
        withholding: Double? = nil,
        invoiceNumber: String? = "1001",
        allocationNumber: String? = nil,
        isInvoice: Bool = false
    ) -> DocumentNumberValidation.Input {
        DocumentNumberValidation.Input(
            subtotal: subtotal,
            vat: vat,
            total: total,
            withholding: withholding,
            invoiceNumber: invoiceNumber,
            allocationNumber: allocationNumber,
            isInvoice: isInvoice
        )
    }

    @Test("Reconciled 18% VAT totals produce no warnings")
    func cleanTotals() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 18, total: 118)
        )
        #expect(warnings.isEmpty)
    }

    @Test("Totals that don't reconcile beyond tolerance are flagged")
    func totalsMismatch() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 18, total: 130)
        )
        #expect(warnings.contains("totals_mismatch"))
    }

    @Test("Rounding within ₪1.5 tolerance does not flag a mismatch")
    func totalsWithinTolerance() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 18, total: 119)
        )
        #expect(!warnings.contains("totals_mismatch"))
    }

    @Test("Withholding tax is subtracted in the reconciliation")
    func withholdingReconciles() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 18, total: 108, withholding: 10)
        )
        #expect(!warnings.contains("totals_mismatch"))
    }

    @Test("A VAT rate far outside the band is flagged")
    func vatRateOutOfBand() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 40, total: 140)
        )
        #expect(warnings.contains("invalid_vat_rate"))
    }

    @Test("Missing invoice number is flagged")
    func missingInvoiceNumber() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 100, vat: 18, total: 118, invoiceNumber: "  ")
        )
        #expect(warnings.contains("missing_invoice_number"))
    }

    @Test("Invoices ≥ ₪25,000 without an allocation number are flagged")
    func allocationRequiredAboveThreshold() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 25_000, vat: 4_500, total: 29_500, isInvoice: true)
        )
        #expect(warnings.contains("missing_allocation_number"))
    }

    @Test("Allocation number is not required below the threshold")
    func allocationNotRequiredBelowThreshold() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 1_000, vat: 180, total: 1_180, isInvoice: true)
        )
        #expect(!warnings.contains("missing_allocation_number"))
    }

    @Test("Allocation requirement does not apply to expenses")
    func allocationNotRequiredForExpenses() {
        let warnings = DocumentNumberValidation.warnings(
            for: input(subtotal: 25_000, vat: 4_500, total: 29_500, isInvoice: false)
        )
        #expect(!warnings.contains("missing_allocation_number"))
    }

    @Test("Backend reason codes map to Hebrew, unknown codes pass through")
    func hebrewMapping() {
        #expect(DocumentReviewReason.hebrew("totals_mismatch").contains("מתאזנים"))
        #expect(DocumentReviewReason.hebrew("שגיאה כלשהי") == "שגיאה כלשהי")
    }
}

import Foundation
import Testing
@testable import VEGA

@Suite("DocumentExtractionValidator")
struct DocumentExtractionValidatorTests {
    private let validTaxId = "513999904"
    private let jan10 = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 1, day: 10))!
    private let future = Calendar.gregorian.date(byAdding: .day, value: 30, to: .now)!

    // MARK: - Happy path

    @Test("Valid income invoice with all fields passes")
    func validIncome() {
        let s = DocumentExtractionSuggestion(
            documentType: "tax_invoice",
            supplierName: "Acme Ltd",
            supplierTaxId: validTaxId,
            invoiceNumber: "INV-001",
            issueDate: jan10,
            subtotalAmountMinor: 100_000,
            vatAmountMinor: 18_000,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.isEmpty)
        #expect(!result.needsReview)
        #expect(result.validationStatus == "valid")
    }

    @Test("Valid expense receipt without invoice number passes")
    func validExpenseReceipt() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            supplierName: "Office Depot",
            supplierTaxId: validTaxId,
            issueDate: jan10,
            subtotalAmountMinor: 50_000,
            vatAmountMinor: 9_000,
            totalAmountMinor: 59_000,
            currency: "ILS",
            confidence: 0.85
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(result.reasons.isEmpty)
    }

    // MARK: - Missing fields

    @Test("Missing invoice number on tax_invoice flagged")
    func missingInvoiceNumber() {
        let s = DocumentExtractionSuggestion(
            documentType: "tax_invoice",
            invoiceNumber: nil,
            issueDate: jan10,
            subtotalAmountMinor: 100_000,
            vatAmountMinor: 18_000,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("missing_invoice_number"))
    }

    @Test("Empty invoice number string flagged the same as nil")
    func emptyInvoiceNumber() {
        var s = DocumentExtractionSuggestion(documentType: "tax_invoice", invoiceNumber: "   ", issueDate: jan10, totalAmountMinor: 118_000, currency: "ILS", confidence: 0.9)
        s.vatAmountMinor = 18_000
        s.subtotalAmountMinor = 100_000
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("missing_invoice_number"))
    }

    @Test("Missing supplier tax ID on expense flagged")
    func missingSupplierTaxIdExpense() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            supplierTaxId: nil,
            issueDate: jan10,
            totalAmountMinor: 59_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(result.reasons.contains("missing_supplier_tax_id"))
    }

    @Test("Missing supplier tax ID on income is NOT flagged")
    func missingSupplierTaxIdIncome() {
        let s = DocumentExtractionSuggestion(
            documentType: "tax_invoice",
            supplierTaxId: nil,
            invoiceNumber: "INV-001",
            issueDate: jan10,
            subtotalAmountMinor: 100_000,
            vatAmountMinor: 18_000,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(!result.reasons.contains("missing_supplier_tax_id"))
    }

    @Test("Zero total flagged as missing_total")
    func zeroTotal() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            totalAmountMinor: 0,
            currency: "ILS",
            confidence: 0.5
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(result.reasons.contains("missing_total"))
    }

    @Test("Nil total flagged as missing_total")
    func nilTotal() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            currency: "ILS",
            confidence: 0.5
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(result.reasons.contains("missing_total"))
    }

    @Test("Missing issue date flagged")
    func missingIssueDate() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: nil,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("missing_issue_date"))
    }

    @Test("Future issue date flagged")
    func futureIssueDate() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: future,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: Date())
        #expect(result.reasons.contains("future_date"))
    }

    // MARK: - Amount consistency

    @Test("Inconsistent totals flagged")
    func inconsistentTotals() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            subtotalAmountMinor: 100_000,
            vatAmountMinor: 18_000,
            totalAmountMinor: 200_000,     // wrong
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("inconsistent_totals"))
    }

    @Test("Consistent totals within tolerance pass")
    func consistentTotals() {
        // 100_000 + 18_000 = 118_000 — exact match.
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            subtotalAmountMinor: 100_000,
            vatAmountMinor: 18_000,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(!result.reasons.contains("inconsistent_totals"))
    }

    // MARK: - VAT plausibility

    @Test("Suspicious VAT (way off 1/6 rule) flagged")
    func suspiciousVAT() {
        // Total ₪1180 → expected VAT ₪180. Claim ₪50 → suspicious.
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            subtotalAmountMinor: 113_000,
            vatAmountMinor: 5_000,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("suspicious_vat"))
    }

    // MARK: - Currency

    @Test("Non-ILS currency flagged")
    func nonILSCurrency() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            totalAmountMinor: 100_000,
            currency: "USD",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.reasons.contains("non_ils_currency"))
    }

    @Test("Nil currency defaults to ILS without flagging")
    func nilCurrencyDefaultsToILS() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            totalAmountMinor: 118_000,
            currency: nil,
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(!result.reasons.contains("non_ils_currency"))
        #expect(result.resolvedCurrency == "ILS")
    }

    // MARK: - Tax period assignment

    @Test("Issue date resolves to correct bimonthly period", arguments: [
        (1, "2026-01/2026-02"),
        (2, "2026-01/2026-02"),
        (5, "2026-05/2026-06"),
        (6, "2026-05/2026-06"),
        (7, "2026-07/2026-08"),
        (12, "2026-11/2026-12"),
    ])
    func taxPeriodFromIssueDate(month: Int, expected: String) {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: month, day: 15))!
        let s = DocumentExtractionSuggestion(issueDate: date, totalAmountMinor: 118_000, currency: "ILS", confidence: 0.9)
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.resolvedTaxPeriod == expected)
    }

    @Test("Missing issue date yields nil tax period")
    func nilTaxPeriodWhenNoDate() {
        let s = DocumentExtractionSuggestion(issueDate: nil, totalAmountMinor: 118_000, currency: "ILS", confidence: 0.9)
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.resolvedTaxPeriod == nil)
    }

    // MARK: - Invalid tax ID

    @Test("Invalid supplier tax ID on expense flagged")
    func invalidTaxId() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            supplierTaxId: "123456789",   // fails check digit
            issueDate: jan10,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(result.reasons.contains("invalid_tax_id"))
    }

    @Test("Valid supplier tax ID on expense does not flag invalid_tax_id")
    func validTaxIdNotFlagged() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            supplierTaxId: validTaxId,
            issueDate: jan10,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: true, now: .now)
        #expect(!result.reasons.contains("invalid_tax_id"))
    }

    // MARK: - needsReview / validationStatus

    @Test("needsReview is true when there are reasons")
    func needsReviewTrue() {
        let s = DocumentExtractionSuggestion(totalAmountMinor: 0, currency: "ILS", confidence: 0)
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(result.needsReview)
        #expect(result.validationStatus == "pending")
    }

    @Test("needsReview is false for a clean document")
    func needsReviewFalse() {
        let s = DocumentExtractionSuggestion(
            documentType: "receipt",
            issueDate: jan10,
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.9
        )
        let result = DocumentExtractionValidator.validate(s, isExpense: false, now: .now)
        #expect(!result.needsReview)
        #expect(result.validationStatus == "valid")
    }
}

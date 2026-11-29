import Foundation
import Testing
@testable import VEGA

@Suite("MockDocumentFieldExtractionProvider")
struct MockDocumentFieldExtractionProviderTests {

    @Test("Returns stubbed result")
    func returnsStubbedResult() async throws {
        let stub = DocumentExtractionSuggestion(
            supplierName: "Test Co",
            invoiceNumber: "INV-999",
            issueDate: Calendar.gregorian.date(from: DateComponents(year: 2026, month: 3, day: 1)),
            totalAmountMinor: 118_000,
            currency: "ILS",
            confidence: 0.95
        )
        let provider = MockDocumentFieldExtractionProvider(result: stub)
        let result = try await provider.extractFields(from: "some ocr text", fileContext: .unknown)
        #expect(result == stub)
        #expect(provider.callCount == 1)
    }

    @Test("Increments call count on repeated calls")
    func incrementsCallCount() async throws {
        let provider = MockDocumentFieldExtractionProvider()
        _ = try await provider.extractFields(from: "text", fileContext: .unknown)
        _ = try await provider.extractFields(from: "text", fileContext: .unknown)
        #expect(provider.callCount == 2)
    }

    @Test("Throws when shouldThrow is true")
    func throwsWhenConfigured() async {
        let provider = MockDocumentFieldExtractionProvider()
        provider.shouldThrow = true
        await #expect(throws: MockExtractionError.stubbed) {
            _ = try await provider.extractFields(from: "text", fileContext: .unknown)
        }
    }

    @Test("Default stub has non-zero confidence")
    func defaultConfidence() async throws {
        let provider = MockDocumentFieldExtractionProvider()
        let result = try await provider.extractFields(from: "x", fileContext: .unknown)
        #expect(result.confidence == 0.9)
    }
}

@Suite("FallbackRuleBasedExtractionProvider")
struct FallbackRuleBasedExtractionProviderTests {

    @Test("Empty OCR text produces empty suggestion without crashing")
    func emptyText() async throws {
        let provider = FallbackRuleBasedExtractionProvider()
        let result = try await provider.extractFields(from: "", fileContext: .unknown)
        #expect(result.totalAmountMinor == nil)
        #expect(result.invoiceNumber == nil)
        #expect(result.currency == "ILS")
    }

    @Test("Extracts issuer name and total from Hebrew invoice text")
    func basicHebrewInvoice() async throws {
        let text = """
        חשבונית מס מספר 12345
        מס' עוסק: 000000034
        לפני מע"מ: 1,000
        מע"מ 18%: 180
        סה"כ לתשלום: 1,180
        """
        let provider = FallbackRuleBasedExtractionProvider()
        let result = try await provider.extractFields(from: text, fileContext: .unknown)
        #expect(result.supplierTaxId == "000000034")
        #expect(result.invoiceNumber == "12345")
        #expect(result.totalAmountMinor ?? 0 > 0)
    }

    @Test("Currency defaults to ILS when not specified in text")
    func currencyDefaultsToILS() async throws {
        let provider = FallbackRuleBasedExtractionProvider()
        let result = try await provider.extractFields(from: "חשבונית סה״כ 100", fileContext: .unknown)
        #expect(result.currency == "ILS")
    }
}

@Suite("VATSessionStore period math (delegates to TaxPeriodResolver)")
struct VATSessionStorePeriodTests {

    @Test("Multi-year forward offset (+12 periods)")
    func multiYearForward() {
        let result = VATSessionStore.bimonthlyPeriod(from: "2026-01/2026-02", offset: 12)
        #expect(result == "2028-01/2028-02")
    }

    @Test("Multi-year backward offset (-12 periods)")
    func multiYearBackward() {
        let result = VATSessionStore.bimonthlyPeriod(from: "2026-01/2026-02", offset: -12)
        #expect(result == "2024-01/2024-02")
    }

    @Test("Single step forward")
    func singleStepForward() {
        #expect(VATSessionStore.bimonthlyPeriod(from: "2026-01/2026-02", offset: 1) == "2026-03/2026-04")
    }

    @Test("Year boundary rollover backward")
    func yearBoundaryBackward() {
        #expect(VATSessionStore.bimonthlyPeriod(from: "2026-01/2026-02", offset: -1) == "2025-11/2025-12")
    }

    @Test("Year boundary rollover forward")
    func yearBoundaryForward() {
        #expect(VATSessionStore.bimonthlyPeriod(from: "2026-11/2026-12", offset: 1) == "2027-01/2027-02")
    }
}

@Suite("TaxPeriod canonical format in save path")
struct TaxPeriodCanonicalFormatTests {

    @Test("bimonthlyPeriod(for:) returns slash format for all months", arguments: [
        (1, "2026-01/2026-02"),
        (2, "2026-01/2026-02"),
        (3, "2026-03/2026-04"),
        (6, "2026-05/2026-06"),
        (7, "2026-07/2026-08"),
        (11, "2026-11/2026-12"),
        (12, "2026-11/2026-12"),
    ])
    func canonicalPeriodFormat(month: Int, expected: String) {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: month, day: 15))!
        let period = TaxPeriodResolver.bimonthlyPeriod(for: date)
        #expect(period == expected)
    }

    @Test("Period format contains slash separator (not triple-hyphen)")
    func usesSlashSeparator() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 5, day: 14))!
        let period = TaxPeriodResolver.bimonthlyPeriod(for: date)
        #expect(period.contains("/"))
        // Must NOT look like "YYYY-MM-MM" (the legacy format from IsraeliVATEngine.period).
        let parts = period.split(separator: "/")
        #expect(parts.count == 2)
    }

    @Test("2026-05-14 maps to May-Jun period (from plan spec)")
    func specExampleMay14() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 5, day: 14))!
        #expect(TaxPeriodResolver.bimonthlyPeriod(for: date) == "2026-05/2026-06")
    }

    @Test("2026-06-30 maps to May-Jun period (from plan spec)")
    func specExampleJun30() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 6, day: 30))!
        #expect(TaxPeriodResolver.bimonthlyPeriod(for: date) == "2026-05/2026-06")
    }

    @Test("2026-07-01 maps to Jul-Aug period (from plan spec)")
    func specExampleJul1() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 7, day: 1))!
        #expect(TaxPeriodResolver.bimonthlyPeriod(for: date) == "2026-07/2026-08")
    }
}

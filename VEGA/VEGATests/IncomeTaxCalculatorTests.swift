import Testing
@testable import VEGA

@Suite("IncomeTaxCalculator 2026")
struct IncomeTaxCalculatorTests {
    let calc = IncomeTaxCalculator(year: 2026)

    // MARK: - Income Tax Brackets

    @Test("Zero income → zero tax")
    func zeroIncome() {
        #expect(calc.annualTax(for: 0) == 0)
    }

    @Test("Income within first bracket (10%)")
    func firstBracket() {
        // ₪50,000 × 10% = ₪5,000 — personal credit ₪8,250 → 0
        let tax = calc.annualTax(for: 50_000)
        #expect(tax == 0)
    }

    @Test("Income at top of first bracket")
    func firstBracketTop() {
        // ₪84,120 × 10% = ₪8,412 — personal credit ₪8,250 → ₪162
        let tax = calc.annualTax(for: 84_120)
        #expect(abs(tax - 162.0) < 1.0)
    }

    @Test("Cross-bracket calculation")
    func crossBracket() {
        // ₪150,000: first 84,120 @ 10% = 8,412 | next 36,600 @ 14% = 5,124 | remaining 29,280 @ 20% = 5,856
        // Total before credit: 19,392 | After credit (8,250): 11,142
        let tax = calc.annualTaxBeforeCredit(for: 150_000)
        #expect(abs(tax - 19_392) < 10)
        let afterCredit = calc.annualTax(for: 150_000)
        #expect(abs(afterCredit - 11_142) < 10)
    }

    @Test("Top bracket (47%) — actual 2026 calculation")
    func topBracket() {
        // ₪1M annual: brackets sum ≈ ₪360,228 before credit → ₪351,978 after ₪8,250 credit
        let tax = calc.annualTax(for: 1_000_000)
        #expect(tax > 300_000)
        #expect(tax < 400_000)
        #expect(abs(tax - 351_977) < 500)  // within ₪500 of expected value
    }

    // MARK: - National Insurance (BI)

    @Test("BI at low ceiling")
    func biLowCeiling() {
        // Monthly ₪7,320 × 5.97% × 12 ≈ ₪5,243
        let bi = calc.annualBI(for: 7_320 * 12)
        #expect(abs(bi - 5_243) < 50)
    }

    @Test("BI above low ceiling applies two rates")
    func biHighTier() {
        // Monthly ₪20,000
        // Low tier: ₪7,320 × 5.97% = ₪437
        // High tier: (₪20,000 − ₪7,320) × 17.83% = ₪2,260
        // Monthly BI ≈ ₪2,697; Annual ≈ ₪32,364
        let bi = calc.annualBI(for: 20_000 * 12)
        #expect(abs(bi - 32_364) < 200)
    }

    @Test("BI capped at high ceiling")
    func biCapped() {
        let bi1 = calc.annualBI(for: 49_030 * 12)
        let bi2 = calc.annualBI(for: 60_000 * 12)
        #expect(bi1 == bi2)  // No additional BI above high ceiling
    }

    // MARK: - Summary

    @Test("Summary total burden is income tax + BI")
    func summaryTotal() {
        let s = calc.summary(for: 200_000)
        #expect(abs(s.totalAnnualBurden - (s.annualIncomeTax + s.annualBI)) < 0.01)
    }

    @Test("Quarterly advance is one-quarter of annual burden")
    func quarterlyAdvance() {
        let s = calc.summary(for: 200_000)
        #expect(abs(s.quarterlyAdvance - s.totalAnnualBurden / 4) < 1.0)
    }
}

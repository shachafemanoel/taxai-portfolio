import Testing
@testable import VEGA

@Suite("MoneyFormatter")
struct MoneyFormatterTests {
    let formatter = MoneyFormatter.shared

    @Test("ILS formatting includes currency symbol")
    func ilsSymbol() {
        let result = formatter.formatILS(1_234.56)
        #expect(result.contains("₪") || result.contains("ILS"))
    }

    @Test("Positive amount — no accounting parentheses")
    func positiveAccounting() {
        let result = formatter.formatAccounting(500)
        #expect(!result.hasPrefix("("))
    }

    @Test("Negative amount — wrapped in parentheses")
    func negativeAccounting() {
        let result = formatter.formatAccounting(-500)
        #expect(result.hasPrefix("("))
        #expect(result.hasSuffix(")"))
    }

    @Test("Zero amount — not negative")
    func zeroAmount() {
        let result = formatter.formatAccounting(0)
        #expect(!result.hasPrefix("("))
    }

    // MARK: - Period labels

    @Test("Monthly period label in Hebrew")
    func monthlyPeriodLabel() {
        let label = formatter.periodLabel(for: "2026-01")
        #expect(label.contains("ינואר"))
        #expect(label.contains("2026"))
    }

    @Test("Bimonthly period label shows both months")
    func bimonthlyPeriodLabel() {
        let label = formatter.periodLabel(for: "2026-01/2026-02")
        #expect(label.contains("ינואר"))
        #expect(label.contains("פברואר"))
        #expect(label.contains("2026"))
    }

    @Test("Unknown period returns original string")
    func unknownPeriod() {
        let label = formatter.periodLabel(for: "invalid")
        #expect(label == "invalid")
    }

    // MARK: - Percentage

    @Test("18% VAT rate formatted correctly")
    func vatRatePercent() {
        let result = formatter.formatPercent(0.18)
        #expect(result.contains("18") || result.contains("١٨"))
    }
}

import Foundation
import Testing
@testable import VEGA

@Suite("DeductionRules")
struct DeductionRulesTests {
    @Test("Vehicle / fuel / transport are ⅔ deductible")
    func twoThirds() {
        for c in ["vehicle", "fuel", "transport", "car", "רכב", "דלק"] {
            #expect(abs(DeductionRules.ratio(for: c) - 2.0 / 3.0) < 0.0001)
        }
    }

    @Test("Meals / entertainment / gifts are non-deductible")
    func nonDeductible() {
        for c in ["meals", "food", "entertainment", "gifts", "ארוחות", "אירוח"] {
            #expect(DeductionRules.ratio(for: c) == 0.0)
        }
    }

    @Test("Office / software / communications are fully deductible")
    func fullyDeductible() {
        for c in ["office", "software", "communications", "rent", "professional", nil] {
            #expect(DeductionRules.ratio(for: c) == 1.0)
        }
    }

    @Test("Osek patur cannot deduct any input VAT")
    func osekPaturZero() {
        for c in ["office", "vehicle", "software"] {
            #expect(DeductionRules.ratio(for: c, businessType: .osekPatur) == 0.0)
        }
    }

    @Test("Deductible VAT amount applies the ratio")
    func deductibleAmount() {
        // ₪54 VAT on a vehicle expense → ⅔ → ₪36
        #expect(abs(DeductionRules.deductibleVat(vat: 54, category: "vehicle") - 36.0) < 0.01)
        #expect(DeductionRules.deductibleVat(vat: 108, category: "meals") == 0.0)
    }
}

@Suite("IsraeliVATEngine")
struct IsraeliVATEngineTests {
    @Test("1/6 rule extracts VAT from gross")
    func vatFromGross() {
        #expect(IsraeliVATEngine.vatFromGross(1_180) == 180.0)
        #expect(abs(IsraeliVATEngine.vatFromGross(5_850) - 892.37) < 0.01)
    }

    @Test("Split gross into net + VAT")
    func splitGross() {
        let (net, vat) = IsraeliVATEngine.splitGross(1_180)
        #expect(net == 1_000.0)
        #expect(vat == 180.0)
    }

    @Test("Normalize keeps consistent triples, derives inconsistent ones")
    func normalize() {
        let ok = IsraeliVATEngine.normalize(subtotal: 1_000, vat: 180, total: 1_180)
        #expect(ok.subtotal == 1_000 && ok.vat == 180 && ok.total == 1_180)

        // Inconsistent parts → derive from total via 1/6
        let fixed = IsraeliVATEngine.normalize(subtotal: 999, vat: 5, total: 1_180)
        #expect(fixed.vat == 180 && fixed.subtotal == 1_000)
    }

    @Test("VAT rate is 18% from 2025, 17% before")
    func rateByDate() {
        #expect(IsraeliVATEngine.rate(forDateString: "2024-12-31") == 0.17)
        #expect(IsraeliVATEngine.rate(forDateString: "2025-01-01") == 0.18)
    }

    @Test("Form 874 net VAT payable")
    func form874() {
        let form = IsraeliVATEngine.computeForm874(
            sales: [.init(totalAmount: 11_800, vat: 1_800)],
            purchases: [.init(totalAmount: 2_360, vat: 360, category: "office")]
        )
        #expect(form.outputVat == 1_800)
        #expect(form.inputVatClaimed == 360)
        #expect(form.netVat == 1_440)
        #expect(form.amountDue == 1_440)
    }

    @Test("Form 874 separates zero-rated and exempt sales")
    func form874ZeroExempt() {
        let form = IsraeliVATEngine.computeForm874(
            sales: [
                .init(totalAmount: 11_800, vat: 1_800, kind: .standard),
                .init(totalAmount: 5_000, vat: 0, kind: .zeroRated),
                .init(totalAmount: 2_000, vat: 0, kind: .exempt),
            ],
            purchases: []
        )
        #expect(form.outputVat == 1_800)
        #expect(form.zeroRatedSales == 5_000)
        #expect(form.exemptSales == 2_000)
        #expect(form.totalSalesInclVat == 18_800)
    }

    @Test("Osek patur claims no input VAT")
    func form874OsekPatur() {
        let form = IsraeliVATEngine.computeForm874(
            sales: [],
            purchases: [.init(totalAmount: 2_360, vat: 360, category: "office")],
            businessType: .osekPatur
        )
        #expect(form.inputVatClaimed == 0)
    }

    @Test("Bi-monthly period key and filing deadline")
    func periodAndDeadline() {
        let cal = Calendar.gregorian
        let jan = cal.date(from: DateComponents(year: 2026, month: 1, day: 15))!
        #expect(IsraeliVATEngine.period(for: jan, frequency: .bimonthly) == "2026-01-02")
        #expect(IsraeliVATEngine.period(for: jan, frequency: .monthly) == "2026-01")

        let deadlines = IsraeliVATEngine.deadlines(forPeriod: "2026-01-02")
        let expected = cal.date(from: DateComponents(year: 2026, month: 3, day: 15))!
        #expect(deadlines?.manual == expected)
        let onlineExpected = cal.date(from: DateComponents(year: 2026, month: 3, day: 19))!
        #expect(deadlines?.online == onlineExpected)
    }

    @Test("Monthly December deadline rolls into next year")
    func decemberDeadline() {
        let cal = Calendar.gregorian
        let deadlines = IsraeliVATEngine.deadlines(forPeriod: "2026-12")
        #expect(deadlines?.manual == cal.date(from: DateComponents(year: 2027, month: 1, day: 15)))
    }

    @Test("Allocation-number threshold by date")
    func allocationThreshold() {
        let cal = Calendar.gregorian
        #expect(IsraeliVATEngine.allocationThreshold(for: cal.date(from: DateComponents(year: 2025, month: 12, day: 31))!) == nil)
        #expect(IsraeliVATEngine.allocationThreshold(for: cal.date(from: DateComponents(year: 2026, month: 1, day: 1))!) == 10_000)
        #expect(IsraeliVATEngine.allocationThreshold(for: cal.date(from: DateComponents(year: 2026, month: 6, day: 1))!) == 5_000)

        let june = cal.date(from: DateComponents(year: 2026, month: 6, day: 2))!
        #expect(IsraeliVATEngine.allocationNumberRequired(date: june, total: 6_000))
        #expect(!IsraeliVATEngine.allocationNumberRequired(date: june, total: 4_000))
    }

    @Test("Reporting frequency by turnover")
    func frequency() {
        #expect(IsraeliVATEngine.frequency(annualTurnover: 500_000) == .bimonthly)
        #expect(IsraeliVATEngine.frequency(annualTurnover: 2_000_000) == .monthly)
    }
}

@Suite("ReceiptValidator")
struct ReceiptValidatorTests {
    private let validTaxId = "000000034"   // synthetic, passes the Israeli check-digit

    @Test("Consistent invoice with valid fields passes")
    func valid() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 1, day: 10))!
        let result = ReceiptValidator.validate(
            subtotal: 1_000, vat: 180, total: 1_180,
            taxId: validTaxId, date: date, currency: "ILS",
            now: Calendar.gregorian.date(from: DateComponents(year: 2026, month: 2, day: 1))!
        )
        #expect(result.isValid)
        #expect(result.confidence == 1.0)
    }

    @Test("Inconsistent totals flagged")
    func inconsistent() {
        let result = ReceiptValidator.validate(
            subtotal: 1_000, vat: 180, total: 2_000,
            taxId: validTaxId, date: .now
        )
        #expect(result.reviewReasons.contains("inconsistent_totals"))
    }

    @Test("Future date flagged")
    func futureDate() {
        let future = Calendar.gregorian.date(byAdding: .day, value: 30, to: .now)!
        let result = ReceiptValidator.validate(
            subtotal: 1_000, vat: 180, total: 1_180,
            taxId: validTaxId, date: future
        )
        #expect(result.reviewReasons.contains("future_date"))
    }

    @Test("Invalid tax id flagged")
    func invalidTaxId() {
        let result = ReceiptValidator.validate(
            subtotal: 1_000, vat: 180, total: 1_180,
            taxId: "123", date: .now
        )
        #expect(result.reviewReasons.contains("invalid_tax_id"))
    }

    @Test("Osek patur with VAT flagged")
    func osekPaturWithVat() {
        let result = ReceiptValidator.validate(
            subtotal: 1_000, vat: 180, total: 1_180,
            taxId: validTaxId, date: .now, isOsekPatur: true
        )
        #expect(result.reviewReasons.contains("osek_patur_with_vat"))
    }

    @Test("Israeli ID check-digit validation")
    func checkDigit() {
        #expect(ReceiptValidator.isValidIsraeliID("000000034"))
        #expect(!ReceiptValidator.isValidIsraeliID("000000035"))
        #expect(!ReceiptValidator.isValidIsraeliID("12345"))
    }
}

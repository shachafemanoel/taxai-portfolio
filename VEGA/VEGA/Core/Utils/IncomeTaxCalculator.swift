import Foundation

/// Israeli income tax + national insurance calculator for 2026.
/// All values in NIS. Fully unit-testable.
struct IncomeTaxCalculator {
    let year: Int

    // MARK: - 2026 Income Tax Brackets (מדרגות מס הכנסה)

    struct Bracket {
        let upTo: Double     // Annual threshold; Double.infinity for top bracket
        let rate: Double     // Marginal rate
    }

    static let brackets2026: [Bracket] = [
        Bracket(upTo: 84_120,   rate: 0.10),
        Bracket(upTo: 120_720,  rate: 0.14),
        Bracket(upTo: 193_800,  rate: 0.20),
        Bracket(upTo: 269_280,  rate: 0.31),
        Bracket(upTo: 558_960,  rate: 0.35),
        Bracket(upTo: .infinity, rate: 0.47)
    ]

    /// Annual personal tax credit (נקודות זיכוי) — 2026
    static let personalCredit2026: Double = 8_250

    // MARK: - National Insurance (ביטוח לאומי) 2026

    struct BITiers {
        static let lowCeiling: Double = 7_320   // per month
        static let highCeiling: Double = 49_030 // per month
        static let lowRate: Double = 0.0597
        static let highRate: Double = 0.1783
    }

    // MARK: - Calculations

    /// Annual income tax before personal credit.
    func annualTaxBeforeCredit(for annualIncome: Double) -> Double {
        let brackets = Self.brackets2026
        var tax = 0.0
        var previous = 0.0

        for bracket in brackets {
            if annualIncome <= previous { break }
            let top = min(annualIncome, bracket.upTo)
            tax += (top - previous) * bracket.rate
            previous = bracket.upTo
            if bracket.upTo == .infinity { break }
        }
        return tax.rounded(places: 2)
    }

    /// Annual income tax after personal tax credit.
    func annualTax(for annualIncome: Double) -> Double {
        let raw = annualTaxBeforeCredit(for: annualIncome)
        return max(0, raw - Self.personalCredit2026).rounded(places: 2)
    }

    /// Annual national insurance contribution (ביטוח לאומי) for a self-employed individual.
    func annualBI(for annualIncome: Double) -> Double {
        let monthly = annualIncome / 12
        let monthlyBI: Double
        if monthly <= BITiers.lowCeiling {
            monthlyBI = monthly * BITiers.lowRate
        } else if monthly <= BITiers.highCeiling {
            monthlyBI = (BITiers.lowCeiling * BITiers.lowRate) +
                        ((monthly - BITiers.lowCeiling) * BITiers.highRate)
        } else {
            monthlyBI = (BITiers.lowCeiling * BITiers.lowRate) +
                        ((BITiers.highCeiling - BITiers.lowCeiling) * BITiers.highRate)
        }
        return (monthlyBI * 12).rounded(places: 2)
    }

    /// Quarterly advance tax payment estimate (מקדמות).
    func quarterlyAdvance(for projectedAnnualIncome: Double) -> Double {
        let annual = annualTax(for: projectedAnnualIncome) + annualBI(for: projectedAnnualIncome)
        return (annual / 4).rounded(places: 2)
    }

    struct TaxSummary {
        let annualIncomeTax: Double
        let annualBI: Double
        let totalAnnualBurden: Double
        let effectiveRate: Double
        let quarterlyAdvance: Double
    }

    func summary(for annualIncome: Double) -> TaxSummary {
        let incomeTax = annualTax(for: annualIncome)
        let bi = annualBI(for: annualIncome)
        let total = incomeTax + bi
        let effective = annualIncome > 0 ? (total / annualIncome).rounded(places: 4) : 0
        return TaxSummary(
            annualIncomeTax: incomeTax,
            annualBI: bi,
            totalAnnualBurden: total,
            effectiveRate: effective,
            quarterlyAdvance: quarterlyAdvance(for: annualIncome)
        )
    }
}

private extension Double {
    func rounded(places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
}

import Foundation

/// Pure Israeli VAT logic. No I/O, no dependencies. Fully unit-testable.
struct VATCalculator {
    static let vatRate: Double = 0.18
    static let vatDivisor: Double = 1.18

    // MARK: - Output VAT (sales)

    /// Output VAT on a taxable sale.
    func outputVAT(for netAmount: Double) -> Double {
        (netAmount * Self.vatRate).rounded(places: 2)
    }

    /// Splits a total (VAT-inclusive) amount into net + VAT.
    func splitTotal(_ vatInclusiveTotal: Double) -> (net: Double, vat: Double) {
        let net = (vatInclusiveTotal / Self.vatDivisor).rounded(places: 2)
        let vat = (vatInclusiveTotal - net).rounded(places: 2)
        return (net, vat)
    }

    // MARK: - Input VAT (purchases, per category)

    /// Deductible input VAT amount for a given expense category.
    func deductibleInput(amount: Double, vat: Double? = nil, category: String?) -> Double {
        let ratio = deductionRatio(for: category)
        let vatOnPurchase = vat ?? outputVAT(for: amount)
        return (vatOnPurchase * ratio).rounded(places: 2)
    }

    /// Deduction ratio (0.0–1.0) per Israeli VAT rules (חוק מע"מ).
    /// Delegates to `DeductionRules` — the single source of truth — so this never
    /// diverges from the VAT engine or the skills.
    func deductionRatio(for category: String?) -> Double {
        DeductionRules.ratio(for: category)
    }

    // MARK: - Form 874 Fields

    struct Form874 {
        let field1: Double    // Total taxable output transactions
        let field2: Double    // Output VAT (18% of field1)
        let field11: Double   // Total deductible input purchases
        let field16: Double   // Deductible input VAT
        let field21: Double   // Net VAT payable (field2 - field16); positive = pay, negative = refund
    }

    /// Compute Form 874 from lists of income and expense amounts.
    func computeForm874(
        incomes: [(amount: Double, vat: Double)],
        expenses: [(amount: Double, vat: Double, category: String?)]
    ) -> Form874 {
        let totalOutput = incomes.reduce(0.0) { $0 + $1.vat }
        let totalInputBase = expenses.reduce(0.0) { $0 + $1.amount }
        let totalDeductibleInput = expenses.reduce(0.0) { sum, exp in
            sum + deductibleInput(amount: exp.amount, vat: exp.vat, category: exp.category)
        }

        let field1 = incomes.reduce(0.0) { $0 + $1.amount }
        let field2 = totalOutput.rounded(places: 2)
        let field11 = totalInputBase.rounded(places: 2)
        let field16 = totalDeductibleInput.rounded(places: 2)
        let field21 = (field2 - field16).rounded(places: 2)

        return Form874(field1: field1, field2: field2, field11: field11, field16: field16, field21: field21)
    }
}

// MARK: - Helpers

private extension Double {
    func rounded(places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
}

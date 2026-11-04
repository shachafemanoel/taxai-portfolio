import Foundation

// MARK: - Tax Period Summary

struct TaxPeriodSummary: Sendable {
    let period: String
    let incomeTotal: Double          // sum of income_invoice totals
    let expenseTotal: Double         // sum of expense_invoice totals
    let outputVat: Double            // VAT on income (מע"מ עסקאות)
    let inputVat: Double             // claimable VAT on expenses (מע"מ תשומות), after deduction rules
    let withholdingTax: Double       // sum of withholdingTaxAmount from payment_reports
    let netVat: Double               // outputVat - inputVat (what you owe the tax authority)
    let documentCount: Int
    let needsReviewCount: Int
    let pendingCount: Int

    static let empty = TaxPeriodSummary(
        period: "", incomeTotal: 0, expenseTotal: 0,
        outputVat: 0, inputVat: 0, withholdingTax: 0, netVat: 0,
        documentCount: 0, needsReviewCount: 0, pendingCount: 0
    )
}

// MARK: - Calculator

struct TaxCalculator {

    // MARK: - Period Calculation

    static func calculate(from docs: [DocumentRecord], period: String) -> TaxPeriodSummary {
        let approved = docs.filter { $0.isApproved }
        let income   = approved.filter { $0.documentType == "income_invoice" }
        let expenses = approved.filter { $0.documentType == "expense_invoice" }
        let payments = approved.filter { $0.documentType == "payment_report" }

        let incomeTotal  = income.reduce(0.0) { $0 + ($1.total ?? 0) }
        let expenseTotal = expenses.reduce(0.0) { $0 + ($1.total ?? 0) }

        let outputVat = income.reduce(0.0) { $0 + ($1.vatAmount ?? 0) }

        let inputVat = expenses.reduce(0.0) { sum, doc in
            let vat = doc.vatAmount ?? 0
            // DocumentRecord has no category field — use 100% deduction (flagged for review if needed)
            return sum + vat
        }

        let withholdingTax = payments.reduce(0.0) { $0 + ($1.withholdingTaxAmount ?? 0) }

        return TaxPeriodSummary(
            period: period,
            incomeTotal: round2(incomeTotal),
            expenseTotal: round2(expenseTotal),
            outputVat: round2(outputVat),
            inputVat: round2(inputVat),
            withholdingTax: round2(withholdingTax),
            netVat: round2(outputVat - inputVat),
            documentCount: approved.count,
            needsReviewCount: docs.filter { $0.needsReview }.count,
            pendingCount: docs.filter { $0.status == "imported" }.count
        )
    }

    // MARK: - Israeli VAT deduction rules (2025)

    /// Returns the fraction of input VAT claimable for the given expense category.
    /// Delegates to `DeductionRules` (single source of truth).
    static func deductionRatio(for category: String?) -> Double {
        DeductionRules.ratio(for: category)
    }

    // MARK: - VAT Rate

    /// Returns the applicable Israeli VAT rate for a given date string (YYYY-MM-DD).
    /// 17% before 2025-01-01, 18% from 2025-01-01 onward.
    static func vatRate(for issuedAt: String?) -> Double {
        guard let dateStr = issuedAt,
              let year = Int(dateStr.prefix(4)) else { return 0.18 }
        return year >= 2025 ? 0.18 : 0.17
    }

    // MARK: - Private

    private static func round2(_ value: Double) -> Double {
        (value * 100).rounded() / 100
    }
}

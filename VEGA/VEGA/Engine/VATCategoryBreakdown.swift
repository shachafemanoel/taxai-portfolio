import Foundation

/// Computes a professional VAT-by-category breakdown of input (purchase) VAT,
/// entirely on-device. The deduction ratios come from the single source of truth,
/// `DeductionRules`; this type only groups, sums, and reports.
///
/// Pure and testable: `compute(expenses:outputVat:businessType:)` takes plain values.
/// A convenience adapter builds the inputs from a local `VatSessionDTO`.
enum VATCategoryBreakdown {

    /// One purchase line feeding the breakdown.
    struct ExpenseLine: Sendable {
        var category: String?
        var inputVat: Double      // VAT amount, ILS
        var gross: Double         // total incl VAT, ILS
        var vatExemptSupplier: Bool

        init(category: String?, inputVat: Double, gross: Double, vatExemptSupplier: Bool = false) {
            self.category = category
            self.inputVat = inputVat
            self.gross = gross
            self.vatExemptSupplier = vatExemptSupplier
        }
    }

    /// Aggregated figures for one deduction category.
    struct CategoryRow: Identifiable, Sendable, Equatable {
        let category: String        // canonical key (see `VATCategory.normalize`)
        let count: Int
        let grossTotal: Double
        let inputVat: Double
        let deductionRatio: Double  // nominal category ratio, for display ("⅔", "100%"…)
        let deductibleVat: Double   // actual claimable VAT after per-line ratios
        let blockedVat: Double      // inputVat − deductibleVat

        var id: String { category }
        var hebrewLabel: String { VATCategory.label(for: category) }
        var systemImage: String { VATCategory.systemImage(for: category) }
    }

    /// Full result: per-category rows plus period totals.
    struct Result: Sendable, Equatable {
        let categories: [CategoryRow]   // non-empty categories, sorted by input VAT desc
        let totalGross: Double
        let totalInputVat: Double
        let totalDeductibleVat: Double
        let totalBlockedVat: Double
        let outputVat: Double

        /// Net VAT payable using the *deductible* (claimable) input VAT.
        var netVat: Double { (outputVat - totalDeductibleVat).vatRounded(2) }

        static let empty = Result(
            categories: [], totalGross: 0, totalInputVat: 0,
            totalDeductibleVat: 0, totalBlockedVat: 0, outputVat: 0
        )
    }

    /// Pure computation over purchase lines.
    static func compute(
        expenses: [ExpenseLine],
        outputVat: Double,
        businessType: BusinessType
    ) -> Result {
        var grouped: [String: [ExpenseLine]] = [:]
        for line in expenses {
            grouped[VATCategory.normalize(line.category), default: []].append(line)
        }

        var rows: [CategoryRow] = []
        for (key, lines) in grouped {
            let gross = lines.reduce(0) { $0 + $1.gross }.vatRounded(2)
            let inputVat = lines.reduce(0) { $0 + $1.inputVat }.vatRounded(2)
            let deductible = lines.reduce(0.0) { acc, line in
                // `osek_patur` and VAT-exempt suppliers yield a 0 ratio (no input VAT claim).
                let ratio = line.vatExemptSupplier
                    ? 0
                    : DeductionRules.ratio(for: line.category, businessType: businessType)
                return acc + line.inputVat * ratio
            }.vatRounded(2)
            rows.append(
                CategoryRow(
                    category: key,
                    count: lines.count,
                    grossTotal: gross,
                    inputVat: inputVat,
                    deductionRatio: DeductionRules.ratio(for: key, businessType: businessType),
                    deductibleVat: deductible,
                    blockedVat: (inputVat - deductible).vatRounded(2)
                )
            )
        }

        rows.sort { $0.inputVat > $1.inputVat }

        return Result(
            categories: rows,
            totalGross: rows.reduce(0) { $0 + $1.grossTotal }.vatRounded(2),
            totalInputVat: rows.reduce(0) { $0 + $1.inputVat }.vatRounded(2),
            totalDeductibleVat: rows.reduce(0) { $0 + $1.deductibleVat }.vatRounded(2),
            totalBlockedVat: rows.reduce(0) { $0 + $1.blockedVat }.vatRounded(2),
            outputVat: outputVat.vatRounded(2)
        )
    }

    /// Convenience adapter: build the breakdown from a locally-computed VAT session.
    static func compute(session: VatSessionDTO, businessType: BusinessType) -> Result {
        let lines = (session.transactions ?? [])
            .filter { $0.transactionType == "outgoing" }
            .map { tx in
                ExpenseLine(
                    category: tx.category,
                    inputVat: tx.vatAmountIls ?? 0,
                    gross: tx.totalAmountIls ?? 0,
                    vatExemptSupplier: tx.vatExemptSupplier ?? false
                )
            }
        return compute(expenses: lines, outputVat: session.outputVatIls ?? 0, businessType: businessType)
    }
}

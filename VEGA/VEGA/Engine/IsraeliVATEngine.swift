import Foundation

/// Pure Israeli VAT logic — no I/O, no dependencies, fully unit-testable.
/// Single source of truth for VAT extraction, Form 874 (Doch Maam), reporting
/// periods, filing deadlines, and allocation-number thresholds.
/// Implements the `israeli-vat-reporting` skill.
enum IsraeliVATEngine {

    /// Standard Israeli VAT rate, effective 2025-01-01 (was 17% before).
    static let currentRate: Double = 0.18

    // MARK: - VAT Rate by date

    /// VAT rate for a `YYYY-MM-DD` date string. 17% before 2025-01-01, else 18%.
    static func rate(forDateString dateString: String?) -> Double {
        guard let s = dateString, let year = Int(s.prefix(4)) else { return currentRate }
        return year >= 2025 ? 0.18 : 0.17
    }

    /// VAT rate for a `Date`. 17% before 2025-01-01, else 18%.
    static func rate(for date: Date) -> Double {
        let year = Calendar.gregorian.component(.year, from: date)
        return year >= 2025 ? 0.18 : 0.17
    }

    // MARK: - 1/6 rule (כלל השישית)

    /// Extracts the VAT portion from a VAT-inclusive gross amount.
    /// `vat = gross * (rate / (1 + rate))` — e.g. ₪1180 @ 18% → ₪180.
    static func vatFromGross(_ gross: Double, rate: Double = currentRate) -> Double {
        (gross * (rate / (1 + rate))).vatRounded(2)
    }

    /// Splits a VAT-inclusive total into (net, vat).
    static func splitGross(_ gross: Double, rate: Double = currentRate) -> (net: Double, vat: Double) {
        let vat = vatFromGross(gross, rate: rate)
        return ((gross - vat).vatRounded(2), vat)
    }

    /// Reconciles an extracted (subtotal, vat, total) triple. If the parts are
    /// inconsistent with the total, the total is treated as authoritative and the
    /// VAT/subtotal are derived via the 1/6 rule (ports the server `normalizeIsraeliVatLine`).
    static func normalize(
        subtotal: Double?,
        vat: Double?,
        total: Double?,
        rate: Double = currentRate
    ) -> (subtotal: Double, vat: Double, total: Double) {
        if let total, total > 0 {
            if let subtotal, let vat, abs(subtotal + vat - total) <= 0.10 {
                return (subtotal.vatRounded(2), vat.vatRounded(2), total.vatRounded(2))
            }
            let (net, derivedVat) = splitGross(total, rate: rate)
            return (net, derivedVat, total.vatRounded(2))
        }
        // No reliable total — fall back to subtotal + vat.
        let net = (subtotal ?? 0).vatRounded(2)
        let v = (vat ?? net * rate).vatRounded(2)
        return (net, v, (net + v).vatRounded(2))
    }

    // MARK: - VAT transaction line

    struct VATLine: Sendable {
        enum Kind: Sendable { case standard, zeroRated, exempt }
        var totalAmount: Double          // VAT-inclusive
        var vat: Double
        var category: String?
        var kind: Kind
        /// Optional precomputed deductible VAT; when nil it is derived from category.
        var deductibleVat: Double?

        init(
            totalAmount: Double,
            vat: Double,
            category: String? = nil,
            kind: Kind = .standard,
            deductibleVat: Double? = nil
        ) {
            self.totalAmount = totalAmount
            self.vat = vat
            self.category = category
            self.kind = kind
            self.deductibleVat = deductibleVat
        }
    }

    // MARK: - Form 874 (Doch Maam)

    struct Form874: Sendable, Equatable {
        var totalSalesInclVat: Double      // Field 1
        var zeroRatedSales: Double         // Field 2
        var exemptSales: Double            // Field 3
        var outputVat: Double              // Field 4
        var totalPurchasesInclVat: Double  // Field 5
        var inputVatClaimed: Double        // Field 6 (after deduction rules)
        var adjustments: Double            // Field 8
        var netVat: Double                 // Field 7 = 4 - 6 + 8
        var amountDue: Double              // Field 9 (positive = pay, negative = refund)
    }

    /// Computes Form 874 from sales and purchase lines.
    static func computeForm874(
        sales: [VATLine],
        purchases: [VATLine],
        businessType: BusinessType = .osekMorshe,
        adjustments: Double = 0
    ) -> Form874 {
        var totalSales = 0.0, zeroRated = 0.0, exempt = 0.0, outputVat = 0.0
        for s in sales {
            totalSales += s.totalAmount
            switch s.kind {
            case .zeroRated: zeroRated += s.totalAmount
            case .exempt: exempt += s.totalAmount
            case .standard: outputVat += s.vat
            }
        }

        var totalPurchases = 0.0, inputVat = 0.0
        for p in purchases {
            totalPurchases += p.totalAmount
            let deductible = p.deductibleVat
                ?? DeductionRules.deductibleVat(vat: p.vat, category: p.category, businessType: businessType)
            inputVat += deductible
        }

        let output = outputVat.vatRounded(2)
        let input = inputVat.vatRounded(2)
        let net = (output - input + adjustments).vatRounded(2)
        return Form874(
            totalSalesInclVat: totalSales.vatRounded(2),
            zeroRatedSales: zeroRated.vatRounded(2),
            exemptSales: exempt.vatRounded(2),
            outputVat: output,
            totalPurchasesInclVat: totalPurchases.vatRounded(2),
            inputVatClaimed: input,
            adjustments: adjustments.vatRounded(2),
            netVat: net,
            amountDue: net
        )
    }

    // MARK: - Reporting period & frequency

    enum ReportingFrequency: String, Sendable, Codable {
        case monthly
        case bimonthly
    }

    /// Israeli reporting frequency: monthly above ~₪1,725,000 annual turnover, else bi-monthly.
    static let monthlyThreshold: Double = 1_725_000

    static func frequency(annualTurnover: Double) -> ReportingFrequency {
        annualTurnover >= monthlyThreshold ? .monthly : .bimonthly
    }

    /// The reporting-period key for a date.
    /// - monthly  → `"YYYY-MM"`
    /// - bimonthly → `"YYYY-MM-MM"` (e.g. Jan–Feb → `"2026-01-02"`)
    static func period(for date: Date, frequency: ReportingFrequency) -> String {
        let comps = Calendar.gregorian.dateComponents([.year, .month], from: date)
        let year = comps.year ?? 2025
        let month = comps.month ?? 1
        switch frequency {
        case .monthly:
            return String(format: "%04d-%02d", year, month)
        case .bimonthly:
            let startMonth = month % 2 == 0 ? month - 1 : month   // 1,3,5,7,9,11
            return String(format: "%04d-%02d-%02d", year, startMonth, startMonth + 1)
        }
    }

    // MARK: - Filing deadlines

    struct FilingDeadlines: Sendable, Equatable {
        let manual: Date   // 15th of the following month
        let online: Date   // 19th of the following month
    }

    /// Filing deadlines for a period key (`YYYY-MM`, `YYYY-MM-MM`, or `YYYY-MM/YYYY-MM`).
    /// Deadline is the 15th (manual) / 19th (online) of the month after the period's end.
    static func deadlines(forPeriod period: String) -> FilingDeadlines? {
        guard let (year, endMonth) = parseEndMonth(period) else { return nil }
        var y = year
        var m = endMonth + 1
        if m > 12 { m = 1; y += 1 }
        let cal = Calendar.gregorian
        guard let manual = cal.date(from: DateComponents(year: y, month: m, day: 15)),
              let online = cal.date(from: DateComponents(year: y, month: m, day: 19)) else {
            return nil
        }
        return FilingDeadlines(manual: manual, online: online)
    }

    /// Parses a period key into (year, endMonth). Supports:
    /// `"2026-01"` (monthly → end 1), `"2026-01-02"` (bimonthly → end 2),
    /// `"2026-01/2026-02"` (slash bimonthly → end 2).
    static func parseEndMonth(_ period: String) -> (year: Int, endMonth: Int)? {
        if period.contains("/") {
            let parts = period.split(separator: "/")
            guard let last = parts.last else { return nil }
            let comps = last.split(separator: "-")
            guard comps.count == 2, let y = Int(comps[0]), let m = Int(comps[1]) else { return nil }
            return (y, m)
        }
        let comps = period.split(separator: "-")
        switch comps.count {
        case 2:
            guard let y = Int(comps[0]), let m = Int(comps[1]) else { return nil }
            return (y, m)
        case 3:
            guard let y = Int(comps[0]), let endM = Int(comps[2]) else { return nil }
            return (y, endM)
        default:
            return nil
        }
    }

    // MARK: - Allocation number (מספר הקצאה) threshold

    /// Minimum invoice total (incl. VAT) that requires a SHAAM allocation number to
    /// deduct input VAT: ₪10,000 from 2026-01-01, ₪5,000 from 2026-06-01. nil before that.
    static func allocationThreshold(for date: Date) -> Double? {
        let cal = Calendar.gregorian
        if let june2026 = cal.date(from: DateComponents(year: 2026, month: 6, day: 1)),
           date >= june2026 {
            return 5_000
        }
        if let jan2026 = cal.date(from: DateComponents(year: 2026, month: 1, day: 1)),
           date >= jan2026 {
            return 10_000
        }
        return nil
    }

    /// Whether an invoice requires an allocation number to claim its input VAT.
    static func allocationNumberRequired(date: Date, total: Double) -> Bool {
        guard let threshold = allocationThreshold(for: date) else { return false }
        return total >= threshold
    }
}

// MARK: - Calendar helper

extension Calendar {
    /// Shared Gregorian calendar in the current time zone for deterministic VAT date math.
    static let gregorian = Calendar(identifier: .gregorian)
}

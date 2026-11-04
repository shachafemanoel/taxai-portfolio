import Foundation

/// Sole authority for Israeli bimonthly VAT period keys (`YYYY-MM/YYYY-MM`).
enum TaxPeriodResolver {

    /// Current bimonthly period for today.
    static func currentBimonthlyPeriod(reference: Date = .now) -> String {
        let cal = Calendar.gregorian
        let month = cal.component(.month, from: reference)
        let year = cal.component(.year, from: reference)
        return bimonthlyPeriodString(year: year, startMonth: ((month - 1) / 2) * 2 + 1)
    }

    static func bimonthlyPeriod(for date: Date) -> String {
        currentBimonthlyPeriod(reference: date)
    }

    static func bimonthlyPeriod(from period: String, offset: Int) -> String {
        let bounds = parseBounds(period)
        let periodInYear = (bounds.startMonth - 1) / 2
        let absoluteIndex = bounds.startYear * 6 + periodInYear + offset
        let newYear = floorDiv(absoluteIndex, 6)
        let newPeriodInYear = floorMod(absoluteIndex, 6)
        let newStartMonth = newPeriodInYear * 2 + 1
        return bimonthlyPeriodString(year: newYear, startMonth: newStartMonth)
    }

    static func dateRange(for period: String) -> (start: Date, endExclusive: Date, endInclusive: Date) {
        let bounds = parseBounds(period)
        let cal = Calendar.gregorian
        let start = cal.date(from: DateComponents(year: bounds.startYear, month: bounds.startMonth, day: 1)) ?? .now
        var endComps = DateComponents(year: bounds.endYear, month: bounds.endMonth + 1, day: 1)
        if bounds.endMonth == 12 { endComps = DateComponents(year: bounds.endYear + 1, month: 1, day: 1) }
        let endExclusive = cal.date(from: endComps) ?? .now
        let endInclusive = cal.date(byAdding: .day, value: -1, to: endExclusive) ?? endExclusive
        return (start, endExclusive, endInclusive)
    }

    static func bimonthlyPeriodString(year: Int, startMonth: Int) -> String {
        String(format: "%04d-%02d/%04d-%02d", year, startMonth, year, startMonth + 1)
    }

    // MARK: - Private

    private static func floorDiv(_ dividend: Int, _ divisor: Int) -> Int {
        var quotient = dividend / divisor
        let remainder = dividend % divisor
        if remainder != 0, (remainder < 0) != (divisor < 0) {
            quotient -= 1
        }
        return quotient
    }

    private static func floorMod(_ dividend: Int, _ divisor: Int) -> Int {
        let remainder = dividend % divisor
        return remainder < 0 ? remainder + divisor : remainder
    }

    private static func parseBounds(_ period: String) -> (startYear: Int, startMonth: Int, endYear: Int, endMonth: Int) {
        if period.contains("/") {
            let parts = period.split(separator: "/")
            if parts.count == 2 {
                let start = parts[0].split(separator: "-")
                let end = parts[1].split(separator: "-")
                if start.count == 2, end.count == 2,
                   let sy = Int(start[0]), let sm = Int(start[1]),
                   let ey = Int(end[0]), let em = Int(end[1]) {
                    return (sy, sm, ey, em)
                }
            }
        }
        let parts = period.split(separator: "-")
        if parts.count == 3,
           let year = Int(parts[0]),
           let startMonth = Int(parts[1]),
           let endMonth = Int(parts[2]) {
            return (year, startMonth, year, endMonth)
        }
        if parts.count == 2, let year = Int(parts[0]), let month = Int(parts[1]) {
            return (year, month, year, month)
        }

        let now = Calendar.gregorian.dateComponents([.year, .month], from: .now)
        let year = now.year ?? 2026
        let month = now.month ?? 1
        return (year, month, year, month)
    }
}

import Foundation

/// ILS currency formatting with Israeli accounting conventions.
struct MoneyFormatter {
    static let shared = MoneyFormatter()

    private let israeliLocale = Locale(identifier: "he-IL")

    /// Format as ILS: ₪1,234.56
    func formatILS(_ amount: Double) -> String {
        amount.formatted(.currency(code: "ILS").locale(israeliLocale))
    }

    /// Accounting style: positive → ₪1,234, negative → (₪1,234)
    func formatAccounting(_ amount: Double) -> String {
        if amount < 0 {
            return "(\(formatILS(abs(amount))))"
        }
        return formatILS(amount)
    }

    /// Format as percentage: 18.00%
    func formatPercent(_ ratio: Double) -> String {
        ratio.formatted(.percent.precision(.fractionLength(0...2)).locale(israeliLocale))
    }

    /// Short date in Israeli format: dd/MM/yyyy
    func formatDate(_ date: Date) -> String {
        date.formatted(.dateTime.day().month().year().locale(israeliLocale))
    }

    /// Parse an ISO8601 string and format as short date. Returns nil on parse failure.
    func parseAndFormatDate(_ isoString: String) -> String? {
        let parsers: [ISO8601DateFormatter] = [fullISO, basicISO]
        for parser in parsers {
            if let date = parser.date(from: isoString) {
                return formatDate(date)
            }
        }
        // try date-only "YYYY-MM-DD"
        if let date = dateOnlyFormatter.date(from: String(isoString.prefix(10))) {
            return formatDate(date)
        }
        return nil
    }

    /// Normalize a monetary amount: rounds to 2 decimal places and returns a display string.
    func normalizeAmount(_ value: Double) -> String {
        let rounded = (value * 100).rounded() / 100
        return formatILS(rounded)
    }

    nonisolated(unsafe) private static let _fullISO: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    nonisolated(unsafe) private static let _basicISO: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static let _dateOnly: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        return f
    }()

    private var fullISO: ISO8601DateFormatter { MoneyFormatter._fullISO }
    private var basicISO: ISO8601DateFormatter { MoneyFormatter._basicISO }
    private var dateOnlyFormatter: DateFormatter { MoneyFormatter._dateOnly }

    /// Tax period label in Hebrew: "ינואר–פברואר 2026" (bimonthly) or "ינואר 2026" (monthly)
    func periodLabel(for period: String) -> String {
        // Three formats are in use:
        // - "YYYY-MM/YYYY-MM" — iOS-native bimonthly (TaxPeriodResolver)
        // - "YYYY-MM-MM"      — server's bimonthly encoding (getBimonthlyPeriod(), src/lib/vat/calculator.ts)
        // - "YYYY-MM"         — monthly
        let hebrewMonths = [
            "01": "ינואר", "02": "פברואר", "03": "מרץ", "04": "אפריל",
            "05": "מאי",   "06": "יוני",   "07": "יולי", "08": "אוגוסט",
            "09": "ספטמבר","10": "אוקטובר","11": "נובמבר","12": "דצמבר"
        ]

        let slashParts = period.components(separatedBy: "/")
        if slashParts.count == 2 {
            let startComponents = slashParts[0].components(separatedBy: "-")
            let endComponents = slashParts[1].components(separatedBy: "-")
            guard startComponents.count == 2, endComponents.count == 2 else { return period }
            let startMonth = hebrewMonths[startComponents[1]] ?? startComponents[1]
            let endMonth = hebrewMonths[endComponents[1]] ?? endComponents[1]
            return "\(startMonth)–\(endMonth) \(startComponents[0])"
        }

        let dashParts = period.components(separatedBy: "-")
        if dashParts.count == 3 {
            let startMonth = hebrewMonths[dashParts[1]] ?? dashParts[1]
            let endMonth = hebrewMonths[dashParts[2]] ?? dashParts[2]
            return "\(startMonth)–\(endMonth) \(dashParts[0])"
        }
        if dashParts.count == 2 {
            let month = hebrewMonths[dashParts[1]] ?? dashParts[1]
            return "\(month) \(dashParts[0])"
        }
        return period
    }
}

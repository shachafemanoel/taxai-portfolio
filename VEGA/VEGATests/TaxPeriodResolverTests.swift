import Foundation
import Testing
@testable import VEGA

@Suite("TaxPeriodResolver")
struct TaxPeriodResolverTests {
    private let cal = Calendar.gregorian

    private func month(_ year: Int, _ month: Int, day: Int = 15) -> Date {
        cal.date(from: DateComponents(year: year, month: month, day: day))!
    }

    // MARK: - All six Israeli bimonthly periods

    @Test("Maps each month to the correct bimonthly period", arguments: [
        (1, "2026-01/2026-02"),
        (2, "2026-01/2026-02"),
        (3, "2026-03/2026-04"),
        (4, "2026-03/2026-04"),
        (5, "2026-05/2026-06"),
        (6, "2026-05/2026-06"),
        (7, "2026-07/2026-08"),
        (8, "2026-07/2026-08"),
        (9, "2026-09/2026-10"),
        (10, "2026-09/2026-10"),
        (11, "2026-11/2026-12"),
        (12, "2026-11/2026-12"),
    ])
    func currentBimonthlyPeriod(month: Int, expected: String) {
        let period = TaxPeriodResolver.currentBimonthlyPeriod(reference: self.month(2026, month))
        #expect(period == expected)
    }

    @Test("Canonical keys exist for all six bimonthly windows in a year")
    func allSixPeriodKeys() {
        let expected = [
            "2026-01/2026-02",
            "2026-03/2026-04",
            "2026-05/2026-06",
            "2026-07/2026-08",
            "2026-09/2026-10",
            "2026-11/2026-12",
        ]
        for (index, key) in expected.enumerated() {
            let shifted = TaxPeriodResolver.bimonthlyPeriod(from: "2026-01/2026-02", offset: index)
            #expect(shifted == key)
        }
    }

    // MARK: - Year-boundary offsets

    @Test("Nov-Dec + offset 1 => next year Jan-Feb")
    func yearRolloverForward() {
        let next = TaxPeriodResolver.bimonthlyPeriod(from: "2026-11/2026-12", offset: 1)
        #expect(next == "2027-01/2027-02")
    }

    @Test("Jan-Feb + offset -1 => previous year Nov-Dec")
    func yearRolloverBackward() {
        let prev = TaxPeriodResolver.bimonthlyPeriod(from: "2026-01/2026-02", offset: -1)
        #expect(prev == "2025-11/2025-12")
    }

    @Test("Supports multi-period offsets across years", arguments: [
        ("2026-03/2026-04", 2, "2026-07/2026-08"),
        ("2026-03/2026-04", -2, "2025-11/2025-12"),
        ("2026-01/2026-02", 12, "2028-01/2028-02"),
        ("2026-11/2026-12", -12, "2024-11/2024-12"),
        ("2026-01/2026-02", 0, "2026-01/2026-02"),
    ])
    func multiPeriodOffset(period: String, offset: Int, expected: String) {
        #expect(TaxPeriodResolver.bimonthlyPeriod(from: period, offset: offset) == expected)
    }

    // MARK: - Period string formats → date range

    @Test("Parses YYYY-MM/YYYY-MM")
    func slashFormatDateRange() {
        let range = TaxPeriodResolver.dateRange(for: "2026-01/2026-02")
        #expect(cal.component(.month, from: range.start) == 1)
        #expect(cal.component(.month, from: range.endInclusive) == 2)
        #expect(range.start < range.endExclusive)
    }

    @Test("Parses YYYY-MM-MM")
    func hyphenTripleFormatDateRange() {
        let range = TaxPeriodResolver.dateRange(for: "2026-05-06")
        #expect(cal.component(.month, from: range.start) == 5)
        #expect(cal.component(.month, from: range.endInclusive) == 6)
    }

    @Test("Parses YYYY-MM as a single-month window")
    func singleMonthFormatDateRange() {
        let range = TaxPeriodResolver.dateRange(for: "2026-09")
        #expect(cal.component(.year, from: range.start) == 2026)
        #expect(cal.component(.month, from: range.start) == 9)
        #expect(cal.component(.month, from: range.endInclusive) == 9)
    }

    // MARK: - Invalid / fallback behavior

    @Test("Invalid period string falls back to a bounded current-month range")
    func invalidPeriodFallback() {
        let range = TaxPeriodResolver.dateRange(for: "not-a-period")
        #expect(range.start <= range.endInclusive)
        #expect(range.endInclusive < range.endExclusive)
        let now = Date.now
        let startYear = cal.component(.year, from: range.start)
        let nowYear = cal.component(.year, from: now)
        #expect(abs(startYear - nowYear) <= 1)
    }

    @Test("Malformed bimonthly offset input uses the resolver fallback")
    func invalidBimonthlyOffsetInput() {
        #expect(TaxPeriodResolver.bimonthlyPeriod(from: "2026-05-06", offset: 1) == "2026-07/2026-08")
        #expect(TaxPeriodResolver.bimonthlyPeriod(from: "garbage", offset: -1) == TaxPeriodResolver.bimonthlyPeriod(from: TaxPeriodResolver.currentBimonthlyPeriod(), offset: -1))
    }

    @Test("Current bimonthly period resolves odd start month")
    func resolvesBimonthlyPeriod() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 2, day: 10))!
        #expect(TaxPeriodResolver.currentBimonthlyPeriod(reference: date) == "2026-01/2026-02")
    }

    @Test("Moves across year boundary")
    func movesAcrossYear() {
        #expect(TaxPeriodResolver.bimonthlyPeriod(from: "2026-01/2026-02", offset: -1) == "2025-11/2025-12")
        #expect(TaxPeriodResolver.bimonthlyPeriod(from: "2026-11/2026-12", offset: 1) == "2027-01/2027-02")
    }
}

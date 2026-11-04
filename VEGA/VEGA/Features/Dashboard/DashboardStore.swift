import Foundation
import SwiftData
import os

@Observable
@MainActor
final class DashboardStore {
    var summary: DashboardSummaryDTO?
    var briefing: String?
    var isLoading = false
    var error: Error?
    // Organizer: document count summary
    var organizerSummary: PeriodSummary?
    // Tax session: live VAT totals from TaxSessionStore
    var taxSummary: TaxPeriodSummary { env.taxSessionStore.summary }

    private let env: AppEnvironment
    private let briefingCacheKey = "vega.dashboard.briefing"
    private let briefingDateKey  = "vega.dashboard.briefingDate"

    init(env: AppEnvironment) {
        self.env = env
    }

    /// Computes the dashboard summary entirely from local SwiftData (no network).
    func load() async {
        isLoading = true
        error = nil
        let t0 = Date()

        let context = env.container.mainContext
        let period = Self.resolveActivePeriod(context: context)
        Logger.dashboard.info("load: start period=\(period, privacy: .public)")
        let businessType: BusinessType = AppSettingsEntity.fetchOrCreate(in: context).vatExempt
            ? .osekPatur : .osekMorshe
        let session = LocalVATSessionBuilder.build(context: context, period: period, businessType: businessType)
        let range = TaxPeriodResolver.dateRange(for: period)
        let transactions = session.transactions ?? []

        summary = DashboardSummaryDTO(
            generatedAt: ISO8601DateFormatter().string(from: .now),
            periodStart: Self.isoDate(range.start),
            periodEnd: Self.isoDate(range.endInclusive),
            currency: "ILS",
            documentsThisMonth: session.transactionCount,
            processedToday: nil,
            reviewPending: session.reviewCount ?? 0,
            failedToday: nil,
            incomeMonth: session.incomeTotalIls ?? 0,
            expenseMonth: session.expenseTotalIls ?? 0,
            vatEstimated: session.netVatPayableIls ?? 0
        )

        organizerSummary = PeriodSummary(
            period: period,
            incomeCount: transactions.filter { $0.transactionType == "incoming" }.count,
            expenseCount: transactions.filter { $0.transactionType == "outgoing" }.count,
            paymentReportCount: 0,
            needsReviewCount: session.reviewCount ?? 0,
            duplicateCount: 0,
            lastImportDate: nil
        )

        await generateBriefingIfNeeded()
        isLoading = false
        let ms = Int(Date().timeIntervalSince(t0) * 1000)
        Logger.dashboard.info("load: complete (local) durationMs=\(ms)")
    }

    /// Pull-to-refresh just recomputes locally.
    func refresh() async {
        await load()
    }

    private static func isoDate(_ date: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withFullDate]
        return f.string(from: date)
    }

    /// Resolves the bimonthly period the dashboard should summarize: the period
    /// containing the most recent document's issue date, so a device whose only
    /// data is older (e.g. seed/test data) still shows real totals instead of an
    /// all-zero "current period" that happens to have nothing in it. Falls back
    /// to today's period when there are no documents at all.
    private static func resolveActivePeriod(context: ModelContext) -> String {
        var descriptor = FetchDescriptor<DocumentEntity>(
            predicate: #Predicate { !$0.isDeleted },
            sortBy: [SortDescriptor(\.issueDate, order: .reverse)]
        )
        descriptor.fetchLimit = 1
        if let latest = (try? context.fetch(descriptor))?.first {
            return TaxPeriodResolver.bimonthlyPeriod(for: latest.issueDate)
        }
        return TaxPeriodResolver.currentBimonthlyPeriod()
    }

    // MARK: - AI Briefing (once per day)

    private func generateBriefingIfNeeded() async {
        let defaults = UserDefaults.standard
        let lastDate = defaults.object(forKey: briefingDateKey) as? Date

        let isToday = lastDate.map { Calendar.current.isDateInToday($0) } ?? false
        if isToday, let cached = defaults.string(forKey: briefingCacheKey) {
            Logger.dashboard.debug("briefing: serving cached version")
            briefing = cached
            return
        }

        guard let summary else {
            Logger.dashboard.debug("briefing: skipped — no summary loaded")
            return
        }
        guard await env.foundationModels.isAvailable else {
            Logger.dashboard.debug("briefing: skipped — FoundationModels unavailable")
            return
        }

        Logger.dashboard.info("briefing: generating via FoundationModels")
        do {
            let context = """
            Total Income this period: ₪\(Int(summary.totalIncome))
            Total Expenses this period: ₪\(Int(summary.totalExpenses))
            Estimated VAT payable: ₪\(Int(summary.vatBalance))
            Pending Review Documents: \(summary.pendingReviewCount)
            """
            let text = try await env.foundationModels.chat(
                message: "Summarize this period's financial status in 2 short sentences in Hebrew.",
                context: context
            )
            briefing = text
            defaults.set(text, forKey: briefingCacheKey)
            defaults.set(Date.now, forKey: briefingDateKey)
            Logger.dashboard.info("briefing: generated and cached length=\(text.count)")
        } catch {
            Logger.dashboard.warning("briefing: generation failed (non-critical) error=\(error.localizedDescription, privacy: .public)")
        }
    }
}

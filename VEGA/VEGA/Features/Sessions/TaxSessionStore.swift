import Foundation
import os

/// Single source of truth for the current period's tax totals.
/// Updated immediately on-device after each extraction, then authoritative values
/// are fetched from the backend before export or filing.
@Observable
@MainActor
final class TaxSessionStore {
    var summary: TaxPeriodSummary = .empty
    var isLoading = false
    var lastUpdated: Date?
    var error: String?

    private let apiClient: APIClient
    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "TaxSession")

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    // MARK: - On-device instant update (called after each extraction job completes)

    /// Recalculates period totals from approved documents without a network round-trip.
    func refreshOnDevice(docs: [DocumentRecord], period: String) {
        summary = TaxCalculator.calculate(from: docs, period: period)
        lastUpdated = .now
        logger.debug("On-device tax summary updated: income=\(self.summary.incomeTotal) netVat=\(self.summary.netVat)")
    }

    // MARK: - Authoritative server fetch

    /// Fetches the authoritative period summary from the backend.
    /// Call before exporting or filing — on-device totals are approximate.
    func refresh(period: String) async {
        guard !FeatureFlags.localFirstMode else {
            logger.info("Skipping server tax summary fetch in local-first mode for period \(period)")
            return
        }
        isLoading = true
        error = nil
        do {
            let response = try await apiClient.get(
                APIEndpoint.vatPeriodSummary(period: period),
                responseType: VatPeriodSummaryResponse.self
            )
            summary = response.data.toTaxPeriodSummary()
            lastUpdated = .now
            logger.info("Server tax summary fetched for period \(period)")
        } catch {
            self.error = error.localizedDescription
            logger.error("Failed to fetch tax summary: \(error.localizedDescription)")
        }
        isLoading = false
    }
}

// MARK: - Response DTOs

struct VatPeriodSummaryResponse: Codable, Sendable {
    let success: Bool
    let data: VatPeriodSummaryData
}

struct VatPeriodSummaryData: Codable, Sendable {
    let period: String
    let incomeTotal: Double
    let expenseTotal: Double
    let outputVat: Double
    let inputVat: Double
    let netVat: Double
    let withholdingTax: Double
    let documentCount: Int
    let needsReviewCount: Int
    let pendingCount: Int

    enum CodingKeys: String, CodingKey {
        case period
        case incomeTotal = "income_total"
        case expenseTotal = "expense_total"
        case outputVat = "output_vat"
        case inputVat = "input_vat"
        case netVat = "net_vat"
        case withholdingTax = "withholding_tax"
        case documentCount = "document_count"
        case needsReviewCount = "needs_review_count"
        case pendingCount = "pending_count"
    }

    func toTaxPeriodSummary() -> TaxPeriodSummary {
        TaxPeriodSummary(
            period: period,
            incomeTotal: incomeTotal,
            expenseTotal: expenseTotal,
            outputVat: outputVat,
            inputVat: inputVat,
            withholdingTax: withholdingTax,
            netVat: netVat,
            documentCount: documentCount,
            needsReviewCount: needsReviewCount,
            pendingCount: pendingCount
        )
    }
}

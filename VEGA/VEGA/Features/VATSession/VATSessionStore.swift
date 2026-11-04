import Foundation
import os
import SwiftData

@Observable
@MainActor
final class VATSessionStore {
    var session: VatSessionDTO?
    var isLoading = false
    var isRecalculating = false
    /// Retained for view compatibility; always false now that sessions compute locally.
    var isSessionMissing = false
    var error: String?
    var currentPeriod: String = TaxPeriodResolver.currentBimonthlyPeriod()

    /// The user's business type, used for VAT deduction ratios. Read from local settings.
    var businessType: BusinessType {
        AppSettingsEntity.fetchOrCreate(in: container.mainContext).vatExempt ? .osekPatur : .osekMorshe
    }

    private let container: ModelContainer
    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "VATSession")

    init(container: ModelContainer) {
        self.container = container
    }

    /// Computes the VAT session for `currentPeriod` from local SwiftData documents.
    func load() async {
        compute()
    }

    /// Recomputes the VAT session locally (no network).
    func recalculate() async {
        compute()
    }

    private func compute() {
        isLoading = true
        isRecalculating = true
        error = nil
        isSessionMissing = false
        let context = container.mainContext
        let businessType: BusinessType = AppSettingsEntity.fetchOrCreate(in: context).vatExempt
            ? .osekPatur : .osekMorshe
        let computed = LocalVATSessionBuilder.build(
            context: context,
            period: currentPeriod,
            businessType: businessType
        )
        session = computed
        logger.info("VAT session computed locally period=\(self.currentPeriod, privacy: .public) transactions=\(computed.transactionCount ?? 0) netVat=\(computed.netVatPayableIls ?? 0)")
        isLoading = false
        isRecalculating = false
    }

    func movePeriod(by offset: Int) {
        currentPeriod = VATSessionStore.bimonthlyPeriod(from: currentPeriod, offset: offset)
        error = nil
        isSessionMissing = false
        compute()
    }

    // MARK: - Period helpers

    nonisolated static func currentBimonthlyPeriod() -> String {
        TaxPeriodResolver.currentBimonthlyPeriod()
    }

    nonisolated static func bimonthlyPeriod(from period: String, offset: Int) -> String {
        TaxPeriodResolver.bimonthlyPeriod(from: period, offset: offset)
    }
}

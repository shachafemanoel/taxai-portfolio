import Foundation
import os

@Observable
@MainActor
final class VATReportStore {
    var reportResponse: VATReportResponse?
    var config: VATConfigDTO?
    var pendingPeriods: [String] = []
    var selectedPeriod: String = ""
    var insights: [VATInsightItem] = []
    var aiSummary: String?
    var submitResult: VATSubmitResponse?
    var currentSession: TaxSession?
    var showApprovalSheet = false
    var showCategoryReview = false

    var isLoading = false
    var isSubmitting = false
    var isLoadingInsights = false
    var isLoadingConfig = false
    var showConfigSheet = false
    var showSubmitConfirm = false
    var showInsights = false
    var error: Error?
    var submitError: String?

    let env: AppEnvironment

    init(env: AppEnvironment) {
        self.env = env
        selectedPeriod = currentPeriod()
    }

    // MARK: - Load current session

    func loadCurrentSession() async {
        do {
            let resp = try await env.apiClient.get(APIEndpoint.sessionCurrent, responseType: CurrentSessionResponse.self)
            currentSession = resp.session
        } catch {
            Logger.vat.warning("loadCurrentSession failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Load report

    func load() async {
        guard !selectedPeriod.isEmpty else { return }
        Logger.vat.info("load: start period=\(self.selectedPeriod, privacy: .public)")
        isLoading = true
        error = nil
        let t0 = Date()
        defer { isLoading = false }
        do {
            reportResponse = try await env.apiClient.get(
                APIEndpoint.vatReport(period: selectedPeriod),
                responseType: VATReportResponse.self
            )
            let r = reportResponse?.report
            Logger.vat.info("load: OK period=\(self.selectedPeriod, privacy: .public) outputVat=\(r?.outputVat ?? 0) inputVat=\(r?.inputVatClaimed ?? 0) amountDue=\(r?.amountDue ?? 0) status=\(r?.filingStatus ?? "nil", privacy: .public) durationMs=\(Int(Date().timeIntervalSince(t0) * 1000))")
            await generateLocalSummary()
        } catch {
            self.error = error
            Logger.vat.error("load: FAILED period=\(self.selectedPeriod, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Load config

    func loadConfig() async {
        Logger.vat.debug("loadConfig: fetching VAT config")
        isLoadingConfig = true
        defer { isLoadingConfig = false }
        do {
            config = try await env.apiClient.get(APIEndpoint.vatConfig, responseType: VATConfigDTO.self)
            Logger.vat.info("loadConfig: OK reportingPeriod=\(self.config?.reportingPeriod ?? "nil", privacy: .public)")
        } catch {
            Logger.vat.warning("loadConfig: failed error=\(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Load pending periods

    func loadPendingPeriods() async {
        let period = config?.reportingPeriod ?? "bimonthly"
        Logger.vat.debug("loadPendingPeriods: reportingPeriod=\(period, privacy: .public)")
        do {
            let resp = try await env.apiClient.get(
                APIEndpoint.vatPendingPeriods(reportingPeriod: period),
                responseType: VATPendingPeriodsResponse.self
            )
            pendingPeriods = resp.periods
            Logger.vat.info("loadPendingPeriods: count=\(resp.periods.count) periods=\(resp.periods.joined(separator: ","), privacy: .public)")
        } catch {
            self.error = error
            Logger.vat.error("loadPendingPeriods: FAILED error=\(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Validate

    func validate() async -> VATValidateResponse? {
        guard let report = reportResponse?.report else { return nil }
        Logger.vat.info("validate: period=\(report.period, privacy: .public)")
        let req = VATReportActionRequest(period: report.period, adjustments: report.adjustments, action: "validate")
        do {
            let result = try await env.apiClient.post(APIEndpoint.vatReport(period: selectedPeriod), body: req, responseType: VATValidateResponse.self)
            Logger.vat.info("validate: complete")
            return result
        } catch {
            Logger.vat.error("validate: failed error=\(error.localizedDescription, privacy: .public)")
            return nil
        }
    }

    // MARK: - Submit

    func submit() async {
        guard let report = reportResponse?.report else { return }
        Logger.vat.info("submit: period=\(report.period, privacy: .public) amountDue=\(report.amountDue)")
        isSubmitting = true
        submitError = nil
        defer { isSubmitting = false }
        do {
            let req = VATReportActionRequest(period: report.period, adjustments: report.adjustments, action: "submit")
            submitResult = try await env.apiClient.post(
                APIEndpoint.vatReport(period: selectedPeriod),
                body: req,
                responseType: VATSubmitResponse.self
            )
            Logger.vat.info("submit: result success=\(self.submitResult?.success == true)")
            if submitResult?.success == true {
                await load()
            }
        } catch {
            submitError = error.localizedDescription
            Logger.vat.error("submit: FAILED error=\(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Insights

    func loadInsights() async {
        guard let report = reportResponse?.report else { return }
        Logger.vat.info("loadInsights: period=\(report.period, privacy: .public)")
        isLoadingInsights = true
        defer { isLoadingInsights = false }
        let req = VATInsightsAnalyzeRequest(action: "analyze", report: report)
        do {
            let resp = try await env.apiClient.post(APIEndpoint.vatInsights, body: req, responseType: VATInsightsResponse.self)
            insights = resp.insights ?? []
            Logger.vat.info("loadInsights: OK count=\(self.insights.count)")
        } catch {
            self.error = error
            Logger.vat.error("loadInsights: FAILED error=\(error.localizedDescription, privacy: .public)")
        }
    }

    // MARK: - Period navigation

    func goToPreviousPeriod() async {
        let prev = shiftedPeriod(selectedPeriod, by: -periodStep)
        Logger.vat.info("goToPreviousPeriod: \(self.selectedPeriod, privacy: .public) → \(prev, privacy: .public)")
        selectedPeriod = prev
        await load()
    }

    func goToNextPeriod() async {
        let next = shiftedPeriod(selectedPeriod, by: periodStep)
        Logger.vat.info("goToNextPeriod: \(self.selectedPeriod, privacy: .public) → \(next, privacy: .public)")
        selectedPeriod = next
        await load()
    }

    // MARK: - Helpers

    private var periodStep: Int {
        switch config?.reportingPeriod {
        case "monthly": return 1
        case "annual": return 12
        default: return 2
        }
    }

    private func currentPeriod() -> String {
        let now = Date.now
        let cal = Calendar.current
        let month = cal.component(.month, from: now)
        let year = cal.component(.year, from: now)
        let step = 2
        let startMonth = ((month - 1) / step) * step + 1
        let endMonth = startMonth + step - 1
        return String(format: "%04d-%02d/%04d-%02d", year, startMonth, year, endMonth)
    }

    private func shiftedPeriod(_ period: String, by months: Int) -> String {
        let parts = period.split(separator: "/")
        let startStr = parts.first.map(String.init) ?? period
        let startParts = startStr.split(separator: "-")
        guard startParts.count == 2,
              let year = Int(startParts[0]),
              let month = Int(startParts[1]) else { return period }

        var comps = DateComponents()
        comps.year = year
        comps.month = month
        comps.day = 1
        let cal = Calendar(identifier: .gregorian)
        guard let base = cal.date(from: comps),
              let shifted = cal.date(byAdding: .month, value: months, to: base) else { return period }

        let y = cal.component(.year, from: shifted)
        let m = cal.component(.month, from: shifted)
        let step = abs(months)
        let endMonth = m + step - 1
        if step == 1 {
            return String(format: "%04d-%02d", y, m)
        }
        return String(format: "%04d-%02d/%04d-%02d", y, m, y, endMonth)
    }

    private func generateLocalSummary() async {
        guard let report = reportResponse?.report else { return }
        guard await env.foundationModels.isAvailable else {
            Logger.vat.debug("generateLocalSummary: skipped — FoundationModels unavailable")
            return
        }
        Logger.vat.info("generateLocalSummary: generating AI summary for period=\(report.period, privacy: .public)")
        let context = "Net VAT: ₪\(Int(report.amountDue)). Output VAT: ₪\(Int(report.outputVat)). Input VAT claimed: ₪\(Int(report.inputVatClaimed))."
        do {
            aiSummary = try await env.foundationModels.chat(
                message: "Explain this VAT position in 2 sentences in Hebrew.",
                context: context
            )
            Logger.vat.info("generateLocalSummary: done length=\(self.aiSummary?.count ?? 0)")
        } catch {
            Logger.vat.warning("generateLocalSummary: failed error=\(error.localizedDescription, privacy: .public)")
        }
    }
}

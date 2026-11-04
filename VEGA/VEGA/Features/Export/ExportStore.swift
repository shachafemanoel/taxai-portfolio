import Foundation

@Observable
@MainActor
final class ExportStore {
    var exportJob: ExportJob?
    var preview: AccountantPackagePreviewDTO?
    var documents: [DocumentRecord] = []
    var isLoading = false
    var isCreating = false
    var error: String?
    var selectedPeriod: String = currentPeriod()
    var selectedMode = "draft"
    var taxSessionId: String?

    private let env: AppEnvironment
    private var pollTask: Task<Void, Never>?

    init(env: AppEnvironment) {
        self.env = env
    }

    // MARK: - Load

    func loadDocuments() async {
        isLoading = true
        error = nil
        if FeatureFlags.localFirstMode {
            documents = AccountantPackageBuilder.documentRecords(
                context: env.container.mainContext,
                period: selectedPeriod
            )
        } else {
          do {
            let response = try await env.apiClient.get(
                APIEndpoint.listDocuments(period: selectedPeriod),
                responseType: OrganizerListResponse<DocumentRecord>.self
            )
            documents = response.data
          } catch {
            self.error = error.localizedDescription
          }
        }
        if env.networkMonitor.isConnected { await loadPreview() }
        isLoading = false
    }

    func loadPreview() async {
        guard env.networkMonitor.isConnected else { return }
        do {
            let sessionId = try await resolveSessionId()
            preview = try await env.apiClient.getMobile(
                .accountantPackagePreview(period: selectedPeriod, taxSessionId: sessionId),
                responseType: AccountantPackagePreviewDTO.self
            )
        } catch {
            self.error = error.localizedDescription
        }
    }

    // MARK: - Summary computed from loaded documents

    var summary: PeriodSummary {
        PeriodSummary(from: documents, period: selectedPeriod)
    }

    // MARK: - Export

    func createPackage() async {
        isCreating = true
        error = nil
        exportJob = nil
        guard env.networkMonitor.isConnected else {
            error = "נדרש חיבור לרשת כדי ליצור תיקיית Drive וקובץ ZIP. התצוגה המקומית נשמרת."
            isCreating = false
            return
        }
        do {
            if FeatureFlags.serverSyncEnabled {
                try await env.syncEngine.sync(trigger: .manual)
            }
            let sessionId = try await resolveSessionId()
            await loadPreview()
            if selectedMode == "final", preview?.readyForFinal == false {
                error = "לא ניתן ליצור חבילה סופית לפני פתרון כל החסמים."
                isCreating = false
                return
            }
            let response = try await env.apiClient.postMobile(
                APIEndpoint.createAccountantPackage,
                body: CreateExportRequest(
                    period: selectedPeriod,
                    taxSessionId: sessionId,
                    mode: selectedMode,
                    destinations: ["google_drive", "zip"]
                ),
                responseType: ExportJob.self
            )
            exportJob = response
            startPolling(exportId: response.id)
        } catch {
            self.error = error.localizedDescription
            isCreating = false
        }
    }

    private func startPolling(exportId: String) {
        pollTask?.cancel()
        pollTask = Task { [weak self] in
            guard let self else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000) // 3s
                do {
                    let response = try await self.env.apiClient.getMobile(
                        APIEndpoint.getExportJob(exportId),
                        responseType: ExportJob.self
                    )
                    self.exportJob = response
                    if response.isCompleted || response.isFailed {
                        self.isCreating = false
                        return
                    }
                } catch {
                    self.isCreating = false
                    return
                }
            }
        }
    }

    // MARK: - Helpers

    private static func currentPeriod() -> String {
        TaxPeriodResolver.currentBimonthlyPeriod()
    }

    private func resolveSessionId() async throws -> String {
        if let taxSessionId { return taxSessionId }
        let current = try await env.apiClient.get(APIEndpoint.sessionCurrent, responseType: CurrentSessionResponse.self)
        taxSessionId = current.session.id
        return current.session.id
    }
}

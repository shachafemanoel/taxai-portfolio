import Foundation

struct ExportService: Sendable {
    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    func exportToSheet(period: String) async throws -> VATExportResponseDTO {
        let body = VATExportToSheetRequest(period: period)
        return try await apiClient.post(.vatExportToSheet, body: body, responseType: VATExportResponseDTO.self)
    }

    func loadFreelancerOpsSummary() async throws -> FreelancerOpsSummaryDTO {
        try await apiClient.getMobile(.freelancerOpsSummary, responseType: FreelancerOpsSummaryDTO.self)
    }

    func createAccountantPackage(period: String) async throws -> ExportJob {
        try await apiClient.postMobile(
            .createAccountantPackage,
            body: CreateExportRequest(period: period, taxSessionId: nil, mode: "draft", destinations: ["google_drive", "zip"]),
            responseType: ExportJob.self
        )
    }

    func getExportJob(_ exportId: String) async throws -> ExportJob {
        try await apiClient.getMobile(
            .getExportJob(exportId),
            responseType: ExportJob.self
        )
    }
}

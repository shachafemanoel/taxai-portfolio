import Foundation

@Observable
@MainActor
final class SessionStore {
    var summary: SessionSummaryResponse?
    var isLoading = false
    var error: String?

    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    func loadCurrentSession() async {
        guard !isLoading else { return }
        isLoading = true
        error = nil
        do {
            let current = try await apiClient.get(APIEndpoint.sessionCurrent, responseType: CurrentSessionResponse.self)
            let summaryResponse = try await apiClient.getMobile(
                APIEndpoint.sessionSummary(id: current.session.id),
                responseType: SessionSummaryResponse.self
            )
            summary = summaryResponse
        } catch {
            self.error = error.localizedDescription
        }
        isLoading = false
    }
}

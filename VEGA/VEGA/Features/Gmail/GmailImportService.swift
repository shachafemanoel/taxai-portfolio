import Foundation

/// Thin API wrapper for Gmail import endpoints.
/// Primary path: `mobileGmailImport` (POST /api/mobile/gmail/import).
/// Legacy organizer path is kept as a deprecated method until removed in Step 9.
struct GmailImportService: Sendable {
    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    /// Checks whether the user has an active Gmail connection (OAuth token).
    func checkConnection() async throws -> GmailConnectionResponse {
        do {
            return try await apiClient.get(
                APIEndpoint.gmailConnection,
                responseType: GmailConnectionResponse.self
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Scans Gmail for invoice-like emails in the given date range (preview step, no import).
    func scanEmails(startDate: Date, endDate: Date) async throws -> GmailScanResponse {
        do {
            let body = GmailScanRequest(startDate: startDate, endDate: endDate)
            return try await apiClient.post(
                APIEndpoint.gmailScan,
                body: body,
                responseType: GmailScanResponse.self
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Triggers a Gmail import for the given date range and optional selected message IDs.
    /// Returns scan job IDs that can be polled via `pollScanJob`.
    func startImport(startDate: Date, endDate: Date, selectedIds: [String]? = nil) async throws -> MobileGmailImportResponse {
        do {
            let body = MobileGmailImportRequest(
                startDate: startDate,
                endDate: endDate,
                selectedMessageIds: selectedIds
            )
            return try await apiClient.postMobile(
                APIEndpoint.mobileGmailImport,
                body: body,
                responseType: MobileGmailImportResponse.self
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Polls processing status for a single scan job.
    /// - Note: Pass scan job IDs from `MobileGmailImportResponse.scanJobIds` — not document IDs.
    func pollScanJob(scanJobId: String) async throws -> MobileDocumentPreviewDTO {
        do {
            return try await apiClient.getMobile(
                .mobileDocumentStatus(documentId: scanJobId),
                responseType: MobileDocumentPreviewDTO.self
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    private func mapAPIError(_ error: APIError) -> VEGAError {
        switch error {
        case .httpError(401, let msg) where msg.uppercased().contains("GMAIL"):
            return .gmailUnauthorized
        case .httpError(401, _): return .unauthorized
        case .httpError(404, _): return .notFound
        case .httpError(_, let msg): return .serverError(msg)
        default: return .unknown(error)
        }
    }
}

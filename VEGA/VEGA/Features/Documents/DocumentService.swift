import Foundation

/// Thin API wrapper for all mobile document endpoints.
/// Owns workspace, action, profile, and field-patch calls.
/// DocumentsStore and ScannerStore should call this service and never call APIClient directly.
struct DocumentService: Sendable {
    private let apiClient: APIClient

    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }

    /// Loads the document workspace overview (counts, import status, featured items).
    func loadWorkspace() async throws -> DocumentWorkspaceResponse {
        do {
            return try await apiClient.getMobile(
                .mobileDocumentsWorkspace,
                responseType: DocumentWorkspaceResponse.self
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Performs an action (approve, reject, soft_delete, mark_not_tax_relevant, mark_duplicate)
    /// on a document. Pass `kind` ("invoice" | "expense") to skip server-side Firestore lookup.
    @discardableResult
    func performAction(_ action: String, on documentId: String, kind: String? = nil) async throws -> MobileDocumentActionResponse {
        do {
            return try await apiClient.postMobile(
                .mobileDocumentAction(documentId: documentId),
                body: MobileDocumentActionRequest(action: action, kind: kind),
                responseType: MobileDocumentActionResponse.self
            )
        } catch let error as APIError {
            if case .httpError(404, _) = error { throw VEGAError.notFound }
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Loads the document profile (extracted fields, supplier hints, etc.).
    func loadProfile(id: String) async throws -> MobileDocumentProfileDTO {
        do {
            return try await apiClient.getMobile(
                .mobileDocumentProfile(documentId: id),
                responseType: MobileDocumentProfileDTO.self
            )
        } catch let error as APIError {
            if case .httpError(404, _) = error { throw VEGAError.notFound }
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Starts the server document-processing pipeline for a local image/PDF/file upload.
    func processDocument(
        data: Data,
        filename: String,
        mimeType: String,
        sourceType: String
    ) async throws -> MobileDocumentStartResponse {
        do {
            return try await apiClient.uploadMobileDocument(
                data,
                fields: ["sourceType": sourceType],
                endpoint: .mobileDocumentProcess,
                mimeType: mimeType,
                filename: filename
            )
        } catch let error as APIError {
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Polls the processing preview/status returned by `/api/v1/documents/process/{id}`.
    func processingStatus(documentId: String) async throws -> MobileDocumentPreviewDTO {
        do {
            return try await apiClient.getMobile(
                .mobileDocumentStatus(documentId: documentId),
                responseType: MobileDocumentPreviewDTO.self
            )
        } catch let error as APIError {
            if case .httpError(404, _) = error { throw VEGAError.notFound }
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    /// Approves a scanned document, optionally applying field corrections.
    /// Used by ScanResultView / ScannerStore after on-device extraction.
    @discardableResult
    func approve(documentId: String, corrections: MobileDocumentApproveRequest) async throws -> MobileDocumentPreviewDTO {
        do {
            return try await apiClient.postMobile(
                .mobileDocumentApprove(documentId: documentId),
                body: corrections,
                responseType: MobileDocumentPreviewDTO.self
            )
        } catch let error as APIError {
            if case .httpError(404, _) = error { throw VEGAError.notFound }
            throw mapAPIError(error)
        } catch {
            throw VEGAError.unknown(error)
        }
    }

    private func mapAPIError(_ error: APIError) -> VEGAError {
        switch error {
        case .httpError(401, _): return .unauthorized
        case .httpError(404, _): return .notFound
        case .httpError(_, let msg): return .serverError(msg)
        default: return .unknown(error)
        }
    }
}

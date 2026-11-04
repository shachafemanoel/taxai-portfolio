import Foundation
import os

@Observable
@MainActor
final class DocumentProfileStore {
    var profile: MobileDocumentProfileDTO?
    var isLoading = false
    var errorMessage: String?
    var isEditing = false
    var isWorking = false
    var driveExportMessage: String?

    private let env: AppEnvironment
    private let documentId: String

    init(env: AppEnvironment, documentId: String) {
        self.env = env
        self.documentId = documentId
    }

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            profile = try await env.apiClient.getMobile(
                .mobileDocumentProfile(documentId: documentId),
                responseType: MobileDocumentProfileDTO.self
            )
            errorMessage = nil
            Logger.documents.info("document profile loaded documentId=\(self.documentId, privacy: .public) profileId=\(self.profile?.id ?? "", privacy: .public)")
            DocumentNavigationLog.write("document profile loaded documentId=\(documentId) profileId=\(profile?.id ?? "")")
        } catch {
            Logger.documents.error("document profile load failed documentId=\(self.documentId, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
            DocumentNavigationLog.write("document profile load failed documentId=\(documentId) error=\(error.localizedDescription)")
            errorMessage = error.localizedDescription
        }
    }

    func sendAction(_ action: String, exclusionReason: String? = nil, exclusionNote: String? = nil) async {
        Logger.documents.info("document action=\(action, privacy: .public) documentId=\(self.documentId, privacy: .public)")
        isWorking = true
        defer { isWorking = false }
        do {
            _ = try await env.apiClient.postMobile(
                .mobileDocumentAction(documentId: documentId),
                body: MobileDocumentActionRequest(
                    action: action,
                    exclusionReason: exclusionReason,
                    exclusionNote: exclusionNote
                ),
                responseType: MobileDocumentActionResponse.self
            )
            Logger.documents.info("document action success action=\(action, privacy: .public) documentId=\(self.documentId, privacy: .public)")
            let syncActions: Set<String> = ["approve", "soft_delete", "delete", "reject",
                                            "mark_not_tax_relevant", "mark_duplicate",
                                            "exclude_from_accounting", "restore_to_review"]
            if syncActions.contains(action) {
                try? await env.syncEngine.sync(trigger: .manual)
                env.triggerDocumentRefresh()
            }
            if ["soft_delete", "delete", "reject", "mark_not_tax_relevant", "mark_duplicate"].contains(action) {
                profile = nil
                return
            }
            await load()
        } catch {
            Logger.documents.error("document action failed action=\(action, privacy: .public) documentId=\(self.documentId, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
            errorMessage = error.localizedDescription
        }
    }

    func addFile(data: Data, filename: String, mimeType: String, role: String = "unknown") async {
        isWorking = true
        defer { isWorking = false }
        do {
            _ = try await env.apiClient.uploadMobileDocument(
                data,
                fields: ["role": role],
                endpoint: .mobileDocumentFiles(documentId: documentId),
                mimeType: mimeType,
                filename: filename
            )
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func updateFile(_ fileId: String, role: String? = nil, isPrimary: Bool? = nil) async {
        isWorking = true
        defer { isWorking = false }
        do {
            _ = try await env.apiClient.patchMobile(
                .mobileDocumentRelatedFile(documentId: documentId, fileId: fileId),
                body: MobileDocumentFilePatchRequest(role: role, isPrimary: isPrimary),
                responseType: MobileDocumentFileResponse.self
            )
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func exportToDrive() async {
        isWorking = true
        defer { isWorking = false }
        do {
            let response = try await env.apiClient.postMobile(
                .mobileDocumentDriveExport(documentId: documentId),
                body: MobileDocumentDriveExportRequest(),
                responseType: MobileDocumentDriveExportResponse.self
            )
            driveExportMessage = "נשמרו \(response.relatedFiles.count) קבצים ב-Google Drive"
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func save(fields: MobileDocumentFieldsUpdatePayload) async {
        Logger.documents.info("document fields update documentId=\(self.documentId, privacy: .public)")
        do {
            profile = try await env.apiClient.patchMobile(
                .mobileDocumentFields(documentId: documentId),
                body: MobileDocumentFieldsUpdateRequest(confirmed: true, fields: fields),
                responseType: MobileDocumentProfileDTO.self
            )
            isEditing = false
            errorMessage = nil
            Logger.documents.info("document fields update success documentId=\(self.documentId, privacy: .public)")
            try? await env.syncEngine.sync(trigger: .manual)
            env.triggerDocumentRefresh()
        } catch {
            Logger.documents.error("document fields update failed documentId=\(self.documentId, privacy: .public) error=\(error.localizedDescription, privacy: .public)")
            errorMessage = error.localizedDescription
        }
    }
}

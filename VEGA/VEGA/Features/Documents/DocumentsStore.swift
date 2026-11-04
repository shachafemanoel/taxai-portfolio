import Foundation

/// Holds server-side workspace state and performs document API actions.
/// All API calls go through DocumentService — this store never calls APIClient directly.
@Observable
@MainActor
final class DocumentsStore {
    var workspace: DocumentWorkspaceResponse?
    var workspaceError: String?
    var isLoadingWorkspace = false

    private let service: DocumentService
    private let syncEngine: SyncEngine

    init(apiClient: APIClient, syncEngine: SyncEngine) {
        self.service = DocumentService(apiClient: apiClient)
        self.syncEngine = syncEngine
    }

    func loadWorkspace() async {
        isLoadingWorkspace = true
        workspaceError = nil
        do {
            workspace = try await service.loadWorkspace()
        } catch {
            workspaceError = error.localizedDescription
        }
        isLoadingWorkspace = false
    }

    /// Performs an action on a workspace document (approve, delete, mark_duplicate, etc.).
    /// Sends `kind` so the server can resolve the correct Firestore collection without a lookup.
    /// Returns `true` when the action triggers a sync that consumers should observe.
    @discardableResult
    func performAction(documentId: String, action: String, kind: String? = nil) async -> Bool {
        workspaceError = nil
        do {
            _ = try await service.performAction(action, on: documentId, kind: kind)
            // Sync after any action that changes what the server returns so that
            // the local SwiftData store stays consistent with backend state.
            let syncActions: Set<String> = ["approve", "delete", "reject", "soft_delete",
                                            "mark_not_tax_relevant", "mark_duplicate"]
            if syncActions.contains(action) {
                // postUpload trigger uses per-entity watermarks so only changed records are pulled
                try await syncEngine.sync(trigger: .postUpload)
                return true
            }
        } catch {
            workspaceError = error.localizedDescription
        }
        return false
    }
}

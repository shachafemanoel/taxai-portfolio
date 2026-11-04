import Observation
import os
import SwiftData
import SwiftUI

/// Root dependency container. Injected once at the WindowGroup root.
/// `@Observable` so it can be accessed via `@Environment(AppEnvironment.self)`.
@Observable
@MainActor
final class AppEnvironment {
    let authStore: AuthStore
    let apiClient: APIClient
    let syncEngine: SyncEngine
    let ocrService: OCRService
    let foundationModels: FoundationModelsService
    let networkMonitor: NetworkMonitor
    let container: ModelContainer
    let startupRecoveryMessage: String?
    let taxSessionStore: TaxSessionStore
    let vatSessionStore: VATSessionStore
    let extractionQueue: DocumentExtractionQueue
    let errorStore: GlobalErrorStore

    /// Increment to force Income/Expense lists to reload the workspace from the backend.
    /// Views watch this with `.task(id: env.documentRefreshToken)`.
    var documentRefreshToken: UUID = UUID()

    func triggerDocumentRefresh() {
        documentRefreshToken = UUID()
    }

    /// Push pending SwiftData edits to the server, then refresh workspace-backed screens.
    func syncPendingChangesAndRefresh() async {
        guard FeatureFlags.serverSyncEnabled else {
            triggerDocumentRefresh()
            return
        }
        do {
            try await syncEngine.sync(trigger: .manual)
            triggerDocumentRefresh()
        } catch {
            Logger.sync.error("syncPendingChangesAndRefresh failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    init(
        authStore: AuthStore,
        apiClient: APIClient,
        syncEngine: SyncEngine,
        ocrService: OCRService,
        foundationModels: FoundationModelsService,
        networkMonitor: NetworkMonitor,
        container: ModelContainer,
        taxSessionStore: TaxSessionStore,
        vatSessionStore: VATSessionStore,
        extractionQueue: DocumentExtractionQueue,
        errorStore: GlobalErrorStore = GlobalErrorStore(),
        startupRecoveryMessage: String? = nil
    ) {
        self.authStore = authStore
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        self.ocrService = ocrService
        self.foundationModels = foundationModels
        self.networkMonitor = networkMonitor
        self.container = container
        self.taxSessionStore = taxSessionStore
        self.vatSessionStore = vatSessionStore
        self.extractionQueue = extractionQueue
        self.errorStore = errorStore
        self.startupRecoveryMessage = startupRecoveryMessage
    }

    /// Production factory called from @MainActor VEGAApp.init().
    /// Firebase must already be configured before calling this.
    @MainActor
    static func makeProductionSync() -> AppEnvironment {
        let authStore = AuthStore()
        let containerResult = ModelContainerFactory.makeContainerResult()
        let container = containerResult.container
        ModelContainerFactory.clearDeletedRecords(in: container)
        ModelContainerFactory.migrateLegacyRelatedFiles(in: container)
        let apiClient = APIClient(tokenProvider: { forceRefresh in
            try await authStore.idToken(forceRefresh: forceRefresh)
        })
        let syncEngine = SyncEngine(apiClient: apiClient, container: container)
        let taxSessionStore = TaxSessionStore(apiClient: apiClient)
        let vatSessionStore = VATSessionStore(container: container)
        let extractionQueue = DocumentExtractionQueue(
            extractor: InvoiceFieldExtractor(),
            apiClient: apiClient,
            container: container,
            taxSessionStore: taxSessionStore
        )

        AppEnvironmentHolder.shared = AppEnvironmentHolder(
            syncEngine: syncEngine,
            extractionQueue: extractionQueue
        )

        return AppEnvironment(
            authStore: authStore,
            apiClient: apiClient,
            syncEngine: syncEngine,
            ocrService: OCRService(),
            foundationModels: FoundationModelsService(),
            networkMonitor: NetworkMonitor(),
            container: container,
            taxSessionStore: taxSessionStore,
            vatSessionStore: vatSessionStore,
            extractionQueue: extractionQueue,
            startupRecoveryMessage: containerResult.didFallback ? ModelContainerFactory.lastRecoveryMessage : nil
        )
    }

    @MainActor
    static func makeProduction() -> AppEnvironment {
        makeProductionSync()
    }

    /// Preview/test environment backed by an in-memory SwiftData store.
    @MainActor
    static var preview: AppEnvironment {
        let authStore = AuthStore()
        let apiClient = APIClient.preview
        let container = ModelContainerFactory.makeInMemoryContainer()
        let taxSessionStore = TaxSessionStore(apiClient: apiClient)
        let vatSessionStore = VATSessionStore(container: container)
        let extractionQueue = DocumentExtractionQueue(
            extractor: InvoiceFieldExtractor(),
            apiClient: apiClient,
            container: container,
            taxSessionStore: taxSessionStore
        )
        return AppEnvironment(
            authStore: authStore,
            apiClient: apiClient,
            syncEngine: SyncEngine(apiClient: apiClient, container: container),
            ocrService: OCRService(),
            foundationModels: FoundationModelsService(),
            networkMonitor: NetworkMonitor(),
            container: container,
            taxSessionStore: taxSessionStore,
            vatSessionStore: vatSessionStore,
            extractionQueue: extractionQueue
        )
    }
}

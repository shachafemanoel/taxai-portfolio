import SwiftData
import SwiftUI
import os

/// Initial filter applied when the documents list opens.
/// Used by IncomeView / ExpenseView to scope the same underlying list.
enum DocumentsTab: String, Hashable {
    case all, income, expense
}

struct DocumentsView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router
    @Environment(\.modelContext) private var context

    /// Which tab is hosting this view — controls navigation path and default filter.
    let tab: DocumentsTab
    /// Navigation path binding for the hosting tab.
    @Binding var path: NavigationPath
    /// Sheet binding for showing the review queue.
    @Binding var showReviewQueue: Bool
    /// Localized navigation title for the hosting tab.
    let title: String

    @Query(
        filter: #Predicate<DocumentEntity> { doc in doc.isDeleted == false },
        sort: \DocumentEntity.issueDate,
        order: .reverse
    )
    private var allDocuments: [DocumentEntity]

    @State private var searchText = ""
    @State private var filterType: String
    @State private var store: DocumentsStore?

    // Forwarded store properties (nil-coalesced so existing code stays unchanged)
    private var workspace: DocumentWorkspaceResponse? { store?.workspace }
    private var workspaceError: String? { store?.workspaceError }
    private var isLoadingWorkspace: Bool { store?.isLoadingWorkspace ?? false }

    init(
        tab: DocumentsTab,
        path: Binding<NavigationPath>,
        showReviewQueue: Binding<Bool>,
        title: String
    ) {
        self.tab = tab
        self._path = path
        self._showReviewQueue = showReviewQueue
        self.title = title
        self._filterType = State(initialValue: tab.rawValue)
    }

    private var filtered: [DocumentListItem] {
        // Finalized invoice/expense documents already land locally via SyncEngine's
        // pullInvoices/pullExpenses — only scanJob (still mid-pipeline, not yet
        // promoted to a local DocumentEntity) needs to be surfaced from workspace.
        let remoteItems = (workspace?.documents ?? []).compactMap { doc -> DocumentListItem? in
            guard doc.kind == "scanJob" else { return nil }
            // failed-stage docs (rejected imports, unprocessable files) only appear
            // in the review filter so the user can delete them — hide from all/income/expense.
            if doc.stage == "failed", filterType != "review" { return nil }
            let item = DocumentListItem.workspace(doc)
            return matches(item) ? item : nil
        }
        let localItems = allDocuments.map(DocumentListItem.local).filter(matches)
        return (remoteItems + localItems).sorted { $0.createdAt > $1.createdAt }
    }

    private func matches(_ item: DocumentListItem) -> Bool {
        let matchesType: Bool
        switch filterType {
        case "income":  matchesType = item.kind == "invoice"
        case "expense": matchesType = item.kind == "expense"
        case "review":  matchesType = item.needsReview
        case "excluded": matchesType = item.isExcluded
        default:        matchesType = true
        }
        let matchesSearch = searchText.isEmpty || item.title.localizedCaseInsensitiveContains(searchText)
        return matchesType && matchesSearch
    }

    private func loadWorkspace() async {
        guard env.authStore.isSignedIn, FeatureFlags.serverSyncEnabled else { return }
        await store?.loadWorkspace()
    }

    private func refreshAll() async {
        do {
            try await env.syncEngine.sync(trigger: .manual)
        } catch {
            Logger.sync.error("manual sync failed: \(error.localizedDescription, privacy: .public)")
        }
        await loadWorkspace()
        env.triggerDocumentRefresh()
    }

    private func performWorkspaceAction(id: String, action: String) async {
        let didSync = await store?.performAction(documentId: id, action: action) ?? false
        _ = didSync
        // triggerDocumentRefresh refreshes all document list tabs via the task(id:) modifier.
        // Don't also call refreshAll() directly — updating workspace state twice in one frame
        // triggers a "NavigationRequestObserver updated multiple times per frame" fault.
        env.triggerDocumentRefresh()
    }

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                Group {
                    if filtered.isEmpty {
                        emptyState
                    } else {
                        documentList
                    }
                }
            }
            .searchable(text: $searchText, prompt: String(localized: "documents.search"))
            .refreshable {
                await refreshAll()
            }
            .task(id: env.authStore.userId) {
                if store == nil {
                    store = DocumentsStore(apiClient: env.apiClient, syncEngine: env.syncEngine)
                }
                await refreshAll()
            }
            .task(id: env.documentRefreshToken) {
                // Re-fires whenever another flow triggers a refresh.
                // Guard against the initial appearance (workspace == nil) to avoid
                // a duplicate load that races with the userId task above.
                guard workspace != nil else { return }
                await loadWorkspace()
            }
            .onChange(of: env.networkMonitor.isConnected) { _, isConnected in
                if isConnected { Task { await loadWorkspace() } }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Picker("", selection: $filterType) {
                        if tab == .all {
                            Text(String(localized: "documents.filter.all")).tag("all")
                        }
                        Text(String(localized: "documents.filter.income")).tag("income")
                        Text(String(localized: "documents.filter.expense")).tag("expense")
                        Text(String(localized: "documents.filter.review")).tag("review")
                        Text("מוחרגים").tag("excluded")
                    }
                    .pickerStyle(.menu)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showReviewQueue = true
                    } label: {
                        Image(systemName: "tray.full")
                    }
                }
            }
            .sheet(isPresented: $showReviewQueue) {
                ReviewQueueView()
                    .environment(env)
            }
            .navigationDestination(for: AppDestination.self) { destination in
                switch destination {
                case .documentDetail(let id):
                    DocumentDetailView(documentID: id)
                case .documentEdit(let id):
                    DocumentEditView(documentID: id)
                case .documentPDF(let id, let title):
                    DocumentPDFScreen(documentId: id, title: title)
                case .documentProfile(let id):
                    DocumentProfileView(documentId: id)
                case .workspaceDocument(let id):
                    DocumentProfileView(documentId: id)
                default:
                    EmptyView()
                }
            }
        }
    }

    private var documentList: some View {
        let grouped = Dictionary(grouping: filtered, by: \.taxPeriod)
        let sortedPeriods = grouped.keys.sorted(by: >)
        return List {
            ForEach(sortedPeriods, id: \.self) { period in
                Section {
                    ForEach((grouped[period] ?? []).sorted { $0.documentDate > $1.documentDate }) { doc in
                        DocumentListRow(item: doc)
                            .listRowBackground(Color.vegaSurface)
                            .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
                            .onTapGesture {
                                switch doc {
                                case .local(let local):
                                    Logger.documents.info("document open tapped localId=\(local.id, privacy: .public)")
                                    DocumentNavigationLog.write("document open tapped localId=\(local.id)")
                                    path.append(AppDestination.documentDetail(id: local.id))
                                case .workspace(let remote):
                                    Logger.documents.info("document open tapped remoteId=\(remote.id, privacy: .public) entityId=\(remote.entityId, privacy: .public)")
                                    DocumentNavigationLog.write("document open tapped remoteId=\(remote.id) entityId=\(remote.entityId)")
                                    path.append(AppDestination.workspaceDocument(id: remote.id))
                                }
                            }
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    Logger.documents.info("document delete tapped id=\(doc.id, privacy: .public)")
                                    deleteDocument(doc)
                                } label: {
                                    Label(String(localized: "documents.delete"), systemImage: "trash")
                                }
                            }
                            .swipeActions(edge: .leading) {
                                Button {
                                    doc.isExcluded ? restore(doc) : markReviewed(doc)
                                } label: {
                                    Label(doc.isExcluded ? "החזר לבדיקה" : String(localized: "documents.markReviewed"), systemImage: "checkmark.circle")
                                }
                                .tint(Color.income)
                            }
                    }
                } header: {
                    Text(MoneyFormatter.shared.periodLabel(for: period))
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                        .textCase(nil)
                }
            }
            if isLoadingWorkspace {
                ProgressView()
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.vegaSurface)
            }
            if let workspaceError {
                Text(workspaceError)
                    .font(.footnote)
                    .foregroundStyle(Color.expense)
                    .listRowBackground(Color.vegaSurface)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
    }

    private var emptyState: some View {
        VStack(spacing: 16) {
            Image(systemName: "doc.text.magnifyingglass")
                .font(.system(size: 48))
                .foregroundStyle(Color.secondary)
            Text(String(localized: "documents.empty"))
                .font(.vegaBody)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding()
    }

    private func deleteDocument(_ item: DocumentListItem) {
        switch item {
        case .local(let doc):
            DocumentDeletion.markDeleted(doc)
            saveLocalChanges()
            Logger.documents.info("document soft-deleted locally id=\(doc.id, privacy: .public)")
            Task { await env.syncPendingChangesAndRefresh() }
        case .workspace(let doc):
            // Only scanJob-kind items reach here — finalized invoice/expense
            // documents are deleted via the .local case above.
            Logger.documents.info("document delete action=mark_not_tax_relevant remoteId=\(doc.id, privacy: .public)")
            Task { await deleteWorkspaceDocument(doc) }
        }
    }

    @MainActor
    private func deleteWorkspaceDocument(_ doc: WorkspaceDocumentDTO) async {
        _ = await store?.performAction(documentId: doc.id, action: "mark_not_tax_relevant")
        env.triggerDocumentRefresh()
    }

    private func markReviewed(_ item: DocumentListItem) {
        switch item {
        case .local(let doc):
            doc.needsReview = false
            doc.reviewReasonsRaw = nil
            doc.validationStatus = "valid"
            doc.syncState = "pendingUpload"
            doc.lastModifiedAt = .now
            saveLocalChanges()
            Task { await env.syncPendingChangesAndRefresh() }
        case .workspace(let doc):
            Task { await performWorkspaceAction(id: doc.id, action: "approve") }
        }
    }

    private func restore(_ item: DocumentListItem) {
        guard case .local(let doc) = item else { return }
        doc.exclusionReason = nil
        doc.exclusionNote = nil
        doc.excludedAt = nil
        doc.needsReview = true
        doc.syncState = "pendingUpload"
        doc.lastModifiedAt = .now
        saveLocalChanges()
        Task { await env.syncPendingChangesAndRefresh() }
    }

    private func saveLocalChanges() {
        do {
            try context.save()
        } catch {
            store?.workspaceError = error.localizedDescription
        }
    }
}

enum DocumentNavigationLog {
    static let fileName = "document-navigation.log"

    static func write(_ message: String) {
        let line = "\(ISO8601DateFormatter().string(from: Date())) \(message)\n"
        guard let data = line.data(using: .utf8),
              let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            return
        }
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let url = directory.appendingPathComponent(fileName)
            if FileManager.default.fileExists(atPath: url.path),
               let handle = try? FileHandle(forWritingTo: url) {
                try handle.seekToEnd()
                try handle.write(contentsOf: data)
                try handle.close()
            } else {
                try data.write(to: url, options: .atomic)
            }
        } catch {
            Logger.documents.error("document navigation file log failed error=\(error.localizedDescription, privacy: .public)")
        }
    }
}

enum DocumentListItem: Identifiable {
    case local(DocumentEntity)
    case workspace(WorkspaceDocumentDTO)

    var id: String {
        switch self {
        case .local(let doc): return "local:\(doc.id)"
        case .workspace(let doc): return doc.id
        }
    }

    var kind: String {
        switch self {
        case .local(let doc): return doc.isIncome ? "invoice" : "expense"
        case .workspace(let doc): return doc.kind
        }
    }

    var title: String {
        switch self {
        case .local(let doc): return doc.supplierName ?? String(localized: "document.unknownSupplier")
        case .workspace(let doc): return doc.title
        }
    }

    var createdAt: Date {
        switch self {
        case .local(let doc): return doc.createdAt
        case .workspace(let doc): return doc.createdAt
        }
    }

    var amount: Double? {
        switch self {
        case .local(let doc): return Double(doc.totalAmountMinor) / 100
        case .workspace(let doc): return doc.totalAmount ?? doc.amount
        }
    }

    var needsReview: Bool {
        switch self {
        case .local(let doc): return doc.needsReview
        case .workspace(let doc): return doc.stage == "needs_review" || doc.stage == "duplicate" || doc.stage == "failed"
        }
    }

    var isExcluded: Bool {
        switch self {
        case .local(let doc): return doc.excludedAt != nil
        case .workspace: return false
        }
    }

    var vat: Double? {
        switch self {
        case .local(let doc): return Double(doc.vatAmountMinor) / 100
        case .workspace(let doc): return doc.vat
        }
    }

    /// Document date when known, otherwise the created timestamp.
    var documentDate: Date {
        switch self {
        case .local(let doc): return doc.issueDate
        case .workspace(let doc): return doc.documentDate ?? doc.createdAt
        }
    }

    /// Israeli bimonthly VAT period key ("YYYY-MM/YYYY-MM") for grouping the catalog.
    var taxPeriod: String {
        switch self {
        case .local(let doc):
            return doc.taxPeriod.isEmpty
                ? TaxPeriodResolver.bimonthlyPeriod(for: documentDate)
                : doc.taxPeriod
        case .workspace:
            return TaxPeriodResolver.bimonthlyPeriod(for: documentDate)
        }
    }

    var invoiceNumber: String? {
        switch self {
        case .local(let doc): return doc.invoiceNumber
        case .workspace(let doc): return doc.review?.currentInvoiceNumber
        }
    }

    /// Hebrew document-type label (e.g. "חשבונית מס", "קבלה").
    var typeLabel: String {
        switch self {
        case .local(let doc):
            return doc.typeLabelHe
        case .workspace(let doc):
            if let subtitle = doc.subtitle, !subtitle.isEmpty,
               !subtitle.contains("חשבונית"), !subtitle.contains("הכנסה"), !subtitle.contains("הוצאה") {
                return subtitle
            }
            switch doc.kind {
            case "invoice":  return "חשבונית הכנסה"
            case "expense":  return "חשבונית הוצאה"
            case "scanJob":  return "בעיבוד"
            default:         return doc.kind
            }
        }
    }

    /// Source-document preview descriptor for the row thumbnail.
    var thumbnail: SourceThumbnail {
        switch self {
        case .workspace(let doc):
            guard let urlString = doc.source.sourceFileUrl, let url = URL(string: urlString) else {
                return .none
            }
            return doc.source.isPdf ? .pdf(url) : .image(url)
        case .local(let doc):
            return doc.sourceThumbnail
        }
    }
}

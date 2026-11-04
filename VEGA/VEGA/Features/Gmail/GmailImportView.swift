import SwiftUI

// MARK: - View

struct GmailImportView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @State private var store: GmailImportStore?

    var body: some View {
        Group {
            if let store {
                GmailImportContent(store: store)
            } else {
                ProgressView()
            }
        }
        .navigationTitle(String(localized: "gmail.title"))
        .navigationBarTitleDisplayMode(.large)
        .task {
            let s = GmailImportStore(apiClient: env.apiClient, syncEngine: env.syncEngine)
            store = s
            await s.checkConnection()
            try? s.persistConnectionStatus(in: context)
        }
        .onChange(of: store?.step) { _, newStep in
            if case .done = newStep {
                env.triggerDocumentRefresh()
                // Reload VAT session so tax calculations reflect the newly imported docs.
                Task { await env.vatSessionStore.load() }
            }
        }
    }
}

// MARK: - Content

private struct GmailImportContent: View {
    @Bindable var store: GmailImportStore
    @Environment(\.modelContext) private var context
    @State private var showWebAuth = false

    /// Direct Google OAuth entry — backend redirects through Google consent,
    /// saves the refresh token on callback, then lands at /api/auth/gmail-success
    /// (a simple "Connected — tap Done" page instead of the removed /dashboard).
    private var webIntegrationsURL: URL {
        let base = APIEndpoint.googleAuthWebURL.url(base: AppConfig.apiBaseURL)
        var comps = URLComponents(url: base, resolvingAgainstBaseURL: false) ?? URLComponents()
        comps.queryItems = [URLQueryItem(name: "callbackUrl", value: "/api/auth/gmail-success")]
        return comps.url ?? base
    }

    var body: some View {
        switch store.step {
        case .connection:  connectionView
        case .setup:       setupView
        case .scanning:    scanningView
        case .results:     resultsView
        case .importing:   importingView
        case .done:        doneView
        }
    }

    // MARK: Connection

    private var connectionView: some View {
        VStack(spacing: 24) {
            Spacer()
            Image(systemName: "envelope.badge.shield.half.filled")
                .font(.system(size: 64))
                .foregroundStyle(Color.vegaGold)

            VStack(spacing: 8) {
                Text(String(localized: "gmail.connect.title"))
                    .font(.title2.bold())
                Text(String(localized: "gmail.connect.subtitle"))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }

            if let msg = store.connectionMessage {
                Text(msg)
                    .font(.footnote)
                    .foregroundStyle(Color.expense)
                    .multilineTextAlignment(.center)
            }

            VStack(spacing: 12) {
                Button {
                    showWebAuth = true
                } label: {
                    Label(String(localized: "gmail.openInWeb"), systemImage: "safari")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.vegaGold)

                Button(String(localized: "gmail.connect.button")) {
                    Task {
                        await store.checkConnection()
                        try? store.persistConnectionStatus(in: context)
                    }
                }
                .buttonStyle(.bordered)
            }
            .padding(.horizontal, 24)
            Spacer()
        }
        .padding()
        .sheet(isPresented: $showWebAuth) {
            GmailWebAuthSheet(url: webIntegrationsURL) {
                showWebAuth = false
                Task {
                    await store.checkConnection()
                    try? store.persistConnectionStatus(in: context)
                }
            }
        }
    }

    // MARK: Setup

    private var setupView: some View {
        Form {
            Section(String(localized: "gmail.dateRange.title")) {
                DatePicker(String(localized: "gmail.startDate"), selection: $store.startDate, displayedComponents: .date)
                DatePicker(String(localized: "gmail.endDate"), selection: $store.endDate, displayedComponents: .date)
            }

            if let err = store.importError ?? store.scanError {
                Section { Text(err).foregroundStyle(Color.expense).font(.footnote) }
            }

            // Primary: one-shot server-side import + local sync
            Section {
                Button {
                    Task { await store.syncAllFromGmail() }
                } label: {
                    Label(String(localized: "gmail.syncAll.button"), systemImage: "arrow.triangle.2.circlepath")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.vegaGold)
                .disabled(store.isImporting)
            } footer: {
                Text(String(localized: "gmail.syncAll.footer"))
            }

            // Secondary (advanced): preview messages before importing
            Section {
                Button(String(localized: "gmail.scan.button")) {
                    Task { await store.scan() }
                }
                .frame(maxWidth: .infinity, alignment: .center)
                .foregroundStyle(.secondary)
            }
        }
    }

    // MARK: Scanning / Importing

    private var scanningView: some View {
        VStack(spacing: 16) {
            Spacer()
            ProgressView()
            Text(String(localized: "gmail.scanning"))
                .foregroundStyle(.secondary)
            Spacer()
        }
    }

    private var importingView: some View {
        VStack(spacing: 16) {
            Spacer()
            ProgressView()
                .scaleEffect(1.5)
                .tint(Color.vegaGold)
            Text(String(localized: "gmail.syncAll.inProgress"))
                .font(.vegaHeadline)
            Text(String(localized: "gmail.syncAll.takesAMoment"))
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            Spacer()
        }
    }

    // MARK: Results

    private var resultsView: some View {
        List {
            Section {
                Toggle(String(localized: "gmail.showIgnored"), isOn: $store.showIgnored)
            }

            Section("\(store.visibleMessages.count) \(String(localized: "gmail.messages"))") {
                ForEach(store.visibleMessages) { msg in
                    GmailMessageRow(
                        msg: msg,
                        isSelected: store.selectedIds.contains(msg.messageId)
                    ) {
                        if store.selectedIds.contains(msg.messageId) {
                            store.selectedIds.remove(msg.messageId)
                        } else {
                            store.selectedIds.insert(msg.messageId)
                        }
                    }
                }
            }

            if let err = store.importError {
                Section { Text(err).foregroundStyle(Color.expense).font(.footnote) }
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button(action: { Task { await store.importSelected() } }) {
                Label(
                    "\(String(localized: "gmail.import.button")) (\(store.selectedIds.count))",
                    systemImage: "arrow.down.circle.fill"
                )
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.vegaGold)
            .disabled(!store.canImport)
            .padding()
            .background(.regularMaterial)
        }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(String(localized: "gmail.back")) { store.reset() }
            }
        }
    }

    // MARK: Done

    private var doneView: some View {
        VStack(spacing: 24) {
            Spacer()
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 64))
                .foregroundStyle(Color.income)

            VStack(spacing: 8) {
                Text(String(localized: "gmail.done.title"))
                    .font(.title2.bold())
                if store.importedCount > 0 {
                    Text(String(format: NSLocalizedString("gmail.done.count", comment: ""), store.importedCount))
                        .foregroundStyle(.secondary)
                }
                if store.importedAlready > 0 {
                    Text(String(format: NSLocalizedString("gmail.done.alreadyImported", comment: ""), store.importedAlready))
                        .font(.footnote)
                        .foregroundStyle(.tertiary)
                }
            }

            Button(String(localized: "gmail.done.again")) { store.reset() }
                .buttonStyle(.bordered)
            Spacer()
        }
        .padding()
    }
}

// MARK: - Message Row

private struct GmailMessageRow: View {
    let msg: ScannedGmailMessage
    let isSelected: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 12) {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isSelected ? Color.vegaGold : .secondary)
                    .font(.title3)

                VStack(alignment: .leading, spacing: 2) {
                    Text(msg.from ?? String(localized: "gmail.unknownSender"))
                        .font(.subheadline.bold())
                        .foregroundStyle(.primary)
                    if let subject = msg.subject {
                        Text(subject)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                    if let date = msg.date {
                        Text(date)
                            .font(.caption2)
                            .foregroundStyle(.tertiary)
                    }
                }

                Spacer()

                if msg.isIgnored {
                    Text(String(localized: "gmail.ignored"))
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
            }
        }
        .buttonStyle(.plain)
    }
}

import SwiftData
import SwiftUI

struct SettingsView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @State private var syncStatus = ""
    @State private var isSyncing = false
    @State private var showSignOutConfirm = false
    @State private var showClearDataConfirm = false
    @State private var isClearing = false
    @State private var showGmailWebAuth = false
    @State private var isCheckingGmail = false

    @Query private var settingsEntities: [AppSettingsEntity]
    private var settings: AppSettingsEntity? { settingsEntities.first }

    private var gmailWebAuthURL: URL {
        APIEndpoint.googleAuthWebURL.url(base: AppConfig.apiBaseURL)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                List {
                    businessSection
                    freelancerOpsSection
                    integrationsSection
                    syncSection
                    accountSection
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
            }
            .navigationTitle(String(localized: "tab.settings"))
            .navigationBarTitleDisplayMode(.large)
            .task {
                await refreshGmailConnectionStatus()
            }
            .sheet(isPresented: $showGmailWebAuth) {
                GmailWebAuthSheet(url: gmailWebAuthURL) {
                    showGmailWebAuth = false
                    Task { await refreshGmailConnectionStatus() }
                }
            }
        }
    }

    // MARK: - Sections

    private var businessSection: some View {
        Section(String(localized: "settings.business.title")) {
            NavigationLink(destination: BusinessProfileView()) {
                HStack {
                    Label(String(localized: "settings.business.edit"), systemImage: "building.2.fill")
                    Spacer()
                    if let name = settings?.businessName, !name.isEmpty {
                        Text(name)
                            .font(.vegaCaption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .listRowBackground(Color.vegaSurface)
    }

    private var freelancerOpsSection: some View {
        Section(String(localized: "freelancerOps.title")) {
            NavigationLink(destination: FreelancerOpsDashboardView()) {
                Label(String(localized: "freelancerOps.dashboard"), systemImage: "briefcase.fill")
            }
            NavigationLink(destination: AutomationSettingsView()) {
                Label("אוטומציה", systemImage: "gear.badge.checkmark")
            }
            NavigationLink(destination: ActivityFeedView()) {
                Label("פעילות אחרונה", systemImage: "list.bullet.rectangle")
            }
        }
        .listRowBackground(Color.vegaSurface)
    }

    private var integrationsSection: some View {
        Section(String(localized: "settings.integrations.title")) {
            HStack {
                Label(String(localized: "settings.integrations.gmail"), systemImage: "envelope.fill")
                Spacer()
                if isCheckingGmail {
                    ProgressView().scaleEffect(0.8)
                } else if settings?.gmailConnected == true {
                    Label(String(localized: "settings.connected"), systemImage: "checkmark.circle.fill")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.income)
                } else {
                    Button(String(localized: "settings.connect")) {
                        showGmailWebAuth = true
                    }
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaGold)
                }
            }

            NavigationLink(destination: GmailImportView()) {
                Label(String(localized: "gmail.title"), systemImage: "tray.and.arrow.down.fill")
            }
        }
        .listRowBackground(Color.vegaSurface)
    }

    private var syncSection: some View {
        Section(String(localized: "settings.sync.title")) {
            HStack {
                Label(String(localized: "settings.sync.lastSync"), systemImage: "arrow.triangle.2.circlepath")
                Spacer()
                if let last = settings?.lastSyncAt {
                    Text(MoneyFormatter.shared.formatDate(last))
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }
            }

            Button {
                Task { await manualSync() }
            } label: {
                HStack {
                    Label(String(localized: "settings.sync.manual"), systemImage: "arrow.clockwise")
                    if isSyncing {
                        Spacer()
                        ProgressView().scaleEffect(0.8)
                    }
                }
            }
            .disabled(isSyncing)

            if !syncStatus.isEmpty {
                Text(syncStatus)
                    .font(.vegaCaption)
                    .foregroundStyle(.secondary)
            }
        }
        .listRowBackground(Color.vegaSurface)
    }

    private var accountSection: some View {
        Section {
            Button(role: .destructive) {
                showClearDataConfirm = true
            } label: {
                HStack {
                    Label("מחיקת נתונים מקומיים", systemImage: "trash.fill")
                    if isClearing {
                        Spacer()
                        ProgressView().scaleEffect(0.8)
                    }
                }
            }
            .disabled(isClearing)

            Button(role: .destructive) {
                showSignOutConfirm = true
            } label: {
                Label(String(localized: "settings.signOut"), systemImage: "rectangle.portrait.and.arrow.right")
            }
        }
        .listRowBackground(Color.vegaSurface)
        .confirmationDialog(
            "מחיקת כל הנתונים המקומיים?",
            isPresented: $showClearDataConfirm,
            titleVisibility: .visible
        ) {
            Button("מחק נתונים מקומיים", role: .destructive) {
                Task { await clearLocalCache() }
            }
        } message: {
            Text("המסמכים יישמרו בשרת. האפליקציה תסנכרן מחדש בפעם הבאה שתיפתח.")
        }
        .confirmationDialog(
            String(localized: "settings.signOut.confirm"),
            isPresented: $showSignOutConfirm,
            titleVisibility: .visible
        ) {
            Button(String(localized: "settings.signOut"), role: .destructive) {
                try? env.authStore.signOut()
            }
        }
    }

    // MARK: - Actions

    private func refreshGmailConnectionStatus() async {
        guard env.authStore.isSignedIn else { return }
        isCheckingGmail = true
        defer { isCheckingGmail = false }
        do {
            let response = try await GmailImportService(apiClient: env.apiClient).checkConnection()
            try AppSettingsEntity.updateGmailConnected(response.isLinked, in: context)
        } catch {
            // Keep last known local status when offline.
        }
    }

    private func clearLocalCache() async {
        isClearing = true
        do {
            try context.delete(model: DocumentEntity.self)
            try context.delete(model: ReviewItemEntity.self)
            try context.delete(model: AgentMessageEntity.self)
            try context.delete(model: SyncQueueItemEntity.self)
            try context.delete(model: ExtractionJobEntity.self)
            if let s = settings {
                s.lastSyncAt = nil
                s.lastInvoiceSyncAt = nil
                s.lastExpenseSyncAt = nil
                s.lastTombstoneSyncAt = nil
            }
            try context.save()
            syncStatus = "נתונים מקומיים נמחקו. מסנכרן מחדש…"
            try await env.syncEngine.sync(trigger: .manual)
            env.triggerDocumentRefresh()
            syncStatus = String(localized: "settings.sync.success")
        } catch {
            syncStatus = error.localizedDescription
        }
        isClearing = false
    }

    private func manualSync() async {
        isSyncing = true
        syncStatus = String(localized: "settings.sync.inProgress")
        do {
            try await env.syncEngine.sync(trigger: .manual)
            env.triggerDocumentRefresh()
            syncStatus = String(localized: "settings.sync.success")
        } catch {
            syncStatus = error.localizedDescription
        }
        isSyncing = false
    }
}

private struct FreelancerOpsDashboardView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var summary: FreelancerOpsSummaryDTO?
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if isLoading && summary == nil {
                        ProgressView()
                            .frame(maxWidth: .infinity)
                            .padding()
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.vegaCaption)
                            .foregroundStyle(Color.expense)
                            .padding(.horizontal, 16)
                    }

                    if let summary {
                        thresholdCard(summary)
                        agingCard(summary.invoiceAging)
                        deadlinesCard(summary.deadlines)
                        utilityCard(summary.utilityBills)
                        accountantPackageCard(summary.accountantPackage)
                    }
                }
                .padding(.vertical, 16)
            }
            .refreshable { await load() }
        }
        .navigationTitle(String(localized: "freelancerOps.title"))
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    @MainActor
    private func load() async {
        guard !isLoading else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let service = ExportService(apiClient: env.apiClient)
            summary = try await service.loadFreelancerOpsSummary()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func sectionCard<Content: View>(
        title: String,
        systemImage: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(title, systemImage: systemImage)
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
            content()
        }
        .padding(16)
        .background(Color.vegaSurface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.vegaBorder, lineWidth: 1)
        )
        .padding(.horizontal, 16)
    }

    private func thresholdCard(_ summary: FreelancerOpsSummaryDTO) -> some View {
        sectionCard(title: String(localized: "freelancerOps.threshold"), systemImage: "gauge.with.dots.needle.67percent") {
            HStack {
                metric(String(localized: "freelancerOps.annualRevenue"), value: MoneyFormatter.shared.formatILS(summary.annualRevenue))
                Spacer()
                metric(String(localized: "freelancerOps.thresholdUsed"), value: "\(Int(summary.thresholdMonitor.percentage))%")
            }
            if summary.thresholdMonitor.applies {
                Text(summary.thresholdMonitor.band)
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
            }
            if summary.detailedVatRequired {
                Label(String(localized: "freelancerOps.detailedVatRequired"), systemImage: "exclamationmark.triangle.fill")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.warning)
            }
        }
    }

    private func agingCard(_ aging: FreelancerOpsInvoiceAgingDTO) -> some View {
        sectionCard(title: String(localized: "freelancerOps.invoiceAging"), systemImage: "clock.badge.exclamationmark") {
            HStack {
                metric(String(localized: "freelancerOps.outstanding"), value: MoneyFormatter.shared.formatILS(aging.totalOutstanding))
                Spacer()
                metric(String(localized: "freelancerOps.overdue"), value: MoneyFormatter.shared.formatILS(aging.overdueTotal))
            }
            HStack {
                bucket("0-29", aging.current.count)
                bucket("30-59", aging.days30.count)
                bucket("60-89", aging.days60.count)
                bucket("90+", aging.days90Plus.count)
            }
            if !aging.allocationIssues.isEmpty {
                Label("\(aging.allocationIssues.count) \(String(localized: "freelancerOps.allocationIssues"))", systemImage: "number.square.fill")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.warning)
            }
        }
    }

    private func deadlinesCard(_ deadlines: [FreelancerOpsDeadlineDTO]) -> some View {
        sectionCard(title: String(localized: "freelancerOps.deadlines"), systemImage: "calendar.badge.clock") {
            ForEach(deadlines.prefix(5)) { deadline in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(deadline.type)
                            .font(.vegaBody)
                            .foregroundStyle(Color.vegaInk)
                        Text(deadline.period)
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaInkSub)
                    }
                    Spacer()
                    Text(deadline.dueDate)
                        .font(.vegaCaption)
                        .foregroundStyle(deadline.severity == "urgent" || deadline.severity == "overdue" ? Color.expense : Color.vegaInkSub)
                }
            }
        }
    }

    private func utilityCard(_ bills: [FreelancerOpsUtilityBillDTO]) -> some View {
        sectionCard(title: String(localized: "freelancerOps.utilityBills"), systemImage: "doc.text.fill") {
            ForEach(bills) { bill in
                HStack {
                    Text(bill.provider)
                        .font(.vegaBody)
                    Spacer()
                    Text(bill.status == "missing" ? String(localized: "freelancerOps.missing") : String(localized: "freelancerOps.tracked"))
                        .font(.vegaCaption)
                        .foregroundStyle(bill.status == "missing" ? Color.expense : Color.income)
                }
            }
        }
    }

    private func accountantPackageCard(_ package: FreelancerOpsPackagePreviewDTO) -> some View {
        sectionCard(title: String(localized: "freelancerOps.accountantPackage"), systemImage: "folder.fill.badge.person.crop") {
            HStack {
                metric(String(localized: "freelancerOps.period"), value: package.period)
                Spacer()
                metric(String(localized: "freelancerOps.missingDocs"), value: "\(package.missingDocumentsCount)")
            }
            HStack {
                metric(String(localized: "dashboard.totalIncome"), value: MoneyFormatter.shared.formatILS(package.totalIncome))
                Spacer()
                metric(String(localized: "dashboard.totalExpenses"), value: MoneyFormatter.shared.formatILS(package.totalExpenses))
            }
        }
    }

    private func metric(_ title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            Text(value)
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
        }
    }

    private func bucket(_ title: String, _ count: Int) -> some View {
        VStack(spacing: 4) {
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            Text("\(count)")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
        }
        .frame(maxWidth: .infinity)
        .padding(8)
        .background(Color.vegaSurfaceAlt, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

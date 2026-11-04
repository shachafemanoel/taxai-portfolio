import SwiftData
import SwiftUI

struct DashboardView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router
    @State private var store: DashboardStore?
    @Query(
        filter: #Predicate<DocumentEntity> { doc in doc.isDeleted == false },
        sort: \DocumentEntity.createdAt,
        order: .reverse
    ) private var recentDocs: [DocumentEntity]

    private var latestDocs: [DocumentEntity] { Array(recentDocs.prefix(10)) }

    var body: some View {
        @Bindable var router = router
        return NavigationStack(path: $router.dashboardPath) {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        // Period header
                        if let start = store?.summary?.periodStart {
                            Text(MoneyFormatter.shared.formatDate(ISO8601DateFormatter().date(from: start) ?? Date.now))
                                .font(.vegaCaption)
                                .foregroundStyle(Color.vegaInkSub)
                                .textCase(.uppercase)
                                .tracking(0.8)
                                .padding(.horizontal, 16)
                        }

                        // Metric tiles
                        if let summary = store?.summary {
                            metricGrid(summary: summary)
                            periodSummaryCard(summary: summary)
                        } else if store?.isLoading == true {
                            ProgressView()
                                .tint(Color.vegaGold)
                                .frame(maxWidth: .infinity)
                                .padding()
                        } else if let err = store?.error {
                            ContentUnavailableView(
                                String(localized: "dashboard.loadError"),
                                systemImage: "exclamationmark.triangle",
                                description: Text(err.localizedDescription)
                            )
                            .padding()
                        }

                        // Organizer quick actions
                        if let orgSummary = store?.organizerSummary {
                            if orgSummary.needsReviewCount > 0 || orgSummary.duplicateCount > 0 {
                                needsAttentionStrip(summary: orgSummary)
                            }
                            organizerSection(summary: orgSummary)
                        }

                        // AI Briefing card
                        if let briefing = store?.briefing {
                            briefingCard(text: briefing)
                        }

                        // Recent documents
                        if !latestDocs.isEmpty {
                            sectionHeader(String(localized: "dashboard.recent"))
                            VStack(spacing: 0) {
                                ForEach(Array(latestDocs.enumerated()), id: \.element.id) { idx, doc in
                                    Button {
                                        router.push(.documentDetail(id: doc.id), to: .income)
                                    } label: {
                                        DocumentRow(document: doc)
                                            .padding(.horizontal, 16)
                                            .padding(.vertical, 8)
                                    }
                                    .buttonStyle(.plain)
                                    if idx < latestDocs.count - 1 {
                                        Divider()
                                            .background(Color.vegaBorder)
                                            .padding(.horizontal, 16)
                                    }
                                }
                            }
                            .background(
                                Color.vegaSurface,
                                in: RoundedRectangle(cornerRadius: 18, style: .continuous)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 18, style: .continuous)
                                    .stroke(Color.vegaBorder, lineWidth: 1)
                            )
                            .padding(.horizontal, 16)
                        }
                    }
                    .padding(.top, 8)
                    .padding(.bottom, 24)
                }
                .refreshable { await store?.refresh() }
            }
            .navigationTitle(String(localized: "tab.dashboard"))
            .navigationBarTitleDisplayMode(.large)
            .navigationDestination(for: AppDestination.self) { destination in
                switch destination {
                case .gmailImport:
                    GmailImportView()
                default:
                    EmptyView()
                }
            }
            .task {
                let s = DashboardStore(env: env)
                store = s
                await s.load()
            }
            .task(id: env.documentRefreshToken) {
                // Re-fires whenever sync, review actions, or imports change local documents.
                // `store` may still be nil on the very first fire (races with the initial
                // `.task` above); `refresh()` is a no-op via optional chaining in that case.
                await store?.refresh()
            }
            .onChange(of: env.networkMonitor.isConnected) { _, isConnected in
                if isConnected { Task { await store?.refresh() } }
            }
        }
    }

    // MARK: - Subviews

    @ViewBuilder
    private func metricGrid(summary: DashboardSummaryDTO) -> some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
            MetricCard(
                title: String(localized: "dashboard.totalIncome"),
                amount: summary.totalIncome,
                isIncome: true
            )
            MetricCard(
                title: String(localized: "dashboard.totalExpenses"),
                amount: summary.totalExpenses,
                isIncome: false
            )
            MetricCard(
                title: String(localized: "dashboard.vatBalance"),
                amount: summary.vatBalance,
                isIncome: summary.vatBalance <= 0,
                subtitle: summary.vatBalance > 0
                    ? String(localized: "dashboard.vatPayable")
                    : String(localized: "dashboard.vatRefund")
            )
            MetricCard(
                title: String(localized: "dashboard.taxEstimate"),
                amount: summary.totalIncome - summary.totalExpenses,
                isIncome: summary.totalIncome >= summary.totalExpenses
            )
        }
        .padding(.horizontal, 16)
    }

    @ViewBuilder
    private func briefingCard(text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "sparkles")
                .font(.body.weight(.semibold))
                .foregroundStyle(Color.vegaGold)
                .frame(width: 34, height: 34)
                .background(Color.vegaTealSoft, in: Circle())

            VStack(alignment: .leading, spacing: 6) {
                Text(String(localized: "dashboard.aiBriefing"))
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaGold)
                    .textCase(.uppercase)
                    .tracking(0.6)
                Text(text)
                    .font(.vegaBody)
                    .foregroundStyle(Color.vegaInk)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(Color.vegaSurface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.vegaGold.opacity(0.25), lineWidth: 1)
        )
        .padding(.horizontal, 16)
    }

    private func periodSummaryCard(summary: DashboardSummaryDTO) -> some View {
        let periodLabel = dashboardPeriodLabel(summary)
        let text = DocumentSummary.periodSummary(
            periodLabel: periodLabel,
            income: summary.totalIncome,
            expenses: summary.totalExpenses,
            netVat: summary.vatBalance,
            reviewCount: summary.pendingReviewCount
        )

        return Text(text)
            .font(.vegaBody)
            .foregroundStyle(Color.vegaInk)
            .fixedSize(horizontal: false, vertical: true)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.vegaSurface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(Color.vegaBorder, lineWidth: 1)
            )
            .padding(.horizontal, 16)
    }

    private func needsAttentionStrip(summary: PeriodSummary) -> some View {
        Button {
            router.switchTab(.income)
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(Color.warning)
                VStack(alignment: .leading, spacing: 2) {
                    Text("דורש טיפול")
                        .font(.vegaHeadline)
                        .foregroundStyle(Color.vegaInk)
                    Text(attentionText(summary))
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                }
                Spacer()
                Image(systemName: "chevron.left")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(Color.vegaInkSub)
            }
            .padding(14)
            .background(Color.vegaAmberSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.vegaAmber.opacity(0.35), lineWidth: 1)
            )
            .padding(.horizontal, 16)
        }
        .buttonStyle(.plain)
    }

    private func dashboardPeriodLabel(_ summary: DashboardSummaryDTO) -> String {
        guard let startString = summary.periodStart,
              let endString = summary.periodEnd,
              let start = parseDashboardDate(startString),
              let end = parseDashboardDate(endString) else {
            return MoneyFormatter.shared.periodLabel(for: VATSessionStore.currentBimonthlyPeriod())
        }
        let startPeriod = IsraeliVATEngine.period(for: start, frequency: .monthly)
        let endPeriod = IsraeliVATEngine.period(for: end, frequency: .monthly)
        return MoneyFormatter.shared.periodLabel(for: "\(startPeriod)/\(endPeriod)")
    }

    private func parseDashboardDate(_ value: String) -> Date? {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }

    private func attentionText(_ summary: PeriodSummary) -> String {
        var parts: [String] = []
        if summary.needsReviewCount > 0 {
            parts.append("\(summary.needsReviewCount) מסמכים ממתינים לבדיקה")
        }
        if summary.duplicateCount > 0 {
            parts.append("\(summary.duplicateCount) חשודים ככפולים")
        }
        return parts.joined(separator: " · ")
    }

    @ViewBuilder
    private func sectionHeader(_ title: String) -> some View {
        Text(title)
            .font(.vegaHeadline)
            .foregroundStyle(Color.vegaInk)
            .padding(.horizontal, 16)
            .padding(.top, 8)
    }

    @ViewBuilder
    private func organizerSection(summary: PeriodSummary) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(String(localized: "dashboard.organizer.title"))
                .font(.vegaHeadline).foregroundStyle(Color.vegaInk)

            HStack(spacing: 12) {
                OrganizerBadge(count: summary.incomeCount,
                               label: String(localized: "dashboard.organizer.income"), color: .green)
                OrganizerBadge(count: summary.expenseCount,
                               label: String(localized: "dashboard.organizer.expenses"), color: .red)
                OrganizerBadge(count: summary.needsReviewCount,
                               label: String(localized: "dashboard.organizer.review"), color: .orange)
            }

        }
        .padding()
        .background(Color.vegaSurface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.vegaBorder, lineWidth: 1)
        )
        .padding(.horizontal, 16)
    }
}

private struct OrganizerBadge: View {
    let count: Int
    let label: String
    let color: Color

    var body: some View {
        VStack(spacing: 2) {
            Text("\(count)")
                .font(.title3.weight(.bold))
                .foregroundStyle(color)
            Text(label)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
    }
}

#Preview {
    DashboardView()
        .environment(AppEnvironment.preview)
        .environment(\.layoutDirection, .rightToLeft)
        .modelContainer(ModelContainerFactory.makeInMemoryContainer())
}

import SwiftUI

// MARK: - View

struct SessionSummaryView: View {
    let store: SessionStore

    var body: some View {
        Group {
            if store.isLoading && store.summary == nil {
                ProgressView()
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else if let summary = store.summary {
                sessionCard(summary)
            } else if let error = store.error {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(Color.expense)
                    .frame(maxWidth: .infinity, minHeight: 80)
            }
        }
        .task { await store.loadCurrentSession() }
    }

    private func sessionCard(_ s: SessionSummaryResponse) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            // Header
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(periodLabel(s.session))
                        .font(.caption)
                        .foregroundStyle(Color.vegaGold)
                    Text(s.session.status.rawValue.capitalized)
                        .font(.headline.bold())
                }
                Spacer()
                Text(String(format: String(localized: "session.taxYear"), "\(s.session.taxYear)"))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Divider()

            // Counts grid
            HStack(spacing: 0) {
                countCell(label: String(localized: "session.count.invoices"), value: s.counts.invoices, tint: Color.income)
                Divider().frame(height: 36)
                countCell(label: String(localized: "session.count.expenses"), value: s.counts.expenses,  tint: Color.expense)
                Divider().frame(height: 36)
                countCell(label: String(localized: "session.count.review"),   value: s.counts.reviewQueue, tint: Color.vegaGold)
                Divider().frame(height: 36)
                countCell(label: String(localized: "session.count.processing"), value: s.importStatus.active, tint: .secondary)
            }
        }
        .padding()
        .background(Color.vegaCard)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func countCell(label: String, value: Int, tint: Color) -> some View {
        VStack(spacing: 2) {
            Text("\(value)")
                .font(.title3.bold())
                .foregroundStyle(tint)
            Text(label)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private func periodLabel(_ session: TaxSession) -> String {
        let fmt = DateFormatter()
        fmt.dateFormat = "MMM yyyy"
        let start = fmt.string(from: session.periodStart)
        let end   = fmt.string(from: session.periodEnd)
        return "\(start) – \(end)"
    }
}

// MARK: - Session Documents View

struct SessionDocumentsView: View {
    let sessionId: String
    let apiClient: APIClient
    @State private var workspace: DocumentWorkspaceResponse?
    @State private var isLoading = true
    @State private var error: String?

    var body: some View {
        Group {
            if isLoading {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let error {
                ContentUnavailableView(error, systemImage: "exclamationmark.triangle")
            } else if let workspace {
                workspaceContent(workspace)
            } else {
                ContentUnavailableView(
                    String(localized: "session.documents.empty"),
                    systemImage: "doc.text"
                )
            }
        }
        .navigationTitle(String(localized: "session.documents.title"))
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do {
                workspace = try await apiClient.getMobile(
                    APIEndpoint.sessionDocumentWorkspace(id: sessionId),
                    responseType: DocumentWorkspaceResponse.self
                )
            } catch {
                self.error = error.localizedDescription
            }
            isLoading = false
        }
    }

    @ViewBuilder
    private func workspaceContent(_ workspace: DocumentWorkspaceResponse) -> some View {
        if workspace.documents.isEmpty {
            ContentUnavailableView(
                String(localized: "session.documents.empty"),
                systemImage: "doc.text"
            )
        } else {
            List {
                Section {
                    HStack(spacing: 0) {
                        countCell(String(localized: "session.docs.documents"), workspace.documents.count, .primary)
                        Divider().frame(height: 36)
                        countCell(String(localized: "session.docs.processing"), workspace.importStatus.active, Color.vegaGold)
                        Divider().frame(height: 36)
                        countCell(String(localized: "session.docs.review"), workspace.counts.reviewQueue, Color.expense)
                    }
                }

                Section(String(localized: "session.documents.title")) {
                    ForEach(workspace.documents) { doc in
                        WorkspaceDocumentRow(doc: doc)
                    }
                }
            }
        }
    }

    private func countCell(_ label: String, _ value: Int, _ tint: Color) -> some View {
        VStack(spacing: 2) {
            Text("\(value)")
                .font(.headline.bold())
                .foregroundStyle(tint)
            Text(label)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct WorkspaceDocumentRow: View {
    let doc: WorkspaceDocumentDTO

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Image(systemName: iconName)
                    .foregroundStyle(stageColor)
                    .font(.title3)
                    .frame(width: 32)

                VStack(alignment: .leading, spacing: 2) {
                    Text(doc.title)
                        .font(.subheadline.bold())
                    Text(doc.subtitle ?? doc.source.originalFileName ?? doc.source.label)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Spacer()

                if let amount = doc.totalAmount ?? doc.amount {
                    Text(amount, format: .currency(code: doc.currency))
                        .font(.subheadline.bold())
                        .foregroundStyle(doc.kind == "invoice" ? Color.income : Color.expense)
                }
            }

            HStack {
                Text(stageLabel)
                    .font(.caption2.bold())
                    .foregroundStyle(stageColor)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(stageColor.opacity(0.12))
                    .clipShape(Capsule())
                Text(doc.vatImpact.summary)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
    }

    private var iconName: String {
        if doc.stage == "processing" { return "arrow.triangle.2.circlepath" }
        if doc.stage == "failed" { return "exclamationmark.triangle.fill" }
        return doc.kind == "invoice" ? "doc.text.fill" : "creditcard.fill"
    }

    private var stageColor: Color {
        switch doc.stage {
        case "processing": Color.vegaGold
        case "needs_review", "duplicate": Color.expense
        case "failed": Color.expense
        default: Color.income
        }
    }

    private var stageLabel: String {
        switch doc.stage {
        case "processing":      String(localized: "stage.processing")
        case "needs_review":    String(localized: "stage.needsReview")
        case "ready_to_approve": String(localized: "stage.readyToApprove")
        case "approved":        String(localized: "stage.approved")
        case "failed":          String(localized: "stage.failed")
        case "duplicate":       String(localized: "stage.duplicate")
        default:                doc.stage
        }
    }
}

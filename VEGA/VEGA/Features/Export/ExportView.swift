import SwiftUI

struct ExportView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: ExportStore?
    @State private var sessionStore: SessionStore?
    @State private var shareItem: URL?

    var body: some View {
        NavigationStack {
            Group {
                if let store {
                    ExportContentView(
                        store: store,
                        sessionStore: sessionStore,
                        shareItem: $shareItem
                    )
                } else {
                    ProgressView()
                }
            }
            .navigationTitle(String(localized: "export.navTitle"))
            .navigationBarTitleDisplayMode(.large)
        }
        .onAppear {
            if store == nil {
                store = ExportStore(env: env)
                sessionStore = SessionStore(apiClient: env.apiClient)
            }
        }
        .task(id: store?.selectedPeriod) {
            await store?.loadDocuments()
        }
        .onChange(of: env.networkMonitor.isConnected) { _, isConnected in
            if isConnected { Task { await store?.loadDocuments() } }
        }
        .sheet(item: $shareItem) { url in
            ShareSheet(url: url)
        }
    }
}

private struct ExportContentView: View {
    var store: ExportStore
    var sessionStore: SessionStore?
    @Binding var shareItem: URL?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if let sessionStore {
                    SessionSummaryView(store: sessionStore)
                        .padding(.horizontal)
                }

                PeriodPickerSection(
                    selectedPeriod: Binding(
                        get: { store.selectedPeriod },
                        set: { store.selectedPeriod = $0 }
                    ),
                    selectedMode: Binding(
                        get: { store.selectedMode },
                        set: { store.selectedMode = $0 }
                    )
                )

                SummarySection(summary: store.summary)

                if let preview = store.preview {
                    PackageReadinessSection(preview: preview)
                }

                if let job = store.exportJob {
                    ExportJobStatusSection(job: job, shareItem: $shareItem)
                }

                CreatePackageButton(store: store)

                if let error = store.error {
                    Text(error)
                        .foregroundStyle(.red)
                        .font(.footnote)
                }
            }
            .padding()
        }
        .refreshable {
            await store.loadDocuments()
        }
    }
}

private struct PeriodPickerSection: View {
    @Binding var selectedPeriod: String
    @Binding var selectedMode: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(String(localized: "export.period")).font(.headline)
            TextField("YYYY-MM", text: $selectedPeriod)
                .textFieldStyle(.roundedBorder)
                .keyboardType(.numbersAndPunctuation)
            Picker("סוג חבילה", selection: $selectedMode) {
                Text("טיוטה").tag("draft")
                Text("סופי").tag("final")
            }
            .pickerStyle(.segmented)
        }
    }
}

private struct PackageReadinessSection: View {
    let preview: AccountantPackagePreviewDTO

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("מוכנות לחבילת רו״ח", systemImage: preview.readyForFinal ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
                    .font(.headline)
                    .foregroundStyle(preview.readyForFinal ? .green : .orange)
                Spacer()
                Text(preview.readyForFinal ? "מוכן לסופי" : "טיוטה בלבד")
                    .font(.caption.weight(.semibold))
            }

            Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 6) {
                GridRow { Text("הכנסות"); Text("\(preview.counts.income)") }
                GridRow { Text("הוצאות"); Text("\(preview.counts.expenses)") }
                GridRow { Text("מסמכי תמיכה"); Text("\(preview.counts.supporting)") }
                GridRow { Text("מע״מ נטו"); Text(MoneyFormatter.shared.formatILS(preview.totals.netVat)) }
                GridRow { Text("מחוץ לתקופה"); Text("\(preview.counts.outsidePeriod)") }
            }

            ForEach(preview.blockers.prefix(5)) { blocker in
                Label(blocker.message, systemImage: "xmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(.red)
            }
            ForEach(preview.warnings.prefix(3)) { warning in
                Label(warning.message, systemImage: "exclamationmark.circle")
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
        }
        .padding()
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct SummarySection: View {
    let summary: PeriodSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(String(localized: "session.documents.title")).font(.headline)
            Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 8) {
                GridRow {
                    Label(String(localized: "export.income.approved"), systemImage: "arrow.down.circle.fill")
                        .foregroundStyle(.green)
                    Text("\(summary.incomeCount)")
                        .fontWeight(.semibold)
                }
                GridRow {
                    Label(String(localized: "export.expenses.approved"), systemImage: "arrow.up.circle.fill")
                        .foregroundStyle(.red)
                    Text("\(summary.expenseCount)")
                        .fontWeight(.semibold)
                }
                GridRow {
                    Label(String(localized: "export.paymentReports"), systemImage: "doc.text.fill")
                        .foregroundStyle(.blue)
                    Text("\(summary.paymentReportCount)")
                        .fontWeight(.semibold)
                }
                GridRow {
                    Label(String(localized: "export.pendingReview"), systemImage: "exclamationmark.circle.fill")
                        .foregroundStyle(.orange)
                    Text("\(summary.needsReviewCount)")
                        .fontWeight(.semibold)
                }
                GridRow {
                    Label(String(localized: "stage.duplicate"), systemImage: "doc.on.doc.fill")
                        .foregroundStyle(.gray)
                    Text("\(summary.duplicateCount)")
                        .fontWeight(.semibold)
                }
            }
        }
        .padding()
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct ExportJobStatusSection: View {
    let job: ExportJob
    @Binding var shareItem: URL?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(String(localized: "חבילת ייצוא")).font(.headline)
                Spacer()
                StatusBadge(status: job.status)
            }

            if job.isRunning {
                HStack(spacing: 8) {
                    ProgressView()
                    Text(String(localized: "מייצר חבילה…")).foregroundStyle(.secondary)
                }
            }

            if job.isCompleted,
               let urlString = job.zipDownloadUrl ?? job.driveFolderUrl ?? job.downloadUrl,
               let url = URL(string: urlString) {
                Button {
                    shareItem = url
                } label: {
                    Label("שתף חבילת ZIP", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }

            if job.isCompleted, let driveURL = job.driveFolderUrl, let url = URL(string: driveURL) {
                Link(destination: url) {
                    Label("פתח תיקייה ב-Google Drive", systemImage: "folder.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
            }

            if let error = job.error {
                Text(error).foregroundStyle(.red).font(.footnote)
            }
        }
        .padding()
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct StatusBadge: View {
    let status: String

    var color: Color {
        switch status {
        case "completed": .green
        case "failed":    .red
        case "running":   .blue
        default:          .gray
        }
    }

    var body: some View {
        Text(status)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.15), in: Capsule())
            .foregroundStyle(color)
    }
}

private struct CreatePackageButton: View {
    var store: ExportStore

    var body: some View {
        Button {
            Task { await store.createPackage() }
        } label: {
            HStack {
                if store.isCreating {
                    ProgressView()
                } else {
                    Image(systemName: "archivebox.fill")
                }
                Text(String(localized: "צור חבילה לרואה חשבון"))
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .disabled(store.isCreating || store.isLoading || (store.selectedMode == "final" && store.preview?.readyForFinal == false))
    }
}

// MARK: - Share sheet wrapper

private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}

#Preview {
    ExportView()
        .environment(AppEnvironment.preview)
        .environment(\.layoutDirection, .rightToLeft)
}

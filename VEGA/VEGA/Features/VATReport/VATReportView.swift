import SwiftUI

// MARK: - Main View

struct VATReportView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: VATReportStore? = nil
    private let formatter = MoneyFormatter.shared
    /// Period to display when embedded under the VAT hub's NavigationStack.
    let initialPeriod: String?

    init(initialPeriod: String? = nil) {
        self.initialPeriod = initialPeriod
    }

    var body: some View {
            ZStack {
                Color.vegaDark.ignoresSafeArea()
                if let store {
                    content(store: store)
                        .sheet(isPresented: Binding(get: { store.showConfigSheet }, set: { store.showConfigSheet = $0 })) {
                            VATSettingsView(onSaved: {
                                Task {
                                    await store.loadConfig()
                                    await store.loadPendingPeriods()
                                    await store.load()
                                }
                            })
                        }
                        .sheet(isPresented: Binding(get: { store.showApprovalSheet }, set: { store.showApprovalSheet = $0 })) {
                            if let session = store.currentSession {
                                ReportApprovalView(apiClient: env.apiClient, session: session)
                            }
                        }
                        .sheet(isPresented: Binding(get: { store.showCategoryReview }, set: { store.showCategoryReview = $0 })) {
                            CategoryReviewView(apiClient: env.apiClient, period: store.selectedPeriod)
                        }
                        .confirmationDialog(
                            String(localized: "vatReport.submitConfirmTitle"),
                            isPresented: Binding(get: { store.showSubmitConfirm }, set: { store.showSubmitConfirm = $0 }),
                            titleVisibility: .visible
                        ) {
                            Button(String(localized: "vatReport.confirmSubmit"), role: .destructive) {
                                Task { await store.submit() }
                            }
                            Button(String(localized: "vatReport.cancel"), role: .cancel) {}
                        } message: {
                            Text(String(localized: "vatReport.submitConfirmMessage"))
                        }
                        .alert(
                            String(localized: "vatReport.submitSuccessTitle"),
                            isPresented: Binding(
                                get: { store.submitResult?.success == true },
                                set: { if !$0 { store.submitResult = nil } }
                            )
                        ) {
                            Button("OK", role: .cancel) {}
                        } message: {
                            if let num = store.submitResult?.confirmationNumber {
                                Text(String(localized: "vatReport.confirmationNumber") + ": \(num)")
                            }
                        }
                }
            }
            .navigationTitle(String(localized: "tab.vatReport"))
            .navigationBarTitleDisplayMode(.large)
            .task {
                let s = VATReportStore(env: env)
                if let initialPeriod { s.selectedPeriod = initialPeriod }
                store = s
                async let report: () = s.load()
                async let config: () = s.loadConfig()
                async let session: () = s.loadCurrentSession()
                _ = await (report, config, session)
                await s.loadPendingPeriods()
            }
            .onChange(of: env.networkMonitor.isConnected) { _, isConnected in
                if isConnected { Task { await store?.load() } }
            }
    }

    @ViewBuilder
    private func content(store: VATReportStore) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                // Period picker
                periodPicker(store: store)

                // Pending periods chips
                if !store.pendingPeriods.isEmpty {
                    pendingPeriodChips(store: store)
                }

                if store.isLoading {
                    ProgressView()
                        .tint(Color.vegaGold)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 40)
                } else if let resp = store.reportResponse {
                    // Form 874
                    form874Section(report: resp.report)

                    // Readiness
                    readinessSection(readiness: resp.readiness, validation: resp.validation)

                    // AI on-device summary
                    if let summary = store.aiSummary {
                        aiSummaryCard(summary: summary)
                    }

                    // Server-side insights
                    insightsSection(store: store)

                    // Draft-ready approval banner
                    if store.currentSession?.status == .draftReady {
                        draftReadyBanner(store: store)
                    }

                    // Actions: validate, export, submit
                    filingSection(store: store, report: resp.report)

                    // Checklist
                    if !resp.checklist.isEmpty {
                        checklistSection(items: resp.checklist)
                    }

                    // Ask VAT agent
                    vatAgentSection(store: store)
                } else if let error = store.error {
                    errorCard(error: error, store: store)
                }
            }
            .padding(16)
        }
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                Button {
                    store.showConfigSheet = true
                } label: {
                    Label(String(localized: "vatReport.config"), systemImage: "gearshape")
                        .labelStyle(.iconOnly)
                        .foregroundStyle(Color.vegaGold)
                }
            }
        }
    }

    // MARK: - Period Picker

    @ViewBuilder
    private func periodPicker(store: VATReportStore) -> some View {
        HStack(spacing: 12) {
            Button {
                Task { await store.goToPreviousPeriod() }
            } label: {
                Image(systemName: "chevron.right")
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaGold)
                    .frame(width: 44, height: 44)
            }
            .disabled(store.isLoading)

            Text(formatter.periodLabel(for: store.selectedPeriod))
                .font(.vegaTitle)
                .frame(maxWidth: .infinity)

            Button {
                Task { await store.goToNextPeriod() }
            } label: {
                Image(systemName: "chevron.left")
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaGold)
                    .frame(width: 44, height: 44)
            }
            .disabled(store.isLoading)
        }
    }

    // MARK: - Pending Periods Chips

    @ViewBuilder
    private func pendingPeriodChips(store: VATReportStore) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "clock.badge.exclamationmark")
                    .foregroundStyle(.orange)
                Text(String(format: String(localized: "vatReport.pendingPeriods"), store.pendingPeriods.count))
                    .font(.vegaCaption)
                    .foregroundStyle(.orange)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(store.pendingPeriods, id: \.self) { period in
                        Button {
                            store.selectedPeriod = period
                            Task { await store.load() }
                        } label: {
                            Text(formatter.periodLabel(for: period))
                                .font(.vegaCaption)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(store.selectedPeriod == period ? .orange : .orange.opacity(0.12))
                                .foregroundStyle(store.selectedPeriod == period ? .white : .orange)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(.horizontal, 4)
    }

    // MARK: - Form 874

    @ViewBuilder
    private func form874Section(report: VATReportData) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(String(localized: "vatReport.form874Title"))
                    .font(.vegaHeadline)
                Spacer()
                if let status = report.filingStatus {
                    filingStatusBadge(status: status)
                }
            }

            VStack(spacing: 1) {
                // Output (income side)
                GroupBox {
                    VStack(spacing: 0) {
                        fieldRow(number: 1, label: String(localized: "vatReport.field1"), value: report.totalSalesInclVat, color: .income)
                        Divider().opacity(0.3)
                        fieldRow(number: 2, label: String(localized: "vatReport.field2"), value: report.zeroRatedSales, color: .secondary)
                        Divider().opacity(0.3)
                        fieldRow(number: 3, label: String(localized: "vatReport.field3"), value: report.exemptSales, color: .secondary)
                        Divider().opacity(0.3)
                        fieldRow(number: 4, label: String(localized: "vatReport.field4"), value: report.outputVat, color: .income, isBold: true)
                    }
                } label: {
                    Label(String(localized: "vatReport.outputSide"), systemImage: "arrow.up.circle")
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }

                // Input (expense side)
                GroupBox {
                    VStack(spacing: 0) {
                        fieldRow(number: 5, label: String(localized: "vatReport.field5"), value: report.totalPurchasesInclVat, color: .expense)
                        Divider().opacity(0.3)
                        fieldRow(number: 6, label: String(localized: "vatReport.field6"), value: report.inputVatClaimed, color: .expense, isBold: true)
                    }
                } label: {
                    Label(String(localized: "vatReport.inputSide"), systemImage: "arrow.down.circle")
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }

                // Net result
                GroupBox {
                    VStack(spacing: 0) {
                        fieldRow(number: 7, label: String(localized: "vatReport.field7"), value: report.netVat, color: report.netVat > 0 ? .expense : .income)
                        if report.adjustments != 0 {
                            Divider().opacity(0.3)
                            fieldRow(number: 8, label: String(localized: "vatReport.field8"), value: report.adjustments, color: .secondary)
                        }
                        Divider().opacity(0.3)
                        fieldRow(number: 9, label: String(localized: "vatReport.field9"), value: report.amountDue, color: report.amountDue > 0 ? .expense : .income, isBold: true)
                    }
                } label: {
                    Label(String(localized: "vatReport.netResult"), systemImage: "equal.circle")
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }
            }

            // Deadline
            if let deadline = report.deadline, !deadline.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "calendar.badge.clock")
                        .foregroundStyle(.secondary)
                    Text(String(localized: "vatReport.deadline") + ": " + formatDeadline(deadline))
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    @ViewBuilder
    private func fieldRow(number: Int, label: String, value: Double, color: Color, isBold: Bool = false) -> some View {
        HStack {
            Text("\(number)")
                .font(.vegaCaption.monospacedDigit())
                .foregroundStyle(.tertiary)
                .frame(width: 24, alignment: .center)
            Text(label)
                .font(isBold ? .vegaHeadline : .vegaBody)
                .foregroundStyle(isBold ? .primary : .secondary)
            Spacer()
            Text(formatter.formatILS(value))
                .font(isBold ? .vegaAmount : .vegaBody)
                .foregroundStyle(color)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
    }

    @ViewBuilder
    private func filingStatusBadge(status: String) -> some View {
        let (label, color): (String, Color) = switch status {
        case "submitted": (String(localized: "vatReport.statusSubmitted"), .green)
        case "paid": (String(localized: "vatReport.statusPaid"), .blue)
        case "ready": (String(localized: "vatReport.statusReady"), .vegaGold)
        default: (String(localized: "vatReport.statusDraft"), .secondary)
        }
        Text(label)
            .font(.vegaCaption)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.15))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    // MARK: - Readiness

    @ViewBuilder
    private func readinessSection(readiness: VATFilingReadiness, validation: VATValidationResult) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: readiness.ready ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
                    .foregroundStyle(readiness.ready ? .green : .orange)
                Text(String(localized: readiness.ready ? "vatReport.ready" : "vatReport.notReady"))
                    .font(.vegaHeadline)
            }

            if readiness.blockedInputVat > 0 {
                HStack {
                    Image(systemName: "xmark.circle")
                        .foregroundStyle(.red)
                    Text(String(localized: "vatReport.blockedVat") + ": " + formatter.formatILS(readiness.blockedInputVat))
                        .font(.vegaBody)
                }
            }

            if !readiness.complianceIssues.isEmpty {
                issuesList(title: String(localized: "vatReport.complianceIssues"), items: readiness.complianceIssues, color: .red)
            }

            if !readiness.riskFlags.isEmpty {
                issuesList(title: String(localized: "vatReport.riskFlags"), items: readiness.riskFlags, color: .orange)
            }

            if !readiness.readinessNotes.isEmpty {
                issuesList(title: String(localized: "vatReport.readinessNotes"), items: readiness.readinessNotes, color: .blue)
            }

            if !validation.errors.isEmpty {
                issuesList(title: String(localized: "vatReport.validationErrors"), items: validation.errors, color: .red)
            }

            if !readiness.blockedExpenses.isEmpty {
                blockedExpensesList(expenses: readiness.blockedExpenses)
            }
        }
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func issuesList(title: String, items: [String], color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(color)
            ForEach(items, id: \.self) { item in
                HStack(alignment: .top, spacing: 6) {
                    Text("•").foregroundStyle(color)
                    Text(item).font(.vegaCaption).foregroundStyle(.secondary)
                }
            }
        }
    }

    @ViewBuilder
    private func blockedExpensesList(expenses: [VATBlockedExpense]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(String(localized: "vatReport.blockedExpenses") + " (\(expenses.count))")
                .font(.vegaCaption)
                .foregroundStyle(.orange)
            ForEach(expenses, id: \.expenseId) { exp in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(exp.description)
                            .font(.vegaCaption)
                            .lineLimit(1)
                        if exp.allocationNumberRequired && !exp.allocationNumberPresent {
                            Text(String(localized: "vatReport.missingAllocation"))
                                .font(.system(size: 11))
                                .foregroundStyle(.red)
                        }
                    }
                    Spacer()
                    Text(formatter.formatILS(exp.vat))
                        .font(.vegaCaption.monospacedDigit())
                        .foregroundStyle(.orange)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(.orange.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
    }

    // MARK: - AI Summary (on-device)

    @ViewBuilder
    private func aiSummaryCard(summary: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(String(localized: "vatReport.aiSummary"), systemImage: "sparkles")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaGold)
            Text(summary)
                .font(.vegaBody)
        }
        .padding(14)
        .background(.ultraThinMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Server Insights

    @ViewBuilder
    private func insightsSection(store: VATReportStore) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                Task {
                    store.showInsights = true
                    if store.insights.isEmpty { await store.loadInsights() }
                }
            } label: {
                HStack {
                    Label(String(localized: "vatReport.insights"), systemImage: "brain")
                        .foregroundStyle(Color.vegaGold)
                    Spacer()
                    if store.isLoadingInsights {
                        ProgressView().tint(Color.vegaGold).scaleEffect(0.8)
                    } else {
                        Image(systemName: store.showInsights ? "chevron.up" : "chevron.down")
                            .foregroundStyle(.secondary)
                            .font(.vegaCaption)
                    }
                }
                .font(.vegaHeadline)
                .padding(14)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 14))
            }
            .buttonStyle(.plain)

            if store.showInsights && !store.insights.isEmpty {
                VStack(spacing: 8) {
                    ForEach(store.insights.indices, id: \.self) { i in
                        insightCard(item: store.insights[i])
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func insightCard(item: VATInsightItem) -> some View {
        let color: Color = switch item.severity {
        case "error": .red
        case "warning": .orange
        default: .blue
        }
        VStack(alignment: .leading, spacing: 4) {
            Text(item.title)
                .font(.vegaHeadline)
                .foregroundStyle(color)
            Text(item.message)
                .font(.vegaBody)
                .foregroundStyle(.secondary)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Draft Ready Banner

    @ViewBuilder
    private func draftReadyBanner(store: VATReportStore) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "doc.badge.clock").foregroundStyle(.purple)
                Text("הדוח מוכן לאישורך").font(.vegaHeadline).foregroundStyle(.purple)
            }
            Text("בחן את הקטגוריות ואשר את הדוח לפני הגשה.")
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            HStack(spacing: 10) {
                Button {
                    store.showCategoryReview = true
                } label: {
                    Label("בדוק קטגוריות", systemImage: "tag")
                        .font(.vegaCaption)
                        .foregroundStyle(.purple)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.purple.opacity(0.1))
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)

                Button {
                    store.showApprovalSheet = true
                } label: {
                    Label("אשר דוח", systemImage: "checkmark.seal")
                        .font(.vegaCaption)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.purple)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(14)
        .background(.purple.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Filing Actions

    @ViewBuilder
    private func filingSection(store: VATReportStore, report: VATReportData) -> some View {
        let isSubmitted = report.filingStatus == "submitted" || report.filingStatus == "paid"
        let isReady = store.reportResponse?.readiness.ready == true
        let readiness = store.reportResponse?.readiness

        VStack(spacing: 10) {
            if let err = store.submitError {
                Text(err)
                    .font(.vegaCaption)
                    .foregroundStyle(.red)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            // Export to Google Sheets
            exportButton(store: store, period: report.period)

            // Submit (SHAAM is STUBBED — labelled "אישור שרת", not "הגשה לרשם מע"מ")
            Button {
                store.showSubmitConfirm = true
            } label: {
                HStack {
                    if store.isSubmitting {
                        ProgressView().tint(.white).scaleEffect(0.8)
                    } else {
                        Image(systemName: isSubmitted ? "checkmark.circle.fill" : "checkmark.seal")
                    }
                    // "אישור שרת" — honest label since SHAAM submission is stubbed
                    Text(isSubmitted
                         ? String(localized: "vatReport.statusSubmitted")
                         : "אישור שרת")
                }
                .font(.vegaHeadline)
                .foregroundStyle(isSubmitted ? .green : .white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(isSubmitted ? .green.opacity(0.15) : (isReady ? Color.vegaGold : Color.vegaGold.opacity(0.4)))
                .clipShape(RoundedRectangle(cornerRadius: 14))
            }
            .disabled(isSubmitted || store.isSubmitting || !isReady)

            // Show exact reasons why submit is disabled
            if !isReady && !isSubmitted {
                VStack(alignment: .leading, spacing: 4) {
                    Text(String(localized: "vatReport.notReadyHint"))
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                    if let blockers = readiness?.complianceIssues, !blockers.isEmpty {
                        ForEach(blockers.prefix(3), id: \.self) { blocker in
                            HStack(alignment: .top, spacing: 4) {
                                Text("•").foregroundStyle(.red).font(.vegaCaption)
                                Text(blocker).font(.vegaCaption).foregroundStyle(.red)
                            }
                        }
                    } else if let notes = readiness?.readinessNotes, !notes.isEmpty {
                        ForEach(notes.prefix(3), id: \.self) { note in
                            HStack(alignment: .top, spacing: 4) {
                                Text("•").foregroundStyle(.secondary).font(.vegaCaption)
                                Text(note).font(.vegaCaption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    @ViewBuilder
    private func exportButton(store: VATReportStore, period: String) -> some View {
        Button {
            Task { await performExport(store: store, period: period) }
        } label: {
            HStack {
                Image(systemName: "square.and.arrow.up")
                Text("ייצוא ל-Google Sheets")
            }
            .font(.vegaHeadline)
            .foregroundStyle(Color.vegaGold)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(Color.vegaGold.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .disabled(store.isLoading)
    }

    private func performExport(store: VATReportStore, period: String) async {
        do {
            let service = ExportService(apiClient: store.env.apiClient)
            let result = try await service.exportToSheet(period: period)
            if !result.success, let err = result.error {
                store.submitError = err
            }
        } catch {
            store.submitError = error.localizedDescription
        }
    }

    // MARK: - Checklist

    @ViewBuilder
    private func checklistSection(items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(String(localized: "vatReport.checklist"))
                .font(.vegaHeadline)
            ForEach(items, id: \.self) { item in
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "checkmark.circle")
                        .foregroundStyle(.secondary)
                        .font(.vegaCaption)
                    Text(item)
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Ask VAT Agent

    @ViewBuilder
    private func vatAgentSection(store: VATReportStore) -> some View {
        VATAgentSectionView(store: store)
    }

    // MARK: - Error

    @ViewBuilder
    private func errorCard(error: Error, store: VATReportStore) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle")
                .font(.title)
                .foregroundStyle(.orange)
            Text(error.localizedDescription)
                .font(.vegaBody)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button(String(localized: "vatReport.retry")) {
                Task { await store.load() }
            }
            .foregroundStyle(Color.vegaGold)
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    // MARK: - Util

    private func formatDeadline(_ iso: String) -> String {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        if let date = df.date(from: String(iso.prefix(10))) {
            df.dateStyle = .medium
            df.timeStyle = .none
            df.locale = Locale(identifier: "he_IL")
            return df.string(from: date)
        }
        return iso
    }
}


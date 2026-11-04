import SwiftData
import SwiftUI

/// Unified VAT-ops hub — the primary daily surface.
/// Local-first: period summary + by-category breakdown computed on-device, with the
/// official Form 874 report, category review, and accountant export one tap away.
struct VATHubView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(AppRouter.self) private var router
    @State private var showExport = false

    private let f = MoneyFormatter.shared

    var body: some View {
        @Bindable var router = router
        let store = env.vatSessionStore

        return NavigationStack(path: $router.vatPath) {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .trailing, spacing: 16) {
                        periodSelector(store: store)

                        if let session = store.session {
                            summaryLine(session: session)
                            summaryCards(session: session)
                            VATCategoryBreakdownView(
                                result: VATCategoryBreakdown.compute(
                                    session: session,
                                    businessType: store.businessType
                                )
                            )
                            officialReportCard(period: store.currentPeriod)
                            exportButton
                        } else if store.isLoading {
                            ProgressView()
                                .tint(Color.vegaGold)
                                .frame(maxWidth: .infinity)
                                .padding(.top, 40)
                        }
                    }
                    .padding(16)
                }
                .refreshable { await store.recalculate() }
            }
            .navigationTitle(String(localized: "tab.vat"))
            .navigationBarTitleDisplayMode(.large)
            .navigationDestination(for: AppDestination.self) { destination in
                switch destination {
                case .vatReport(let period):
                    VATReportView(initialPeriod: period)
                case .documentProfile(let id), .workspaceDocument(let id):
                    DocumentProfileView(documentId: id)
                case .documentPDF(let id, let title):
                    DocumentPDFScreen(documentId: id, title: title)
                default:
                    EmptyView()
                }
            }
            .sheet(isPresented: $showExport) {
                ExportView()
                    .environment(env)
            }
            .task(id: store.currentPeriod) { await store.load() }
            .onChange(of: env.networkMonitor.isConnected) { _, isConnected in
                if isConnected { Task { await store.load() } }
            }
        }
    }

    // MARK: - Period selector

    private func periodSelector(store: VATSessionStore) -> some View {
        HStack(spacing: 0) {
            Button { store.movePeriod(by: -1) } label: {
                Image(systemName: "chevron.right")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Color.vegaGold)
                    .padding(12)
            }
            Spacer()
            Text(f.periodLabel(for: store.currentPeriod))
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
            Spacer()
            Button { store.movePeriod(by: 1) } label: {
                Image(systemName: "chevron.left")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Color.vegaGold)
                    .padding(12)
            }
        }
        .padding(.vertical, 4)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Natural-language summary

    private func summaryLine(session: VatSessionDTO) -> some View {
        Text(DocumentSummary.periodSummary(
            periodLabel: f.periodLabel(for: session.period),
            income: session.incomeTotalIls ?? 0,
            expenses: session.expenseTotalIls ?? 0,
            netVat: session.netVatPayableIls ?? 0,
            reviewCount: session.reviewCount ?? 0
        ))
        .font(.vegaBody)
        .foregroundStyle(Color.vegaInk)
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(14)
        .background(Color.vegaTealSoft)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Summary cards

    private func summaryCards(session: VatSessionDTO) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                card("הכנסות", session.incomeTotalIls, .income)
                card("מע״מ עסקאות", session.outputVatIls, .income)
            }
            HStack(spacing: 10) {
                card("הוצאות", session.expenseTotalIls, .expense)
                card("מע״מ תשומות", session.inputVatIls, .expense)
            }
            netCard(session.netVatPayableIls)
        }
    }

    private func card(_ title: String, _ amount: Double?, _ color: Color) -> some View {
        VStack(alignment: .trailing, spacing: 6) {
            Text(title).font(.vegaCaption).foregroundStyle(Color.vegaInkSub)
            Text(amount.map(f.formatILS) ?? "–")
                .font(.vegaAmount)
                .foregroundStyle(color)
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func netCard(_ net: Double?) -> some View {
        let value = net ?? 0
        let isCredit = value < 0
        return VStack(alignment: .trailing, spacing: 6) {
            Text("מע״מ לתשלום").font(.vegaCaption).foregroundStyle(Color.vegaInkSub)
            Text(isCredit ? "זיכוי " + f.formatILS(abs(value)) : f.formatILS(value))
                .font(.vegaAmountLarge)
                .foregroundStyle(isCredit ? Color.income : (value > 0 ? Color.expense : Color.vegaInkSub))
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Official report + export

    private func officialReportCard(period: String) -> some View {
        NavigationLink(value: AppDestination.vatReport(period: period)) {
            HStack(spacing: 12) {
                Image(systemName: "doc.text.magnifyingglass")
                    .font(.title3)
                    .foregroundStyle(Color.vegaGold)
                VStack(alignment: .trailing, spacing: 2) {
                    Text("דוח 874 רשמי ושידור")
                        .font(.vegaHeadline)
                        .foregroundStyle(Color.vegaInk)
                    Text("בדיקת מוכנות, אישור ושיתוף עם רואה החשבון")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                        .multilineTextAlignment(.trailing)
                }
                Spacer()
                Image(systemName: "chevron.left").foregroundStyle(Color.vegaInkMuted)
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
            .padding(14)
            .background(Color.vegaSurface)
            .clipShape(RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
    }

    private var exportButton: some View {
        Button { showExport = true } label: {
            Label("ייצוא והפקת חבילה לרואה חשבון", systemImage: "square.and.arrow.up")
                .font(.vegaHeadline)
                .foregroundStyle(.black)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(Color.vegaGold)
                .clipShape(RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
    }
}

#Preview {
    VATHubView()
        .environment(AppEnvironment.preview)
        .environment(AppRouter())
        .modelContainer(ModelContainerFactory.makeInMemoryContainer())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.light)
}

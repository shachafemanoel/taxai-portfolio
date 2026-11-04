import SwiftData
import SwiftUI

struct ReviewQueueView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: ReviewStore?

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                if let store {
                    if store.isLoading {
                        ProgressView().tint(Color.vegaGold)
                    } else if store.items.isEmpty {
                        emptyState
                    } else {
                        itemList(store: store)
                    }
                }
            }
            .navigationTitle(String(localized: "tab.review"))
            .navigationBarTitleDisplayMode(.large)
            .task {
                let s = ReviewStore(env: env)
                store = s
                await s.load()
            }
            .refreshable { await store?.load() }
        }
    }

    private var emptyState: some View {
        VStack(spacing: 12) {
            Image(systemName: "tray.fill")
                .font(.system(size: 48)).foregroundStyle(.secondary)
            Text(String(localized: "review.empty"))
                .font(.vegaBody).foregroundStyle(.secondary)
        }
    }

    private func itemList(store: ReviewStore) -> some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                if let err = store.actionError {
                    Text(err)
                        .font(.vegaCaption)
                        .foregroundStyle(Color.expense)
                        .multilineTextAlignment(.center)
                        .padding(12)
                        .background(Color.expense.opacity(0.1))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                ForEach(store.items, id: \.id) { item in
                    NavigationLink(value: item.id) {
                        ReviewItemCard(item: item, store: store)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .navigationDestination(for: String.self) { id in
            DocumentDetailView(documentID: id)
                .environment(env)
        }
    }
}

struct ReviewItemCard: View {
    let item: ReviewItemDTO
    let store: ReviewStore
    private let formatter = MoneyFormatter.shared

    private var isInFlight: Bool { store.actionInFlight == item.id }
    private var canApproveQuickly: Bool { (item.issues ?? []).isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Header row
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.supplierName ?? String(localized: "document.unknownSupplier"))
                        .font(.vegaHeadline)
                    if let docType = item.currentDocumentType {
                        Text(docTypeLabelHe(docType))
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaInkSub)
                    }
                }
                Spacer()
                confidenceGauge
            }

            // Amount row
            if item.displayAmount != 0 {
                HStack {
                    Text(formatter.formatILS(item.displayAmount))
                        .font(.vegaAmount)
                    if let vat = item.currentVat {
                        Text("מע״מ \(formatter.formatILS(vat))")
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaInkSub)
                    }
                }
            }

            // Review reasons
            if let issues = item.issues, !issues.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    ForEach(issues, id: \.self) { reason in
                        HStack(spacing: 4) {
                            Image(systemName: "flag.fill")
                                .font(.caption2)
                                .foregroundStyle(Color.warning)
                            Text(DocumentReviewReason.hebrew(reason))
                                .font(.vegaCaption)
                                .foregroundStyle(Color.vegaInkSub)
                        }
                    }
                }
            }

            // Action buttons
            if isInFlight {
                ProgressView().tint(Color.vegaGold)
                    .frame(maxWidth: .infinity)
            } else {
                HStack(spacing: 8) {
                    actionButton(
                        label: "לא רלוונטי",
                        icon: "minus.circle",
                        color: .vegaInkSub
                    ) { await store.markNotRelevant(id: item.id) }

                    actionButton(
                        label: String(localized: "review.reject"),
                        icon: "xmark.circle.fill",
                        color: .expense
                    ) { await store.reject(id: item.id) }

                    if canApproveQuickly {
                        actionButton(
                            label: String(localized: "review.approve"),
                            icon: "checkmark.circle.fill",
                            color: .income
                        ) { await store.approve(id: item.id) }
                    } else {
                        Text("יש לעבור לפרופיל לפני אישור")
                            .font(.vegaCaption)
                            .foregroundStyle(Color.warning)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func actionButton(label: String, icon: String, color: Color, action: @escaping () async -> Void) -> some View {
        Button {
            Task { await action() }
        } label: {
            Label(label, systemImage: icon)
                .font(.vegaCaption)
                .foregroundStyle(color)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(color.opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private var confidenceGauge: some View {
        let color: Color = item.confidence >= 0.7 ? .highConfidence :
                           item.confidence >= 0.5 ? .midConfidence : .lowConfidence
        return Gauge(value: item.confidence) {
            EmptyView()
        }
        .gaugeStyle(.accessoryCircular)
        .tint(color)
        .frame(width: 36, height: 36)
    }

    private func docTypeLabelHe(_ type: String) -> String {
        switch type {
        case "tax_invoice": return "חשבונית מס"
        case "receipt": return "קבלה"
        case "tax_invoice_receipt": return "חשבונית מס/קבלה"
        case "credit_note": return "חשבונית זיכוי"
        default: return type
        }
    }

}

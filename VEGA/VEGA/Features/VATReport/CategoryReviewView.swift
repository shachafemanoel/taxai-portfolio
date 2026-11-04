import SwiftUI

private let knownCategories = ["vehicle", "meals", "office", "software", "professional_fees", "other"]
private let categoryLabels: [String: String] = [
    "vehicle": "רכב",
    "meals": "אירוח",
    "office": "משרד",
    "software": "תוכנה",
    "professional_fees": "שכר מקצועי",
    "other": "אחר",
]

struct CategoryReviewView: View {
    @State private var store: CategoryReviewStore

    init(apiClient: APIClient, period: String) {
        _store = State(wrappedValue: CategoryReviewStore(apiClient: apiClient, period: period))
    }

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            inner
        }
        .navigationTitle("בחינת קטגוריות")
        .navigationBarTitleDisplayMode(.inline)
        .task { await store.load() }
        .safeAreaInset(edge: .bottom) {
            if !store.pendingChanges.isEmpty {
                commitBar
            }
        }
    }

    @ViewBuilder
    private var inner: some View {
        switch store.state {
        case .idle, .loading:
            ProgressView().tint(Color.vegaGold).frame(maxWidth: .infinity, maxHeight: .infinity)

        case .loaded(let items):
            List {
                ForEach(items) { item in
                    itemRow(item: item)
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .refreshable { await store.load() }

        case .failed(let error):
            VStack(spacing: 12) {
                Image(systemName: "exclamationmark.triangle").foregroundStyle(.orange).font(.title)
                Text(error.localizedDescription).font(.vegaBody).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("נסה שוב") { Task { await store.load() } }.foregroundStyle(Color.vegaGold)
            }
            .padding()
        }
    }

    @ViewBuilder
    private func itemRow(item: CategoryReviewItemDTO) -> some View {
        let pending = store.pendingChanges[item.documentId]
        let effectiveCategory = pending ?? item.category ?? "other"

        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.vendor ?? "ספק לא ידוע")
                        .font(.vegaBody)
                        .lineLimit(1)
                    if let date = item.date {
                        Text(String(date.prefix(10)))
                            .font(.vegaCaption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Text(MoneyFormatter.shared.formatILS(item.amount))
                    .font(.vegaHeadline.monospacedDigit())
                    .foregroundStyle(Color.vegaInk)

                if pending != nil {
                    Image(systemName: "pencil.circle.fill")
                        .foregroundStyle(Color.vegaGold)
                        .font(.caption)
                }
            }

            Picker("קטגוריה", selection: Binding(
                get: { effectiveCategory },
                set: { store.setCategory(documentId: item.documentId, category: $0) }
            )) {
                ForEach(knownCategories, id: \.self) { cat in
                    Text(categoryLabels[cat] ?? cat).tag(cat)
                }
            }
            .pickerStyle(.menu)
            .font(.vegaCaption)
        }
        .padding(.vertical, 4)
        .listRowBackground(pending != nil ? Color.vegaGold.opacity(0.06) : Color.vegaSurface)
    }

    private var commitBar: some View {
        Button {
            Task { await store.commit() }
        } label: {
            HStack {
                if store.isCommitting {
                    ProgressView().tint(.white).scaleEffect(0.8)
                } else {
                    Image(systemName: "checkmark.circle.fill")
                }
                Text("החל \(store.pendingChanges.count) שינויים")
                    .font(.vegaHeadline)
            }
            .foregroundStyle(.black)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(Color.vegaGold)
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
        }
        .disabled(store.isCommitting)
        .overlay(alignment: .bottom) {
            if let err = store.commitError {
                Text(err).font(.vegaCaption).foregroundStyle(.red).padding(.bottom, 4)
            }
        }
    }
}

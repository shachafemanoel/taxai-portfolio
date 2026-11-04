import SwiftUI

struct ActivityFeedView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: ActivityFeedStore?

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            if let store {
                content(store: store)
            } else {
                ProgressView().tint(Color.vegaGold)
            }
        }
        .navigationTitle("פעילות אחרונה")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            let s = ActivityFeedStore(apiClient: env.apiClient)
            store = s
            await s.load()
        }
    }

    @ViewBuilder
    private func content(store: ActivityFeedStore) -> some View {
        if store.isLoading {
            ProgressView().tint(Color.vegaGold).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if store.items.isEmpty && store.error == nil {
            emptyState
        } else {
            List {
                ForEach(store.items) { item in
                    feedRow(item: item)
                }

                if store.hasMore {
                    HStack {
                        Spacer()
                        if store.isLoadingMore {
                            ProgressView().tint(Color.vegaGold).scaleEffect(0.8)
                        } else {
                            Button("טען עוד") {
                                Task { await store.loadMore() }
                            }
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaGold)
                        }
                        Spacer()
                    }
                    .listRowBackground(Color.vegaDark)
                }

                if let err = store.error {
                    Text(err)
                        .font(.vegaCaption)
                        .foregroundStyle(.red)
                        .listRowBackground(Color.vegaDark)
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .refreshable { await store.load() }
        }
    }

    @ViewBuilder
    private func feedRow(item: AutomationFeedItemDTO) -> some View {
        HStack(spacing: 12) {
            Circle()
                .fill(statusColor(item.status).opacity(0.15))
                .frame(width: 36, height: 36)
                .overlay {
                    Image(systemName: kindIcon(item.kind))
                        .font(.system(size: 14))
                        .foregroundStyle(statusColor(item.status))
                }

            VStack(alignment: .leading, spacing: 3) {
                Text(item.title)
                    .font(.vegaBody)
                    .foregroundStyle(Color.vegaInk)
                    .lineLimit(1)

                HStack(spacing: 6) {
                    Text(formattedDate(item.occurredAt))
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)

                    if let stats = item.stats, stats.documentsImported > 0 {
                        Text("·")
                            .foregroundStyle(.secondary)
                        Text("\(stats.documentsImported) מסמכים")
                            .font(.vegaCaption)
                            .foregroundStyle(.secondary)
                    }
                }
            }

            Spacer()

            statusBadge(item.status)
        }
        .padding(.vertical, 4)
        .listRowBackground(Color.vegaSurface)
    }

    private var emptyState: some View {
        VStack(spacing: 12) {
            Image(systemName: "tray").font(.title).foregroundStyle(.secondary)
            Text("אין פעילות עדיין").font(.vegaBody).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func statusColor(_ status: String) -> Color {
        switch status {
        case "succeeded": return .income
        case "failed": return .expense
        case "running": return Color.vegaGold
        case "skipped": return .secondary
        default: return .secondary
        }
    }

    private func kindIcon(_ kind: String) -> String {
        switch kind {
        case "automation_run": return "bolt.fill"
        case "document_event": return "doc.fill"
        default: return "circle.fill"
        }
    }

    @ViewBuilder
    private func statusBadge(_ status: String) -> some View {
        let label: String = switch status {
        case "succeeded": "הצליח"
        case "failed": "נכשל"
        case "running": "רץ"
        case "skipped": "דולג"
        default: status
        }
        Text(label)
            .font(.system(size: 10, weight: .medium))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(statusColor(status).opacity(0.12))
            .foregroundStyle(statusColor(status))
            .clipShape(Capsule())
    }

    private func formattedDate(_ iso: String) -> String {
        let df = ISO8601DateFormatter()
        df.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = df.date(from: iso) {
            let rel = RelativeDateTimeFormatter()
            rel.locale = Locale(identifier: "he_IL")
            return rel.localizedString(for: date, relativeTo: Date())
        }
        return String(iso.prefix(10))
    }
}

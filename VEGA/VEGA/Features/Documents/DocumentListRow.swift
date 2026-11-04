import SwiftUI

struct DocumentListRow: View {
    let item: DocumentListItem
    private let formatter = MoneyFormatter.shared

    var body: some View {
        HStack(spacing: 12) {
            SourceThumbnailView(
                source: item.thumbnail,
                fallbackSystemImage: iconName,
                tint: tint
            )

            VStack(alignment: .leading, spacing: 2) {
                Text(item.title)
                    .font(.vegaHeadline)
                    .lineLimit(1)
                Text(subtitle)
                    .font(.vegaCaption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }

            Spacer()

            VStack(alignment: .trailing, spacing: 2) {
                if let amount = item.amount {
                    Text(formatter.formatILS(amount))
                        .font(.vegaAmount)
                        .foregroundStyle(tint)
                }
                if item.needsReview {
                    Label(statusLabel, systemImage: "clock.fill")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.warning)
                }
            }
        }
        .padding(.vertical, 4)
    }

    private var subtitle: String {
        DocumentSummary.rowSubtitle(
            kind: item.kind,
            typeLabel: item.typeLabel,
            total: item.amount,
            vat: item.vat,
            date: item.documentDate
        )
    }

    private var statusLabel: String {
        switch item {
        case .workspace(let doc):
            return doc.status ?? "processing"
        default:
            return String(localized: "document.status.pending")
        }
    }

    private var tint: Color {
        if item.kind == "invoice" { return Color.income }
        if item.kind == "scanJob" { return Color.vegaGold }
        return Color.expense
    }

    private var iconName: String {
        if item.kind == "scanJob" { return "doc.viewfinder" }
        return item.kind == "invoice" ? "doc.text.fill" : "receipt.fill"
    }
}

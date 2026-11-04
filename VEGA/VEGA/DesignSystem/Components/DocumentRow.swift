import SwiftUI

/// Single row in document/invoice lists.
///
/// Soft Linen: tinted soft-circle icon, ink headline, teal income / terracotta
/// expense, monospaced amount. Designed to sit on a white surface card or
/// inside a List with vegaSurface row background.
struct DocumentRow: View {
    let document: DocumentEntity
    let formatter = MoneyFormatter.shared

    var body: some View {
        HStack(spacing: 12) {
            // Category icon — soft tinted disc
            Image(systemName: categoryIcon)
                .font(.body.weight(.semibold))
                .foregroundStyle(document.isIncome ? Color.income : Color.expense)
                .frame(width: 38, height: 38)
                .background(
                    (document.isIncome ? Color.vegaTealSoft : Color.vegaAmberSoft),
                    in: Circle()
                )

            // Info
            VStack(alignment: .leading, spacing: 2) {
                Text(document.supplierName ?? String(localized: "document.unknownSupplier"))
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaInk)
                    .lineLimit(1)
                Text(formatter.formatDate(document.issueDate))
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
            }

            Spacer()

            // Amount + status
            VStack(alignment: .trailing, spacing: 3) {
                Text(formatter.formatAccounting(document.isIncome ? document.amount : -document.amount))
                    .font(.vegaAmount)
                    .foregroundStyle(document.isIncome ? Color.income : Color.vegaInk)
                    .monospacedDigit()

                if document.needsReview {
                    Label(String(localized: "document.status.needsReview"), systemImage: "exclamationmark.triangle.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Color.warning)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color.vegaAmberSoft, in: Capsule())
                } else if document.syncState == "pendingUpload" {
                    Label(String(localized: "document.status.syncing"), systemImage: "arrow.clockwise")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Color.vegaInkSub)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color.vegaSurface, in: Capsule())
                }
            }
        }
        .padding(.vertical, 4)
    }

    private var categoryIcon: String {
        switch document.category {
        case "office", "equipment": "briefcase.fill"
        case "meals":               "fork.knife"
        case "transport", "vehicle":"car.fill"
        case "professional":        "person.fill"
        case "software":            "laptopcomputer"
        default:                    "doc.fill"
        }
    }
}

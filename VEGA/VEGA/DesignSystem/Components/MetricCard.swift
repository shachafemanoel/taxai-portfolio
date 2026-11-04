import SwiftUI

/// Compact metric tile shown across the Dashboard.
///
/// Soft Linen style: white surface, ink text, monospaced amount in teal (income)
/// or warm terracotta (expense). The card is light by default so it sits well
/// on the linen background instead of glass over dark.
struct MetricCard: View {
    let title: String
    let amount: Double
    let isIncome: Bool
    var subtitle: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            // Eyebrow label — uppercased mono caption sits well in Soft Linen.
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
                .textCase(.uppercase)
                .tracking(0.6)

            Text(MoneyFormatter.shared.formatILS(amount))
                .font(.vegaAmountLarge)
                .foregroundStyle(isIncome ? Color.income : Color.expense)
                .monospacedDigit()

            if let subtitle {
                Text(subtitle)
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkMuted)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.vegaSurface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.vegaBorder, lineWidth: 1)
        )
    }
}

#Preview {
    HStack(spacing: 10) {
        MetricCard(title: "הכנסות", amount: 12_450, isIncome: true, subtitle: "ינואר–פברואר")
        MetricCard(title: "הוצאות", amount: 3_200, isIncome: false)
    }
    .padding()
    .background(Color.vegaDark)
    .environment(\.layoutDirection, .rightToLeft)
}

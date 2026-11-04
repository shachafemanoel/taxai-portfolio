import SwiftUI

/// Professional VAT-by-category breakdown of input (purchase) VAT.
/// Each row shows the deduction ratio, claimable VAT, and blocked VAT in Hebrew.
struct VATCategoryBreakdownView: View {
    let result: VATCategoryBreakdown.Result
    /// Optional tap-through (e.g. to a filtered document list). Rows are inert when nil.
    var onSelectCategory: ((String) -> Void)? = nil

    private let f = MoneyFormatter.shared

    var body: some View {
        VStack(alignment: .trailing, spacing: 10) {
            header

            if result.categories.isEmpty {
                Text("אין הוצאות עם מע״מ בתקופה זו")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .padding(.vertical, 10)
            } else {
                ForEach(result.categories) { row in
                    categoryRow(row)
                    if row.id != result.categories.last?.id {
                        Divider().background(Color.vegaBorder)
                    }
                }
                Divider().background(Color.vegaBorder).padding(.vertical, 2)
                totalsRow
            }
        }
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Header

    private var header: some View {
        HStack {
            Spacer()
            Text("מע״מ תשומות לפי קטגוריה")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
        }
    }

    // MARK: - Category row

    @ViewBuilder
    private func categoryRow(_ row: VATCategoryBreakdown.CategoryRow) -> some View {
        Button {
            onSelectCategory?(row.category)
        } label: {
            VStack(alignment: .trailing, spacing: 4) {
                HStack(spacing: 8) {
                    Image(systemName: row.systemImage)
                        .foregroundStyle(Color.vegaGold)
                        .frame(width: 22)
                    Text(row.hebrewLabel)
                        .font(.vegaBody)
                        .foregroundStyle(Color.vegaInk)
                    Spacer()
                    ratioBadge(row.deductionRatio)
                }

                Text("\(row.count) מסמכים · מע״מ תשומות \(f.formatILS(row.inputVat))")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
                    .frame(maxWidth: .infinity, alignment: .trailing)

                HStack {
                    if row.blockedVat > 0 {
                        Text("חסום: \(f.formatILS(row.blockedVat))")
                            .font(.vegaCaption.monospacedDigit())
                            .foregroundStyle(Color.warning)
                    }
                    Spacer()
                    Text("ניתן לקיזוז: \(f.formatILS(row.deductibleVat))")
                        .font(.vegaCaption.monospacedDigit())
                        .foregroundStyle(Color.income)
                }
            }
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(onSelectCategory == nil)
    }

    // MARK: - Totals

    private var totalsRow: some View {
        VStack(alignment: .trailing, spacing: 4) {
            totalLine("סה״כ מע״מ תשומות", f.formatILS(result.totalInputVat), color: .vegaInk)
            totalLine("ניתן לקיזוז", f.formatILS(result.totalDeductibleVat), color: .income)
            if result.totalBlockedVat > 0 {
                totalLine("חסום לקיזוז", f.formatILS(result.totalBlockedVat), color: .warning)
            }
        }
    }

    private func totalLine(_ title: String, _ value: String, color: Color) -> some View {
        HStack {
            Text(value)
                .font(.vegaBody.monospacedDigit())
                .foregroundStyle(color)
            Spacer()
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
        }
    }

    // MARK: - Ratio badge

    private func ratioBadge(_ ratio: Double) -> some View {
        let label: String
        let color: Color
        if ratio <= 0 {
            label = "ללא קיזוז"
            color = .warning
        } else if ratio >= 0.999 {
            label = "100% קיזוז"
            color = .income
        } else {
            label = "\(ratioText(ratio)) קיזוז"
            color = .vegaGold
        }
        return Text(label)
            .font(.vegaCaption)
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    private func ratioText(_ ratio: Double) -> String {
        if abs(ratio - 2.0 / 3.0) < 0.01 { return "⅔" }
        return ratio.formatted(.percent.precision(.fractionLength(0)))
    }
}

#Preview {
    let result = VATCategoryBreakdown.compute(
        expenses: [
            .init(category: "vehicle", inputVat: 90, gross: 590),
            .init(category: "office", inputVat: 120, gross: 786),
            .init(category: "meals", inputVat: 50, gross: 350),
        ],
        outputVat: 400,
        businessType: .osekMorshe
    )
    return VATCategoryBreakdownView(result: result) { _ in }
        .padding()
        .background(Color.vegaDark)
        .environment(\.layoutDirection, .rightToLeft)
}

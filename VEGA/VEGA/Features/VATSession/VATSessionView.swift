import SwiftUI

struct VATSessionView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var showTransactionEntry = false

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            contentBody(store: env.vatSessionStore)
        }
        .navigationTitle(String(localized: "vat.session.title"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    showTransactionEntry = true
                } label: {
                    Image(systemName: "plus.circle.fill")
                        .foregroundStyle(Color.vegaGold)
                }
            }
        }
        .sheet(isPresented: $showTransactionEntry) {
            TransactionEntryView()
                .environment(env)
        }
        .task(id: env.vatSessionStore.currentPeriod) {
            await env.vatSessionStore.load()
        }
    }

    @ViewBuilder
    private func contentBody(store: VATSessionStore) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                periodSelector(store: store)

                if store.isLoading && store.session == nil {
                    loadingPlaceholder
                } else if store.isSessionMissing {
                    sessionMissingBanner(store: store)
                } else if let session = store.session {
                    summaryCards(session: session)

                    if let reviewCount = session.reviewCount, reviewCount > 0 {
                        reviewWarningBanner(count: reviewCount)
                    }

                    if let warnings = session.warnings, !warnings.isEmpty {
                        warningsSection(warnings: warnings)
                    }

                    if let transactions = session.transactions, !transactions.isEmpty {
                        transactionsSection(transactions: transactions)
                    }

                    lastUpdatedRow(session: session)
                } else if let error = store.error {
                    errorView(message: error, store: store)
                } else {
                    emptyPeriodView
                }

                recalculateButton(store: store)
            }
            .padding(16)
        }
    }

    // MARK: - Period Selector

    private func periodSelector(store: VATSessionStore) -> some View {
        HStack(spacing: 0) {
            Button {
                store.movePeriod(by: -1)
            } label: {
                Image(systemName: "chevron.right")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Color.vegaGold)
                    .padding(12)
            }

            Spacer()

            Text(MoneyFormatter.shared.periodLabel(for: store.currentPeriod))
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)

            Spacer()

            Button {
                store.movePeriod(by: 1)
            } label: {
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

    // MARK: - Summary Cards

    private func summaryCards(session: VatSessionDTO) -> some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                summaryCard(
                    title: "הכנסות",
                    amount: session.incomeTotalIls,
                    color: .income
                )
                summaryCard(
                    title: "מע״מ עסקאות",
                    amount: session.outputVatIls,
                    color: .income
                )
            }
            HStack(spacing: 12) {
                summaryCard(
                    title: "הוצאות",
                    amount: session.expenseTotalIls,
                    color: .expense
                )
                summaryCard(
                    title: "מע״מ תשומות",
                    amount: session.inputVatIls,
                    color: .expense
                )
            }
            HStack(spacing: 12) {
                vatPayableCard(session: session)
                summaryCard(
                    title: "ניכוי מס במקור",
                    amount: session.withholdingTaxIls,
                    color: .vegaInkSub
                )
            }
        }
    }

    private func summaryCard(title: String, amount: Double?, color: Color) -> some View {
        VStack(alignment: .trailing, spacing: 6) {
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            if let amount {
                Text(MoneyFormatter.shared.formatILS(amount))
                    .font(.vegaAmount)
                    .foregroundStyle(color)
            } else {
                Text("–")
                    .font(.vegaAmount)
                    .foregroundStyle(Color.vegaInkMuted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func vatPayableCard(session: VatSessionDTO) -> some View {
        let net = session.netVatPayableIls
        let isCredit = (net ?? 0) < 0
        return VStack(alignment: .trailing, spacing: 6) {
            Text("לתשלום")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            if let net {
                Text(isCredit ? "זיכוי " + MoneyFormatter.shared.formatILS(abs(net)) : MoneyFormatter.shared.formatILS(net))
                    .font(.vegaAmount)
                    .foregroundStyle(isCredit ? Color.income : (net > 0 ? Color.expense : Color.vegaInkSub))
            } else {
                Text("–")
                    .font(.vegaAmount)
                    .foregroundStyle(Color.vegaInkMuted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    // MARK: - Review Warning Banner

    private func reviewWarningBanner(count: Int) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(Color.warning)
            VStack(alignment: .leading, spacing: 2) {
                Text("דורש בדיקה לפני דיווח")
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaInk)
                Text("\(count) מסמכים ממתינים לאישור")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
            }
            Spacer()
        }
        .padding(14)
        .background(Color.vegaAmberSoft)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .strokeBorder(Color.vegaAmber.opacity(0.4), lineWidth: 1)
        )
    }

    // MARK: - Warnings Section

    private func warningsSection(warnings: [VatSessionWarningDTO]) -> some View {
        VStack(alignment: .trailing, spacing: 8) {
            Text("פריטים מוחרגים מהחישוב")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
                .frame(maxWidth: .infinity, alignment: .trailing)

            ForEach(warnings) { warning in
                warningRow(warning: warning)
            }
        }
    }

    private func warningRow(warning: VatSessionWarningDTO) -> some View {
        VStack(alignment: .trailing, spacing: 4) {
            if let title = warning.documentTitle {
                Text(title)
                    .font(.vegaBody)
                    .foregroundStyle(Color.vegaInk)
            }
            Text(DocumentReviewReason.hebrew(warning.reason))
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            if let amount = warning.amountIls {
                Text(MoneyFormatter.shared.formatILS(amount))
                    .font(.vegaCaption.monospacedDigit())
                    .foregroundStyle(Color.warning)
            }
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(12)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .strokeBorder(Color.warning.opacity(0.25), lineWidth: 1)
        )
    }

    // MARK: - Transactions Section

    private func transactionsSection(transactions: [VatSessionTransactionDTO]) -> some View {
        VStack(alignment: .trailing, spacing: 8) {
            HStack {
                Text("\(transactions.count) עסקאות")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkSub)
                Spacer()
                Text("עסקאות בתקופה")
                    .font(.vegaHeadline)
                    .foregroundStyle(Color.vegaInk)
            }

            ForEach(transactions) { tx in
                transactionRow(tx: tx)
            }
        }
    }

    private func transactionRow(tx: VatSessionTransactionDTO) -> some View {
        VStack(alignment: .trailing, spacing: 6) {
            // Header row: name + type badge
            HStack(alignment: .top) {
                transactionTypeBadge(tx: tx)
                Spacer()
                Text(tx.supplierName ?? "–")
                    .font(.vegaBody)
                    .foregroundStyle(Color.vegaInk)
                    .multilineTextAlignment(.trailing)
            }

            // Document type badges
            HStack(spacing: 6) {
                if tx.documentType == "credit_note" {
                    badge("זיכוי", color: .expense)
                }
                if tx.vatExemptSupplier == true {
                    badge("עוסק פטור", color: .warning)
                }
                if tx.needsReview == true {
                    badge("לבדיקה", color: .warning)
                }
                Spacer()
                // Date
                if let dateStr = tx.issueDate, let date = parseDateString(dateStr) {
                    Text(MoneyFormatter.shared.formatDate(date))
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaInkSub)
                }
            }

            // Amounts
            HStack {
                // Foreign currency line
                if let currency = tx.currency, currency != "ILS",
                   let original = tx.originalAmount,
                   let rate = tx.exchangeRate {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(original.formatted(.number.precision(.fractionLength(2)))) \(currency)")
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaInkSub)
                        Text("שער: \(rate.formatted(.number.precision(.fractionLength(4))))")
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaInkMuted)
                    }
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    if let total = tx.totalAmountIls {
                        Text(MoneyFormatter.shared.formatILS(total))
                            .font(.vegaAmount)
                            .foregroundStyle(tx.transactionType == "outgoing" ? Color.expense : Color.income)
                    }
                    if let vat = tx.vatAmountIls, vat > 0 {
                        Text("מע״מ: " + MoneyFormatter.shared.formatILS(vat))
                            .font(.vegaCaption.monospacedDigit())
                            .foregroundStyle(Color.vegaInkSub)
                    }
                    if let deductible = tx.deductibleVatIls, deductible > 0 {
                        Text("ניכוי: " + MoneyFormatter.shared.formatILS(deductible))
                            .font(.vegaCaption.monospacedDigit())
                            .foregroundStyle(tx.claimEligibility == "claimable" ? Color.income : Color.warning)
                    }
                }
            }

            // Allocation number + source file
            HStack {
                if let storageUrl = tx.storageUrl, let url = URL(string: storageUrl) {
                    Link(destination: url) {
                        Label("פתח מסמך מקור", systemImage: "doc.fill")
                            .font(.vegaCaption)
                            .foregroundStyle(Color.vegaGold)
                    }
                }
                Spacer()
                if let alloc = tx.allocationNumber {
                    Text("הקצאה: \(alloc)")
                        .font(.vegaCaption.monospacedDigit())
                        .foregroundStyle(Color.vegaInkSub)
                }
            }

            // Review reasons
            if let reasons = tx.reviewReasons, !reasons.isEmpty {
                ForEach(reasons, id: \.self) { reason in
                    Text("• \(DocumentReviewReason.hebrew(reason))")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.warning)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
            }
        }
        .padding(12)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .strokeBorder(
                    tx.needsReview == true ? Color.warning.opacity(0.3) : Color.vegaBorder,
                    lineWidth: 1
                )
        )
    }

    private func transactionTypeBadge(tx: VatSessionTransactionDTO) -> some View {
        let isIncoming = tx.transactionType == "incoming"
        let label = isIncoming ? "הכנסה" : "הוצאה"
        let color: Color = isIncoming ? .income : .expense
        return Text(label)
            .font(.vegaCaption)
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    private func badge(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.vegaCaption)
            .foregroundStyle(color)
            .padding(.horizontal, 7)
            .padding(.vertical, 2)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }

    // MARK: - Recalculate Button

    private func recalculateButton(store: VATSessionStore) -> some View {
        Button {
            Task { await store.recalculate() }
        } label: {
            HStack(spacing: 8) {
                if store.isRecalculating {
                    ProgressView()
                        .progressViewStyle(.circular)
                        .scaleEffect(0.8)
                        .tint(Color.vegaSurface)
                } else {
                    Image(systemName: "arrow.clockwise")
                }
                Text(store.isRecalculating ? "מחשב..." : "חשב מחדש")
            }
            .font(.vegaHeadline)
            .foregroundStyle(Color.vegaSurface)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(store.isRecalculating ? Color.vegaGold.opacity(0.6) : Color.vegaGold)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .disabled(store.isRecalculating || store.isLoading)
    }

    // MARK: - Helpers

    private var loadingPlaceholder: some View {
        VStack(spacing: 16) {
            ProgressView()
                .progressViewStyle(.circular)
                .tint(Color.vegaGold)
            Text("טוען נתוני תקופה...")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
        }
        .frame(maxWidth: .infinity)
        .padding(40)
    }

    private func sessionMissingBanner(store: VATSessionStore) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 36))
                .foregroundStyle(Color.vegaGold)
            Text("חישוב ראשוני נדרש")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
            Text("טרם בוצע חישוב מע\"מ לתקופה זו. לחץ לחישוב ראשוני.")
                .font(.vegaBody)
                .foregroundStyle(Color.vegaInkSub)
                .multilineTextAlignment(.center)
            Button {
                Task { await store.recalculate() }
            } label: {
                if store.isRecalculating {
                    ProgressView()
                        .tint(.white)
                } else {
                    Text("חשב עכשיו")
                        .font(.vegaHeadline)
                        .foregroundStyle(.white)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(Color.vegaGold)
            .cornerRadius(12)
            .disabled(store.isRecalculating)
        }
        .frame(maxWidth: .infinity)
        .padding(24)
        .background(Color.vegaSurface)
        .cornerRadius(16)
    }

    private var emptyPeriodView: some View {
        VStack(spacing: 12) {
            Image(systemName: "doc.text.magnifyingglass")
                .font(.system(size: 40))
                .foregroundStyle(Color.vegaInkMuted)
            Text("אין נתונים לתקופה זו")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
            Text("לחץ על חשב מחדש לטעינת הנתונים")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
        }
        .frame(maxWidth: .infinity)
        .padding(40)
    }

    private func errorView(message: String, store: VATSessionStore) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.circle")
                .font(.system(size: 36))
                .foregroundStyle(Color.expense)
            Text("שגיאה בטעינת הנתונים")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)
            Text(message)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
                .multilineTextAlignment(.center)
            Button("נסה שוב") {
                Task { await store.load() }
            }
            .font(.vegaCaption)
            .foregroundStyle(Color.vegaGold)
        }
        .frame(maxWidth: .infinity)
        .padding(32)
    }

    private func lastUpdatedRow(session: VatSessionDTO) -> some View {
        HStack {
            Spacer()
            if let lastCalc = session.lastCalculatedAt {
                Text("עודכן: \(formattedLastCalc(lastCalc))")
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaInkMuted)
            }
        }
    }

    private func parseDateString(_ str: String) -> Date? {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = iso.date(from: str) { return d }
        iso.formatOptions = [.withInternetDateTime]
        if let d = iso.date(from: str) { return d }
        let fmt = DateFormatter()
        fmt.dateFormat = "yyyy-MM-dd"
        return fmt.date(from: str)
    }

    private func formattedLastCalc(_ isoString: String) -> String {
        guard let date = parseDateString(isoString) else { return isoString }
        return MoneyFormatter.shared.formatDate(date)
    }
}

#Preview {
    VATSessionView()
        .environment(AppEnvironment.preview)
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.light)
}

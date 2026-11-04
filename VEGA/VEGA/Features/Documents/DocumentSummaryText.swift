import Foundation

/// Builds natural-language Hebrew summaries for documents/transactions.
/// Amounts and dates are formatted via `MoneyFormatter` (Israeli locale, ILS).
enum DocumentSummary {

    /// One-line Hebrew sentence used as the transaction row subtitle.
    /// Example: "חשבונית מס על ₪234, כולל ₪36 מע״מ · 15 ביוני 2026".
    /// - Parameters:
    ///   - kind: "invoice" | "expense" | "scanJob".
    ///   - typeLabel: localized document-type label (e.g. "חשבונית מס", "קבלה").
    ///   - total: total amount incl. VAT.
    ///   - vat: VAT amount (omitted from the sentence when nil/zero).
    ///   - date: document date (falls back handled by caller).
    ///   - invoiceNumber: optional reference number to append when present.
    static func rowSubtitle(
        kind: String,
        typeLabel: String,
        total: Double?,
        vat: Double?,
        date: Date,
        invoiceNumber: String? = nil
    ) -> String {
        let formatter = MoneyFormatter.shared
        let dateText = formatter.formatDate(date)

        if kind == "scanJob" {
            return "מסמך בעיבוד · \(dateText)"
        }

        var sentence = typeLabel
        if let total {
            sentence += " על \(formatter.formatILS(total))"
            if let vat, vat > 0 {
                sentence += ", כולל \(formatter.formatILS(vat)) מע״מ"
            }
        }
        sentence += " · \(dateText)"

        if let invoiceNumber = invoiceNumber?.trimmingCharacters(in: .whitespacesAndNewlines),
           !invoiceNumber.isEmpty {
            sentence += " · אסמכתא \(invoiceNumber)"
        }
        return sentence
    }

    /// Natural-language Hebrew sentence for a VAT-session transaction row.
    /// Income → "הכנסה מ<ספק> על ₪X, כולל ₪Y מע״מ · date".
    /// Expense → "הוצאה ל<ספק> על ₪X, כולל ₪Y מע״מ · date".
    static func transactionSummary(
        isIncome: Bool,
        supplierName: String?,
        total: Double?,
        vat: Double?,
        date: Date?
    ) -> String {
        let formatter = MoneyFormatter.shared
        var sentence = isIncome ? "הכנסה" : "הוצאה"

        if let supplier = supplierName?.trimmingCharacters(in: .whitespacesAndNewlines),
           !supplier.isEmpty {
            sentence += isIncome ? " מ\(supplier)" : " ל\(supplier)"
        }
        if let total {
            sentence += " על \(formatter.formatILS(total))"
            if let vat, vat > 0 {
                sentence += ", כולל \(formatter.formatILS(vat)) מע״מ"
            }
        }
        if let date {
            sentence += " · \(formatter.formatDate(date))"
        }
        return sentence
    }

    /// One- or two-sentence Hebrew overview of a tax period, for the dashboard / VAT hub header.
    /// Example: "בתקופת מאי–יוני 2026: הכנסות ₪40,000, הוצאות ₪12,000. מע״מ לתשלום ₪5,040.
    ///           3 מסמכים ממתינים לבדיקה."
    static func periodSummary(
        periodLabel: String,
        income: Double,
        expenses: Double,
        netVat: Double,
        reviewCount: Int
    ) -> String {
        let f = MoneyFormatter.shared
        var sentence = "בתקופת \(periodLabel): הכנסות \(f.formatILS(income)), הוצאות \(f.formatILS(expenses))."

        if netVat < 0 {
            sentence += " זיכוי מע״מ \(f.formatILS(abs(netVat)))."
        } else {
            sentence += " מע״מ לתשלום \(f.formatILS(netVat))."
        }

        if reviewCount > 0 {
            sentence += " \(reviewCount) מסמכים ממתינים לבדיקה."
        }
        return sentence
    }
}

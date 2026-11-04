import Foundation

struct Classification {
    let isIncome: Bool
    let confidence: Double
    let reasoning: String
}

/// Rules-based document classifier for Hebrew/English invoices.
/// Replace `classify(ocrText:)` body with a CoreML `MLTextClassifier` prediction
/// once a trained model (`DocumentClassifier.mlmodel`) is available.
actor DocumentClassifier {

    // MARK: - Hebrew income keywords (חשבונית מס)
    private let incomeKeywords = [
        "חשבונית מס", "חשבונית מס/קבלה", "לכבוד", "לפקודת",
        "tax invoice", "invoice to"
    ]

    // MARK: - Hebrew expense keywords (קבלה / חשבונית עסקה)
    private let expenseKeywords = [
        "קבלה", "חשבונית עסקה", "receipt", "חשבון",
        "תשלום עבור", "סה\"כ לתשלום"
    ]

    func classify(ocrText: String) async -> Classification {
        let lower = ocrText.lowercased()

        var incomeScore = 0.0
        var expenseScore = 0.0

        for keyword in incomeKeywords {
            if lower.contains(keyword.lowercased()) { incomeScore += 1.0 }
        }
        for keyword in expenseKeywords {
            if lower.contains(keyword.lowercased()) { expenseScore += 1.0 }
        }

        let total = incomeScore + expenseScore
        if total == 0 {
            return Classification(isIncome: false, confidence: 0.4, reasoning: "No keywords found — defaulting to expense")
        }

        let isIncome = incomeScore >= expenseScore
        let confidence = max(incomeScore, expenseScore) / total
        let reasoning = isIncome ? "Income keywords matched: \(Int(incomeScore))" : "Expense keywords matched: \(Int(expenseScore))"
        return Classification(isIncome: isIncome, confidence: confidence, reasoning: reasoning)
    }
}

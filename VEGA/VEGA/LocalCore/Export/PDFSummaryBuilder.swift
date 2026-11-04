import Foundation

enum PDFSummaryBuilder {
    static func buildSummary(period: String, documents: [DocumentEntity]) -> Data {
        let income = documents.filter { $0.isIncome }.count
        let expenses = documents.filter { !$0.isIncome }.count
        let totalMinor = documents.reduce(Int64(0)) { $0 + $1.totalAmountMinor }
        let text = """
        VEGA Accountant Package
        Period: \(period)
        Income documents: \(income)
        Expense documents: \(expenses)
        Total ILS: \(Double(totalMinor) / 100)
        """
        return Data(text.utf8)
    }
}

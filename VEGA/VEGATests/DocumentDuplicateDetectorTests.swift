import Foundation
import Testing
@testable import VEGA

@Suite("DuplicateDetector")
struct DocumentDuplicateDetectorTests {
    @Test("Detects duplicate documents")
    func detectsDuplicates() {
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 5, day: 5))!
        let a = DocumentEntity(id: "a", isIncome: true, totalAmountMinor: 1000, supplierName: "A", issueDate: date)
        a.invoiceNumber = "1"
        let b = DocumentEntity(id: "b", isIncome: true, totalAmountMinor: 1000, supplierName: "A", issueDate: date)
        b.invoiceNumber = "1"

        #expect(DuplicateDetector.isDuplicate(a, b))
        #expect(DuplicateDetector.duplicateGroups(in: [a, b]).count == 1)
    }
}

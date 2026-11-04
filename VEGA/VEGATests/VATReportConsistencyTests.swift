import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("VAT report consistency")
@MainActor
struct VATReportConsistencyTests {
    @Test("Local session matches Form874 net VAT")
    func localSessionMatchesForm874() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 3, day: 1))!
        context.insert(DocumentEntity(isIncome: true, vatAmountMinor: 3_600, totalAmountMinor: 23_600, issueDate: date))
        context.insert(DocumentEntity(isIncome: false, vatAmountMinor: 1_800, totalAmountMinor: 11_800, category: "office", issueDate: date))
        try context.save()

        let session = LocalVATSessionBuilder.build(context: context, period: "2026-03/2026-04", businessType: .osekMorshe)
        let form = IsraeliVATEngine.computeForm874(
            sales: [.init(totalAmount: 236, vat: 36)],
            purchases: [.init(totalAmount: 118, vat: 18, category: "office")],
            businessType: .osekMorshe
        )

        #expect(session.netVatPayableIls == form.netVat)
    }
}

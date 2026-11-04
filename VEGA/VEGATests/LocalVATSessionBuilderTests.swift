import Foundation
import Testing
import SwiftData
@testable import VEGA

@Suite("LocalVATSessionBuilder")
@MainActor
struct LocalVATSessionBuilderTests {
    private func makeContainer() throws -> ModelContainer {
        let schema = Schema([DocumentEntity.self])
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        return try ModelContainer(for: schema, configurations: [config])
    }

    @Test("Sums income and expense VAT with deduction ratio")
    func vatTotals() throws {
        let container = try makeContainer()
        let context = container.mainContext
        let cal = Calendar.gregorian
        let issueDate = cal.date(from: DateComponents(year: 2026, month: 1, day: 10))!

        let income = DocumentEntity(id: "inc-1", isIncome: true, subtotalAmountMinor: 10_000, vatAmountMinor: 1_800, totalAmountMinor: 11_800)
        income.issueDate = issueDate
        income.supplierName = "Client A"

        let expense = DocumentEntity(id: "exp-1", isIncome: false, subtotalAmountMinor: 5_000, vatAmountMinor: 900, totalAmountMinor: 5_900)
        expense.issueDate = issueDate
        expense.category = "office"
        expense.supplierName = "Supplier B"

        context.insert(income)
        context.insert(expense)
        try context.save()

        let session = LocalVATSessionBuilder.build(
            context: context,
            period: "2026-01/2026-02",
            businessType: .osekMorshe
        )

        #expect(session.incomeTotalIls == 118.0)
        #expect(session.expenseTotalIls == 59.0)
        #expect(session.outputVatIls == 18.0)
        #expect(session.inputVatIls == 9.0)
        #expect(session.netVatPayableIls == 9.0)
    }

    @Test("Excludes soft-deleted documents")
    func excludesDeleted() throws {
        let container = try makeContainer()
        let context = container.mainContext
        let cal = Calendar.gregorian
        let issueDate = cal.date(from: DateComponents(year: 2026, month: 2, day: 1))!

        let deleted = DocumentEntity(id: "del-1", isIncome: true, totalAmountMinor: 10_000)
        deleted.issueDate = issueDate
        deleted.isDeleted = true
        context.insert(deleted)
        try context.save()

        let session = LocalVATSessionBuilder.build(
            context: context,
            period: "2026-01/2026-02",
            businessType: .osekMorshe
        )
        #expect(session.transactionCount == 0)
    }

    @Test("dateRange delegates to TaxPeriodResolver")
    func dateRangeDelegation() {
        let period = "2026-05/2026-06"
        let builderRange = LocalVATSessionBuilder.dateRange(for: period)
        let resolverRange = TaxPeriodResolver.dateRange(for: period)
        #expect(builderRange.start == resolverRange.start)
        #expect(builderRange.endExclusive == resolverRange.endExclusive)
        #expect(builderRange.endInclusive == resolverRange.endInclusive)
    }

    @Test("Builds local VAT totals")
    func buildsTotals() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 1, day: 12))!
        context.insert(DocumentEntity(isIncome: true, subtotalAmountMinor: 10_000, vatAmountMinor: 1_800, totalAmountMinor: 11_800, issueDate: date))
        context.insert(DocumentEntity(isIncome: false, subtotalAmountMinor: 5_000, vatAmountMinor: 900, totalAmountMinor: 5_900, category: "office", issueDate: date))
        try context.save()

        let session = LocalVATSessionBuilder.build(context: context, period: "2026-01/2026-02", businessType: .osekMorshe)

        #expect(session.transactionCount == 2)
        #expect(session.incomeTotalIls == 118)
        #expect(session.expenseTotalIls == 59)
        #expect(session.outputVatIls == 18)
        #expect(session.inputVatIls == 9)
        #expect(session.netVatPayableIls == 9)
    }
}

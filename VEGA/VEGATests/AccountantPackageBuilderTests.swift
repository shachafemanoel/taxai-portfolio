import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("AccountantPackageBuilder")
@MainActor
struct AccountantPackageBuilderTests {
    @Test("Builds completed local export job")
    func buildsPackage() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 1, day: 1))!
        context.insert(DocumentEntity(isIncome: true, totalAmountMinor: 1000, issueDate: date))
        try context.save()

        let job = try AccountantPackageBuilder.build(context: context, period: "2026-01/2026-02")

        #expect(job.status == "completed")
        #expect(job.approvedIncome == 1)
        #expect(job.totalApproved == 1)
    }
}

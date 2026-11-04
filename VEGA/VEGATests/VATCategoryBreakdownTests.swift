import Foundation
import Testing
@testable import VEGA

@Suite("VATCategoryBreakdown")
struct VATCategoryBreakdownTests {

    private func line(
        _ category: String?,
        vat: Double,
        gross: Double,
        exempt: Bool = false
    ) -> VATCategoryBreakdown.ExpenseLine {
        .init(category: category, inputVat: vat, gross: gross, vatExemptSupplier: exempt)
    }

    @Test("Office is fully deductible (100%)")
    func officeFullyDeductible() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("office", vat: 100, gross: 660)],
            outputVat: 0, businessType: .osekMorshe
        )
        let row = r.categories.first { $0.category == "office" }
        #expect(row?.deductibleVat == 100)
        #expect(row?.blockedVat == 0)
        #expect(row?.deductionRatio == 1.0)
    }

    @Test("Vehicle is two-thirds deductible")
    func vehicleTwoThirds() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("vehicle", vat: 90, gross: 590)],
            outputVat: 0, businessType: .osekMorshe
        )
        let row = r.categories.first { $0.category == "vehicle" }
        #expect(row?.deductibleVat == 60)   // 90 × ⅔
        #expect(row?.blockedVat == 30)
    }

    @Test("Meals are not deductible")
    func mealsBlocked() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("meals", vat: 50, gross: 350)],
            outputVat: 0, businessType: .osekMorshe
        )
        let row = r.categories.first { $0.category == "meals" }
        #expect(row?.deductibleVat == 0)
        #expect(row?.blockedVat == 50)
    }

    @Test("osek_patur blocks all input VAT")
    func osekPaturBlocksAll() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("office", vat: 100, gross: 660), line("software", vat: 40, gross: 240)],
            outputVat: 0, businessType: .osekPatur
        )
        #expect(r.totalDeductibleVat == 0)
        #expect(r.totalBlockedVat == 140)
    }

    @Test("VAT-exempt supplier blocks the line regardless of category")
    func exemptSupplierBlocks() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("office", vat: 100, gross: 660, exempt: true)],
            outputVat: 0, businessType: .osekMorshe
        )
        #expect(r.totalDeductibleVat == 0)
        #expect(r.totalBlockedVat == 100)
    }

    @Test("Unknown categories and nil fold into 'other' (fully deductible)")
    func unknownFoldsIntoOther() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("random_xyz", vat: 10, gross: 70), line(nil, vat: 20, gross: 120)],
            outputVat: 0, businessType: .osekMorshe
        )
        #expect(r.categories.count == 1)
        let other = r.categories.first { $0.category == "other" }
        #expect(other?.count == 2)
        #expect(other?.inputVat == 30)
        #expect(other?.deductibleVat == 30)
    }

    @Test("Totals and net VAT combine output and deductible input")
    func totalsAndNet() {
        let r = VATCategoryBreakdown.compute(
            expenses: [line("vehicle", vat: 90, gross: 590), line("meals", vat: 50, gross: 350)],
            outputVat: 200, businessType: .osekMorshe
        )
        #expect(r.totalInputVat == 140)
        #expect(r.totalDeductibleVat == 60)   // vehicle 60 + meals 0
        #expect(r.totalBlockedVat == 80)      // 30 + 50
        #expect(r.outputVat == 200)
        #expect(r.netVat == 140)              // 200 − 60
    }

    @Test("Categories are sorted by input VAT descending")
    func sortedByInputVat() {
        let r = VATCategoryBreakdown.compute(
            expenses: [
                line("meals", vat: 10, gross: 70),
                line("office", vat: 100, gross: 660),
                line("vehicle", vat: 50, gross: 330),
            ],
            outputVat: 0, businessType: .osekMorshe
        )
        #expect(r.categories.map(\.category) == ["office", "vehicle", "meals"])
    }

    @Test("Empty input yields an empty result")
    func emptyInput() {
        let r = VATCategoryBreakdown.compute(expenses: [], outputVat: 0, businessType: .osekMorshe)
        #expect(r.categories.isEmpty)
        #expect(r.totalInputVat == 0)
        #expect(r.netVat == 0)
    }
}

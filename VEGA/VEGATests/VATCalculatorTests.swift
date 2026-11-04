import Testing
@testable import VEGA

@Suite("VATCalculator")
struct VATCalculatorTests {
    let calc = VATCalculator()

    // MARK: - Output VAT

    @Test("18% output VAT on round amount")
    func outputVATRound() {
        #expect(calc.outputVAT(for: 1_000) == 180.0)
    }

    @Test("18% output VAT on fractional amount")
    func outputVATFractional() {
        let result = calc.outputVAT(for: 523.50)
        #expect(abs(result - 94.23) < 0.01)
    }

    @Test("Split total (VAT-inclusive) into net + VAT")
    func splitTotal() {
        let (net, vat) = calc.splitTotal(1_180)
        #expect(net == 1_000.0)
        #expect(vat == 180.0)
    }

    // MARK: - Input VAT deduction ratios

    @Test("Office: 100% deduction")
    func officeFullDeduction() {
        #expect(calc.deductionRatio(for: "office") == 1.0)
    }

    @Test("Professional: 100% deduction")
    func professionalFullDeduction() {
        #expect(calc.deductionRatio(for: "professional") == 1.0)
    }

    @Test("Vehicle: 66.67% deduction")
    func vehicleDeduction() {
        let ratio = calc.deductionRatio(for: "vehicle")
        #expect(abs(ratio - 2.0/3.0) < 0.001)
    }

    @Test("Car expense: deductible input amount")
    func carDeductibleAmount() {
        // ₪300 net purchase → 18% VAT = ₪54 → 66.67% of ₪54 = ₪36
        let result = calc.deductibleInput(amount: 300, category: "vehicle")
        #expect(abs(result - 36.0) < 0.01)
    }

    @Test("Telecom/communications: 100% deduction")
    func telecomFullDeduction() {
        #expect(calc.deductionRatio(for: "telecom") == 1.0)
    }

    @Test("Meals: 0% deduction (non-deductible per Israeli VAT law)")
    func mealsNoDeduction() {
        #expect(calc.deductionRatio(for: "meals") == 0.0)
    }

    @Test("Entertainment: 0% deduction")
    func entertainmentNoDeduction() {
        #expect(calc.deductionRatio(for: "entertainment") == 0.0)
    }

    // MARK: - Form 874

    @Test("Form 874 net VAT payable")
    func form874NetPayable() {
        let form = calc.computeForm874(
            incomes: [(amount: 10_000, vat: 1_800)],
            expenses: [(amount: 2_000, vat: 360, category: "office")]
        )
        #expect(form.field2 == 1_800)
        #expect(form.field16 == 360)
        #expect(form.field21 == 1_440)
    }

    @Test("Form 874 zero VAT when no transactions")
    func form874Empty() {
        let form = calc.computeForm874(incomes: [], expenses: [])
        #expect(form.field21 == 0)
    }

    @Test("Form 874 non-deductible meals contribute zero input VAT")
    func form874MealsNonDeductible() {
        // ₪600 meals expense → VAT = ₪108 → 0% deductible (meals are non-deductible)
        let form = calc.computeForm874(
            incomes: [(amount: 5_000, vat: 900)],
            expenses: [(amount: 600, vat: 108, category: "meals")]
        )
        #expect(form.field16 == 0.0)
        #expect(form.field21 == 900.0)
    }

    @Test("Form 874 respects custom VAT amount for mixed/exempt transactions")
    func form874CustomVATAmount() {
        // Mixed purchase: ₪1,000 net, but only ₪50 VAT recorded (some exempt items).
        // Category is "vehicle" (66.67% deduction).
        // ₪50 VAT * 2/3 = ₪33.33 deductible input VAT.
        let form = calc.computeForm874(
            incomes: [(amount: 5_000, vat: 900)],
            expenses: [(amount: 1_000, vat: 50.0, category: "vehicle")]
        )
        #expect(form.field16 == 33.33)
        #expect(form.field21 == 866.67)
    }
}

import Foundation
import SwiftData
import Testing
@testable import VEGA

@Suite("LocalDataRepairService")
@MainActor
struct LocalDataRepairServiceTests {
  private func makeContext() throws -> ModelContext {
    let schema = Schema([DocumentEntity.self])
    let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
    return try ModelContainer(for: schema, configurations: [config]).mainContext
  }

  /// Build a legacy document via initializer (not post-insert mutation) so SwiftData
  /// does not trap when reading or saving repaired values.
  private func legacyDocument(
    isIncome: Bool = false,
    issueDate: Date = .now,
    subtotalAmountMinor: Int64 = 0,
    vatAmountMinor: Int64 = 0,
    totalAmountMinor: Int64 = 0,
    fields: LegacyEmptyFields = .defaults
  ) -> DocumentEntity {
    let doc = DocumentEntity(
      isIncome: isIncome,
      subtotalAmountMinor: subtotalAmountMinor,
      vatAmountMinor: vatAmountMinor,
      totalAmountMinor: totalAmountMinor,
      currency: fields.contains(.currency) ? "" : "ILS",
      issueDate: issueDate,
      taxPeriod: fields.contains(.taxPeriod) ? "" : "2026-01/2026-02",
      validationStatus: fields.contains(.validationStatus) ? "" : "pending",
      syncState: fields.contains(.syncState) ? "" : "localOnly"
    )
    if fields.contains(.vatPeriod) {
      doc.vatPeriod = nil
    }
    return doc
  }

  private struct LegacyEmptyFields: OptionSet {
    let rawValue: Int
    static let taxPeriod = LegacyEmptyFields(rawValue: 1 << 0)
    static let currency = LegacyEmptyFields(rawValue: 1 << 1)
    static let syncState = LegacyEmptyFields(rawValue: 1 << 2)
    static let validationStatus = LegacyEmptyFields(rawValue: 1 << 3)
    static let vatPeriod = LegacyEmptyFields(rawValue: 1 << 4)
    static let defaults: LegacyEmptyFields = [.taxPeriod, .currency, .syncState]
  }

  @Test("Inspect empty in-memory store")
  func inspectEmptyStore() throws {
    let context = try makeContext()
    let report = try LocalDataRepairService.inspect(context: context)
    #expect(report.totalDocuments == 0)
  }

  @Test("Dry run does not mutate documents")
  func dryRunDoesNotMutate() throws {
    let context = try makeContext()
    let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 1, day: 15))!
    let doc = legacyDocument(issueDate: date)
    context.insert(doc)
    try context.save()

    let before = snapshot(doc)
    _ = try LocalDataRepairService.repair(context: context, mode: .dryRun)
    #expect(snapshot(doc) == before)
  }

  @Test("Apply repairs empty currency")
  func applyRepairsCurrency() throws {
    let context = try makeContext()
    let doc = legacyDocument(fields: .currency)
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.currency == "ILS")
  }

  @Test("Apply repairs tax and vat period from issue date")
  func applyRepairsPeriods() throws {
    let context = try makeContext()
    let date = Calendar.gregorian.date(from: DateComponents(year: 2026, month: 2, day: 10))!
    let doc = legacyDocument(issueDate: date, fields: [.taxPeriod, .vatPeriod])
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.taxPeriod == "2026-01/2026-02")
    #expect(doc.vatPeriod == "2026-01/2026-02")
  }

  @Test("Apply repairs zero total from subtotal and VAT")
  func applyRepairsZeroTotal() throws {
    let context = try makeContext()
    let doc = DocumentEntity(
      isIncome: false,
      subtotalAmountMinor: 10_000,
      vatAmountMinor: 1_800,
      totalAmountMinor: 0
    )
    doc.invoiceNumber = "INV-1"
    doc.supplierTaxId = "515151515"
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.totalAmountMinor == 11_800)
  }

  @Test("Total mismatch marks needs review without changing amounts")
  func mismatchMarksReviewOnly() throws {
    let context = try makeContext()
    let doc = DocumentEntity(
      isIncome: false,
      subtotalAmountMinor: 10_000,
      vatAmountMinor: 1_800,
      totalAmountMinor: 12_000
    )
    doc.invoiceNumber = "INV-2"
    doc.supplierTaxId = "515151515"
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.totalAmountMinor == 12_000)
    #expect(doc.needsReview == true)
  }

  @Test("Missing invoice number marks needs review")
  func missingInvoiceNumber() throws {
    let context = try makeContext()
    let doc = DocumentEntity(isIncome: false, totalAmountMinor: 5_900)
    doc.supplierTaxId = "515151515"
    doc.subtotalAmountMinor = 5_000
    doc.vatAmountMinor = 900
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.needsReview == true)
    #expect(
      DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw).contains("missing_invoice_number")
    )
  }

  @Test("Missing supplier tax id marks needs review")
  func missingSupplierTaxId() throws {
    let context = try makeContext()
    let doc = DocumentEntity(isIncome: false, totalAmountMinor: 5_900)
    doc.invoiceNumber = "INV-3"
    doc.subtotalAmountMinor = 5_000
    doc.vatAmountMinor = 900
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.needsReview == true)
    #expect(
      DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw).contains("missing_supplier_tax_id")
    )
  }

  @Test("Malformed review reasons are repaired")
  func malformedReviewReasonsRepaired() throws {
    let context = try makeContext()
    let doc = DocumentEntity(isIncome: false, totalAmountMinor: 100)
    doc.reviewReasonsRaw = "not-json"
    doc.invoiceNumber = "INV-4"
    doc.supplierTaxId = "515151515"
    context.insert(doc)
    try context.save()

    _ = try LocalDataRepairService.repair(context: context, mode: .apply)
    let reasons = DocumentReviewValidation.decodeReasons(doc.reviewReasonsRaw)
    #expect(reasons.contains("malformed_review_reasons_repaired"))
  }

  @Test("Deleted records are not modified")
  func deletedRecordsUntouched() throws {
    let context = try makeContext()
    let doc = legacyDocument(fields: [.taxPeriod, .currency])
    doc.isDeleted = true
    context.insert(doc)
    try context.save()

    let report = try LocalDataRepairService.repair(context: context, mode: .apply)
    #expect(doc.taxPeriod == "")
    #expect(doc.currency == "")
    #expect(report.deletedDocuments == 1)
    #expect(report.activeDocuments == 0)
  }

  @Test("Report counts are correct")
  func reportCounts() throws {
    let context = try makeContext()
    let active = legacyDocument(
      fields: [.taxPeriod, .currency, .syncState, .validationStatus]
    )

    let deleted = legacyDocument(isIncome: true, fields: [.taxPeriod, .currency])
    deleted.isDeleted = true

    context.insert(active)
    context.insert(deleted)
    try context.save()

    let report = try LocalDataRepairService.inspect(context: context)
    #expect(report.totalDocuments == 2)
    #expect(report.activeDocuments == 1)
    #expect(report.deletedDocuments == 1)
    #expect(report.missingCurrencyCount == 1)
    #expect(report.missingPeriodCount == 1)
    #expect(report.missingSyncStateCount == 1)
    #expect(report.missingValidationStatusCount == 1)
  }

  private func snapshot(_ doc: DocumentEntity) -> String {
    [
      doc.taxPeriod,
      doc.vatPeriod ?? "",
      doc.currency,
      doc.syncState,
      doc.validationStatus,
      String(doc.totalAmountMinor),
      doc.reviewReasonsRaw ?? "",
      doc.needsReview ? "1" : "0",
    ].joined(separator: "|")
  }
}

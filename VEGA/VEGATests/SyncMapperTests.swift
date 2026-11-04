import Foundation
import Testing
import SwiftData
@testable import VEGA

@Suite("SyncMapper")
struct SyncMapperTests {

    // MARK: - Helpers

    private func makeInvoiceDTO(
        id: String = "srv-1",
        senderName: String? = "Acme Corp",
        customerName: String? = nil,
        amount: Double = 1000,
        vat: Double? = nil,
        vatAmount: Double? = 170,
        totalAmount: Double? = 1170,
        withholdingTax: Double? = nil,
        date: String? = "2024-01-15T00:00:00Z",
        category: String? = "office",
        invoiceNumber: String? = "INV-001",
        currency: String? = "ILS",
        fileChecksum: String? = "abc123",
        documentType: String? = "tax_invoice",
        isDeleted: Bool? = false,
        vatPeriod: String? = "2024-01/2024-02"
    ) -> MobileSyncInvoiceDTO {
        MobileSyncInvoiceDTO(
            id: id, senderName: senderName, customerName: customerName,
            amount: amount, vat: vat, vatAmount: vatAmount, totalAmount: totalAmount,
            withholdingTax: withholdingTax, date: date, category: category,
            invoiceNumber: invoiceNumber, currency: currency, taxSessionId: nil,
            fileChecksum: fileChecksum, documentType: documentType,
            isDeleted: isDeleted, vatPeriod: vatPeriod
        )
    }

    private func makeExpenseDTO(
        id: String = "srv-2",
        vendorName: String? = "Office Supplies Ltd",
        description: String? = nil,
        amount: Double = 500,
        vat: Double? = nil,
        vatAmount: Double? = 85,
        totalAmount: Double? = 585,
        date: String? = "2024-02-01T12:00:00.000Z",
        category: String? = "office",
        currency: String? = "ILS",
        fileChecksum: String? = nil,
        documentType: String? = "receipt",
        isDeleted: Bool? = false,
        vatPeriod: String? = nil
    ) -> MobileSyncExpenseDTO {
        MobileSyncExpenseDTO(
            id: id, vendorName: vendorName, description: description,
            amount: amount, vat: vat, vatAmount: vatAmount, totalAmount: totalAmount,
            date: date, category: category, invoiceNumber: nil, currency: currency,
            taxSessionId: nil, fileChecksum: fileChecksum, documentType: documentType,
            isDeleted: isDeleted, vatPeriod: vatPeriod
        )
    }

    // MARK: - Invoice

    @Test("Invoice DTO → DocumentEntity: identity and classification")
    func invoiceIdentityAndClassification() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO())
        #expect(entity.isIncome == true)
        #expect(entity.backendDocumentId == "srv-1")
        #expect(entity.syncState == "synced")
        #expect(entity.isDeleted == false)
    }

    @Test("Invoice DTO → DocumentEntity: money fields convert to minor units")
    func invoiceMoneyMinorUnits() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(
            amount: 1000, vatAmount: 170, totalAmount: 1170
        ))
        #expect(entity.subtotalAmountMinor == 100_000)
        #expect(entity.vatAmountMinor == 17_000)
        #expect(entity.totalAmountMinor == 117_000)
    }

    @Test("Invoice DTO: vatAmount field takes priority over vat field")
    func invoiceVatAmountPriority() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(
            amount: 100, vat: 99, vatAmount: 18, totalAmount: 118
        ))
        #expect(entity.vatAmountMinor == 1_800)
    }

    @Test("Invoice DTO: totalAmount computed from subtotal+vat when nil")
    func invoiceTotalFallback() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(
            amount: 100, vatAmount: 18, totalAmount: nil
        ))
        #expect(entity.totalAmountMinor == 11_800)
    }

    @Test("Invoice DTO: metadata fields mapped correctly")
    func invoiceMetadata() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO())
        #expect(entity.supplierName == "Acme Corp")
        #expect(entity.invoiceNumber == "INV-001")
        #expect(entity.category == "office")
        #expect(entity.currency == "ILS")
        #expect(entity.checksum == "abc123")
        #expect(entity.documentType == "tax_invoice")
        #expect(entity.taxPeriod == "2024-01/2024-02")
    }

    @Test("Invoice DTO: remote review flags are preserved")
    func invoiceReviewFlagsMapped() {
        let dto = MobileSyncInvoiceDTO(
            id: "review-1", senderName: "Supplier", customerName: nil,
            amount: 100, vat: nil, vatAmount: 18, totalAmount: 118,
            withholdingTax: nil, date: nil, category: "office",
            invoiceNumber: "INV-R", currency: "ILS", taxSessionId: nil,
            fileChecksum: nil, documentType: nil,
            isDeleted: false, needsReview: true,
            reviewReasons: ["missing_supplier_tax_id"], validationNotes: "Missing supplier tax ID",
            vatPeriod: nil
        )

        let entity = SyncMapper.makeInvoiceEntity(from: dto)
        #expect(entity.needsReview == true)
        #expect(DocumentReviewValidation.decodeReasons(entity.reviewReasonsRaw).contains("missing_supplier_tax_id"))
    }

    @Test("Invoice DTO: falls back to customerName when senderName nil")
    func invoiceCustomerNameFallback() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(
            senderName: nil, customerName: "My Client"
        ))
        #expect(entity.supplierName == "My Client")
    }

    @Test("Invoice DTO: withholding tax mapped to minor units")
    func invoiceWithholdingTax() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(withholdingTax: 50))
        #expect(entity.withholdingTaxAmountMinor == 5_000)
    }

    @Test("Invoice DTO: ISO 8601 date with fractional seconds parsed correctly")
    func invoiceDateWithFractionalSeconds() throws {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(
            date: "2024-03-15T08:30:00.000Z"
        ))
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let comps = cal.dateComponents([.year, .month, .day], from: entity.issueDate)
        #expect(comps.year == 2024)
        #expect(comps.month == 3)
        #expect(comps.day == 15)
    }

    @Test("Invoice DTO: nil date leaves issueDate unchanged (init default)")
    func invoiceNilDateKeepsDefault() {
        let before = Date()
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(date: nil))
        #expect(entity.issueDate >= before)
    }

    @Test("Invoice DTO: nil currency defaults to ILS")
    func invoiceDefaultCurrency() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(currency: nil))
        #expect(entity.currency == "ILS")
    }

    // MARK: - Expense

    @Test("Expense DTO → DocumentEntity: isIncome is false")
    func expenseIsNotIncome() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO())
        #expect(entity.isIncome == false)
    }

    @Test("Expense DTO → DocumentEntity: money fields convert to minor units")
    func expenseMoneyMinorUnits() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO(
            amount: 500, vatAmount: 85, totalAmount: 585
        ))
        #expect(entity.subtotalAmountMinor == 50_000)
        #expect(entity.vatAmountMinor == 8_500)
        #expect(entity.totalAmountMinor == 58_500)
    }

    @Test("Expense DTO: falls back to description when vendorName nil")
    func expenseDescriptionFallback() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO(
            vendorName: nil, description: "Lunch meeting"
        ))
        #expect(entity.supplierName == "Lunch meeting")
    }

    @Test("Expense DTO: date with fractional seconds parsed correctly")
    func expenseDateParsed() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO(
            date: "2024-02-01T12:00:00.000Z"
        ))
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let comps = cal.dateComponents([.year, .month, .day], from: entity.issueDate)
        #expect(comps.year == 2024)
        #expect(comps.month == 2)
        #expect(comps.day == 1)
    }

    @Test("applyExpense clears stale local deletion when backend record is active")
    func applyExpenseClearsStaleDeletion() {
        let existing = DocumentEntity(isIncome: false, syncState: "synced")
        existing.isDeleted = true

        SyncMapper.applyExpense(makeExpenseDTO(isDeleted: false), to: existing)

        #expect(existing.isDeleted == false)
    }

    // MARK: - applyInvoice (update path)

    @Test("applyInvoice updates all mutable fields on an existing entity")
    func applyInvoiceUpdatesFields() {
        let existing = DocumentEntity(
            isIncome: true,
            subtotalAmountMinor: 0,
            syncState: "synced"
        )
        SyncMapper.applyInvoice(makeInvoiceDTO(
            id: "srv-99", senderName: "Updated Corp",
            amount: 200, vatAmount: 36, totalAmount: 236,
            date: "2024-03-01T00:00:00Z",
            category: "meals", invoiceNumber: "INV-99",
            currency: "USD", fileChecksum: "ck99",
            documentType: "receipt", vatPeriod: "2024-03/2024-04"
        ), to: existing)

        #expect(existing.backendDocumentId == "srv-99")
        #expect(existing.supplierName == "Updated Corp")
        #expect(existing.subtotalAmountMinor == 20_000)
        #expect(existing.vatAmountMinor == 3_600)
        #expect(existing.totalAmountMinor == 23_600)
        #expect(existing.currency == "USD")
        #expect(existing.category == "meals")
        #expect(existing.checksum == "ck99")
        #expect(existing.syncState == "synced")
        #expect(existing.taxPeriod == "2024-03/2024-04")
    }

    @Test("applyInvoice clears stale local deletion when backend record is active")
    func applyInvoiceClearsStaleDeletion() {
        let existing = DocumentEntity(isIncome: true, syncState: "synced")
        existing.isDeleted = true

        SyncMapper.applyInvoice(makeInvoiceDTO(isDeleted: false), to: existing)

        #expect(existing.isDeleted == false)
    }

    // MARK: - vatPeriod / reportingPeriod (SchemaV2 fields)

    @Test("Invoice DTO: vatPeriod mapped to entity.vatPeriod")
    func invoiceVatPeriodMapped() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO(vatPeriod: "2025-01/2025-02"))
        #expect(entity.vatPeriod == "2025-01/2025-02")
    }

    @Test("Invoice DTO: reportingPeriod defaults to bimonthly when nil")
    func invoiceReportingPeriodDefaultsBimonthly() {
        let entity = SyncMapper.makeInvoiceEntity(from: makeInvoiceDTO())
        #expect(entity.reportingPeriod == "bimonthly")
    }

    @Test("Invoice DTO: explicit reportingPeriod preserved")
    func invoiceReportingPeriodExplicit() {
        let dto = MobileSyncInvoiceDTO(
            id: "x", senderName: nil, customerName: nil,
            amount: 100, vat: nil, vatAmount: 18, totalAmount: 118,
            withholdingTax: nil, date: nil, category: nil,
            invoiceNumber: nil, currency: "ILS", taxSessionId: nil,
            fileChecksum: nil, documentType: nil,
            isDeleted: false, vatPeriod: nil, reportingPeriod: "monthly"
        )
        let entity = SyncMapper.makeInvoiceEntity(from: dto)
        #expect(entity.reportingPeriod == "monthly")
    }

    @Test("Expense DTO: vatPeriod mapped to entity.vatPeriod")
    func expenseVatPeriodMapped() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO(vatPeriod: "2025-03"))
        #expect(entity.vatPeriod == "2025-03")
    }

    @Test("Expense DTO: reportingPeriod defaults to bimonthly when nil")
    func expenseReportingPeriodDefaultsBimonthly() {
        let entity = SyncMapper.makeExpenseEntity(from: makeExpenseDTO(vatPeriod: nil))
        #expect(entity.reportingPeriod == "bimonthly")
    }

    @Test("Expense DTO: remote review flags are preserved")
    func expenseReviewFlagsMapped() {
        let dto = MobileSyncExpenseDTO(
            id: "review-exp", vendorName: "Vendor", description: nil,
            amount: 100, vat: nil, vatAmount: 18, totalAmount: 118,
            date: nil, category: "office", invoiceNumber: nil, currency: "ILS",
            taxSessionId: nil, fileChecksum: nil, documentType: nil,
            isDeleted: false, needsReview: true,
            reviewReasons: ["vat_total_mismatch"], validationNotes: "VAT mismatch",
            vatPeriod: nil
        )

        let entity = SyncMapper.makeExpenseEntity(from: dto)
        #expect(entity.needsReview == true)
        #expect(DocumentReviewValidation.decodeReasons(entity.reviewReasonsRaw).contains("vat_total_mismatch"))
    }

    // MARK: - parseDate helper

    @Test("parseDate: handles standard ISO 8601 without fractional seconds")
    func parseDateNoFractional() {
        let date = SyncMapper.parseDate("2024-06-01T10:00:00Z")
        #expect(date != nil)
    }

    @Test("parseDate: handles ISO 8601 with fractional seconds")
    func parseDateWithFractional() {
        let date = SyncMapper.parseDate("2024-06-01T10:00:00.000Z")
        #expect(date != nil)
    }

    @Test("parseDate: nil input returns nil")
    func parseDateNil() {
        #expect(SyncMapper.parseDate(nil) == nil)
    }

    @Test("parseDate: empty string returns nil")
    func parseDateEmpty() {
        #expect(SyncMapper.parseDate("") == nil)
    }

    @Test("Legacy document profile decodes without related files")
    func legacyProfileDecoding() throws {
        let json = #"{"id":"expense:legacy","needs_review":false,"review_reasons":[],"corrections":[],"audit_events":[],"capabilities":{}}"#
        let profile = try JSONDecoder().decode(MobileDocumentProfileDTO.self, from: Data(json.utf8))
        #expect(profile.relatedFiles.isEmpty)
        #expect(profile.fieldEvidence.isEmpty)
        #expect(profile.isExcluded == false)
    }

    @Test("Expanded document profile decodes files, evidence, and exclusion")
    func expandedProfileDecoding() throws {
        let json = #"{"id":"expense:e1","needs_review":false,"review_reasons":[],"corrections":[],"audit_events":[],"capabilities":{},"is_excluded":true,"exclusion_reason":"personal","related_files":[{"id":"f1","role":"tax_document","original_file_name":"invoice.pdf","mime_type":"application/pdf","size":120,"checksum":"abc","source":"gmail","processing_status":"stored","is_primary":true,"download_path":"/api/v1/documents/expense:e1/files/f1"}],"field_evidence":[{"field":"vat_amount","value":"16.81","file_id":"f1"}]}"#
        let profile = try JSONDecoder().decode(MobileDocumentProfileDTO.self, from: Data(json.utf8))
        #expect(profile.relatedFiles.count == 1)
        #expect(profile.fieldEvidence.first?.value == "16.81")
        #expect(profile.exclusionReason == "personal")
    }

    @Test("Sync mapper preserves exclusion state")
    func exclusionMapping() {
        let dto = MobileSyncInvoiceDTO(
            id: "excluded", senderName: "Private", customerName: nil,
            amount: 10, vat: 1.8, vatAmount: 1.8, totalAmount: 11.8,
            withholdingTax: nil, date: "2026-07-01T00:00:00Z", category: nil,
            invoiceNumber: nil, currency: "ILS", taxSessionId: nil,
            fileChecksum: nil, documentType: "tax_invoice", isDeleted: false,
            vatPeriod: nil, isExcluded: true, exclusionReason: "personal",
            exclusionNote: nil, excludedAt: "2026-07-13T10:00:00Z"
        )
        let entity = SyncMapper.makeInvoiceEntity(from: dto)
        #expect(entity.exclusionReason == "personal")
        #expect(entity.excludedAt != nil)
    }

    @Test("Legacy local attachment becomes one idempotent primary related file")
    @MainActor
    func legacyLocalAttachmentMigration() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let document = DocumentEntity(id: "legacy-local", isIncome: false)
        document.attachmentLocalPath = "Attachments/receipt.pdf"
        document.storagePath = "users/u/uploads/receipt.pdf"
        document.storageUrl = "https://example.test/receipt.pdf"
        document.sourceType = "files"
        context.insert(document)
        try context.save()

        ModelContainerFactory.migrateLegacyRelatedFiles(in: container)
        ModelContainerFactory.migrateLegacyRelatedFiles(in: container)

        let files = try context.fetch(FetchDescriptor<DocumentFileEntity>(
            predicate: #Predicate { $0.documentID == "legacy-local" }
        ))
        #expect(files.count == 1)
        #expect(files[0].id == "legacy-legacy-local")
        #expect(files[0].isPrimary)
        #expect(files[0].localPath == "Attachments/receipt.pdf")
        #expect(files[0].storagePath == "users/u/uploads/receipt.pdf")
    }

    @Test("Canonical related-file sync removes stale local metadata")
    @MainActor
    func relatedFilesSyncReconcilesCanonicalResponse() throws {
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        context.insert(DocumentFileEntity(
            id: "stale-file",
            documentID: "document-1",
            originalFileName: "old.pdf",
            mimeType: "application/pdf"
        ))
        try context.save()

        let canonical = MobileDocumentRelatedFileDTO(
            id: "current-file",
            role: "tax_document",
            originalFileName: "invoice.pdf",
            mimeType: "application/pdf",
            size: 42,
            checksum: "sha256",
            source: "gmail",
            storagePath: "users/u/invoice.pdf",
            storageUrl: nil,
            scanJobId: nil,
            driveFileId: nil,
            driveFileUrl: nil,
            gmailMessageId: "message-1",
            gmailThreadId: nil,
            gmailAttachmentId: "attachment-1",
            processingStatus: "stored",
            isPrimary: true,
            downloadPath: "/api/v1/documents/document-1/files/current-file"
        )

        SyncMapper.applyRelatedFiles([canonical], documentID: "document-1", context: context)
        try context.save()

        let files = try context.fetch(FetchDescriptor<DocumentFileEntity>(
            predicate: #Predicate { $0.documentID == "document-1" }
        ))
        #expect(files.map(\.id) == ["current-file"])
        #expect(files[0].isPrimary)
    }
}

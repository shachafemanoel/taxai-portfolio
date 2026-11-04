import Foundation
import SwiftData

/// Pure, stateless mapper from pull-v2 backend DTOs to SwiftData entities.
/// No I/O, no side effects — safe to call from any context and easy to unit-test.
enum SyncMapper {

    // MARK: - ISO 8601 Parsing

    nonisolated(unsafe) private static let isoFull: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    nonisolated(unsafe) private static let isoBasic: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func parseDate(_ str: String?) -> Date? {
        guard let str, !str.isEmpty else { return nil }
        return isoFull.date(from: str) ?? isoBasic.date(from: str)
    }

    // MARK: - Invoice

    /// Creates a new DocumentEntity from a remote invoice DTO.
    static func makeInvoiceEntity(from dto: MobileSyncInvoiceDTO) -> DocumentEntity {
        let entity = DocumentEntity(isIncome: true, syncState: "synced")
        applyInvoice(dto, to: entity)
        return entity
    }

    /// Overwrites mutable fields on an existing entity from a remote invoice DTO.
    /// Call only when the server revision wins — never call for pendingUpload records.
    static func applyInvoice(_ dto: MobileSyncInvoiceDTO, to entity: DocumentEntity) {
        entity.backendDocumentId = dto.id
        entity.isIncome = true
        entity.isDeleted = dto.isDeleted ?? false
        entity.supplierName = dto.senderName ?? dto.customerName
        entity.invoiceNumber = dto.invoiceNumber
        entity.category = dto.category
        entity.currency = dto.currency ?? "ILS"
        entity.documentType = dto.documentType
        entity.checksum = dto.fileChecksum
        let needsReview = dto.needsReview ?? false
        entity.needsReview = needsReview
        entity.reviewReasonsRaw = DocumentReviewValidation.encodeReasons(dto.reviewReasons ?? [])
        entity.validationStatus = needsReview ? "invalid" : "valid"
        entity.supplierTaxId = dto.supplierTaxId
        entity.customerTaxId = dto.customerTaxId
        entity.allocationNumber = dto.allocationNumber
        entity.vatExemptSupplier = dto.vatExemptSupplier
        entity.exclusionReason = dto.isExcluded == true ? dto.exclusionReason : nil
        entity.exclusionNote = dto.isExcluded == true ? dto.exclusionNote : nil
        entity.excludedAt = dto.isExcluded == true ? parseDate(dto.excludedAt) : nil

        let subtotal = dto.amount ?? 0
        let vat = dto.vatAmount ?? dto.vat ?? 0
        let total = dto.totalAmount ?? (subtotal + vat)
        entity.subtotalAmountMinor = Int64((subtotal * 100).rounded())
        entity.vatAmountMinor = Int64((vat * 100).rounded())
        entity.totalAmountMinor = Int64((total * 100).rounded())

        if let wh = dto.withholdingTax {
            entity.withholdingTaxAmountMinor = Int64((wh * 100).rounded())
        }

        if let date = parseDate(dto.date) {
            entity.issueDate = date
        }
        entity.taxPeriod = dto.vatPeriod ?? ""
        entity.vatPeriod = dto.vatPeriod
        entity.reportingPeriod = dto.reportingPeriod ?? "bimonthly"
        entity.syncState = "synced"
        entity.lastModifiedAt = .now
    }

    // MARK: - Expense

    /// Creates a new DocumentEntity from a remote expense DTO.
    static func makeExpenseEntity(from dto: MobileSyncExpenseDTO) -> DocumentEntity {
        let entity = DocumentEntity(isIncome: false, syncState: "synced")
        applyExpense(dto, to: entity)
        return entity
    }

    /// Overwrites mutable fields on an existing entity from a remote expense DTO.
    static func applyExpense(_ dto: MobileSyncExpenseDTO, to entity: DocumentEntity) {
        entity.backendDocumentId = dto.id
        entity.isIncome = false
        entity.isDeleted = dto.isDeleted ?? false
        entity.supplierName = dto.vendorName ?? dto.description
        entity.invoiceNumber = dto.invoiceNumber
        entity.category = dto.category
        entity.currency = dto.currency ?? "ILS"
        entity.documentType = dto.documentType
        entity.checksum = dto.fileChecksum
        let needsReview = dto.needsReview ?? false
        entity.needsReview = needsReview
        entity.reviewReasonsRaw = DocumentReviewValidation.encodeReasons(dto.reviewReasons ?? [])
        entity.validationStatus = needsReview ? "invalid" : "valid"
        entity.supplierTaxId = dto.supplierTaxId
        entity.customerTaxId = dto.customerTaxId
        entity.allocationNumber = dto.allocationNumber
        entity.vatExemptSupplier = dto.vatExemptSupplier
        entity.exclusionReason = dto.isExcluded == true ? dto.exclusionReason : nil
        entity.exclusionNote = dto.isExcluded == true ? dto.exclusionNote : nil
        entity.excludedAt = dto.isExcluded == true ? parseDate(dto.excludedAt) : nil

        let subtotal = dto.amount ?? 0
        let vat = dto.vatAmount ?? dto.vat ?? 0
        let total = dto.totalAmount ?? (subtotal + vat)
        entity.subtotalAmountMinor = Int64((subtotal * 100).rounded())
        entity.vatAmountMinor = Int64((vat * 100).rounded())
        entity.totalAmountMinor = Int64((total * 100).rounded())

        if let date = parseDate(dto.date) {
            entity.issueDate = date
        }
        entity.taxPeriod = dto.vatPeriod ?? ""
        entity.vatPeriod = dto.vatPeriod
        entity.reportingPeriod = dto.reportingPeriod ?? "bimonthly"
        entity.syncState = "synced"
        entity.lastModifiedAt = .now
    }

    static func applyRelatedFiles(_ files: [MobileDocumentRelatedFileDTO], documentID: String, context: ModelContext) {
        let existing = (try? context.fetch(
            FetchDescriptor<DocumentFileEntity>(predicate: #Predicate { $0.documentID == documentID })
        )) ?? []
        let incomingIDs = Set(files.map(\.id))
        for file in existing where !incomingIDs.contains(file.id) {
            context.delete(file)
        }

        for dto in files {
            let id = dto.id
            let descriptor = FetchDescriptor<DocumentFileEntity>(predicate: #Predicate { $0.id == id })
            let entity = (try? context.fetch(descriptor).first) ?? DocumentFileEntity(
                id: dto.id,
                documentID: documentID,
                role: dto.role,
                originalFileName: dto.originalFileName,
                mimeType: dto.mimeType,
                size: dto.size,
                checksum: dto.checksum,
                source: dto.source,
                isPrimary: dto.isPrimary
            )
            if entity.modelContext == nil { context.insert(entity) }
            entity.documentID = documentID
            entity.role = dto.role
            entity.originalFileName = dto.originalFileName
            entity.mimeType = dto.mimeType
            entity.size = dto.size
            entity.checksum = dto.checksum
            entity.source = dto.source
            entity.storagePath = dto.storagePath
            entity.storageUrl = dto.storageUrl
            entity.scanJobId = dto.scanJobId
            entity.driveFileId = dto.driveFileId
            entity.driveFileUrl = dto.driveFileUrl
            entity.gmailMessageId = dto.gmailMessageId
            entity.gmailThreadId = dto.gmailThreadId
            entity.gmailAttachmentId = dto.gmailAttachmentId
            entity.processingStatus = dto.processingStatus
            entity.isPrimary = dto.isPrimary
        }
    }
}

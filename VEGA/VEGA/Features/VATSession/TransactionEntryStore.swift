import Foundation
import SwiftData
import PhotosUI
import SwiftUI
import os
#if canImport(UIKit)
import UIKit
#endif

/// State and logic for the manual transaction entry sheet.
@Observable
@MainActor
final class TransactionEntryStore {

    // MARK: - Form fields

    var isIncome: Bool = true
    var counterpartyName: String = ""
    var subtotalText: String = ""
    var vatText: String = ""
    var documentType: String = "tax_invoice"
    var issueDate: Date = .now
    var invoiceNumber: String = ""
    var category: String = ""
    var allocationNumber: String = ""

    /// PhotosUI picker item → converted to Data on selection
    var selectedPhotoItem: PhotosPickerItem? {
        didSet { Task { await loadSelectedPhoto() } }
    }
    var attachedImageData: Data?
    var attachedFileName: String?

    // MARK: - Derived / display

    /// Parsed subtotal as Double, or nil if input is blank/invalid
    var subtotal: Double? {
        parseAmount(subtotalText)
    }

    /// Parsed VAT as Double, or nil if blank/invalid
    var vat: Double? {
        parseAmount(vatText)
    }

    /// If both subtotal and vat are present, total = subtotal + vat
    var total: Double? {
        guard let s = subtotal else { return nil }
        return s + (vat ?? 0)
    }

    /// Normalized formatted string for display (subtotal → char type)
    var normalizedSubtotal: String {
        subtotal.map { MoneyFormatter.shared.normalizeAmount($0) } ?? "₪0.00"
    }

    /// Normalized formatted string for VAT
    var normalizedVat: String {
        vat.map { MoneyFormatter.shared.normalizeAmount($0) } ?? "₪0.00"
    }

    /// Normalized formatted string for total
    var normalizedTotal: String {
        total.map { MoneyFormatter.shared.normalizeAmount($0) } ?? "₪0.00"
    }

    /// Quick-fill VAT at statutory rate: sets vatText from current subtotalText
    func autofillVat() {
        guard let s = subtotal, s > 0 else { return }
        let computed = (s * VATCalculator.vatRate * 100).rounded() / 100
        vatText = String(format: "%.2f", computed)
    }

    // MARK: - Save state

    var isSaving = false
    var saveError: String?
    var didSave = false

    // MARK: - Dependencies

    private let syncEngine: SyncEngine
    private let vatSessionStore: VATSessionStore
    private let context: ModelContext
    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "TransactionEntry")

    init(syncEngine: SyncEngine, vatSessionStore: VATSessionStore, context: ModelContext) {
        self.syncEngine = syncEngine
        self.vatSessionStore = vatSessionStore
        self.context = context
    }

    // MARK: - Validation

    var isValid: Bool {
        let name = counterpartyName.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, name.count >= 2 else { return false }
        guard let s = subtotal, s > 0, s < 10_000_000 else { return false }
        // Reject dates more than 1 day in the future (typos) or more than 10 years in the past
        let now = Date()
        guard issueDate <= now.addingTimeInterval(86_400),
              issueDate >= now.addingTimeInterval(-10 * 365 * 86_400) else { return false }
        return true
    }

    var validationError: String? {
        let name = counterpartyName.trimmingCharacters(in: .whitespaces)
        if name.isEmpty || name.count < 2 { return "שם הצד השני נדרש (לפחות 2 תווים)" }
        guard let s = subtotal else { return "יש להזין סכום" }
        if s <= 0 { return "הסכום חייב להיות גדול מ-0" }
        if s >= 10_000_000 { return "הסכום גדול מהמותר" }
        let now = Date()
        if issueDate > now.addingTimeInterval(86_400) { return "תאריך לא יכול להיות בעתיד" }
        if issueDate < now.addingTimeInterval(-10 * 365 * 86_400) { return "תאריך ישן מדי" }
        return nil
    }

    // MARK: - Save

    func save() async {
        guard isValid, !isSaving else { return }
        isSaving = true
        saveError = nil

        let entity = buildEntity()
        context.insert(entity)
        do {
            try context.save()
            logger.info("Transaction saved locally id=\(entity.id, privacy: .public) isIncome=\(entity.isIncome) subtotal=\(entity.subtotalAmountMinor)")
        } catch {
            saveError = "שגיאה בשמירה מקומית: \(error.localizedDescription)"
            isSaving = false
            return
        }

        // Background sync push
        do {
            try await syncEngine.sync(trigger: .manual)
            logger.info("Transaction synced to server id=\(entity.id, privacy: .public)")
        } catch {
            logger.warning("Sync after transaction entry failed (will retry): \(error.localizedDescription, privacy: .public)")
        }

        // Recalculate VAT session so the report reflects the new transaction
        await vatSessionStore.recalculate()

        isSaving = false
        didSave = true
    }

    // MARK: - Private

    private var currentPlatformSource: String {
        #if os(macOS)
        return "mac"
        #elseif canImport(UIKit)
        return UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "ios"
        #else
        return "ios"
        #endif
    }

    private func buildEntity() -> DocumentEntity {
        let subtotalMinor = Int64(((subtotal ?? 0) * 100).rounded())
        // Auto-compute VAT at the statutory rate when the user leaves the field blank.
        let effectiveVat = vat ?? (subtotal ?? 0) * VATCalculator.vatRate
        let vatMinor = Int64((effectiveVat * 100).rounded())
        let totalMinor = subtotalMinor + vatMinor

        let entity = DocumentEntity(
            isIncome: isIncome,
            subtotalAmountMinor: subtotalMinor,
            vatAmountMinor: vatMinor,
            totalAmountMinor: totalMinor,
            vatDeductionRatio: isIncome ? 1.0 : 1.0,
            currency: "ILS",
            category: category.isEmpty ? nil : category,
            supplierName: counterpartyName.trimmingCharacters(in: .whitespaces),
            issueDate: issueDate,
            taxPeriod: taxPeriod(for: issueDate),
            validationStatus: "valid",
            syncState: "pendingUpload"
        )
        entity.documentType = documentType
        entity.invoiceNumber = invoiceNumber.isEmpty ? nil : invoiceNumber
        entity.allocationNumber = allocationNumber.isEmpty ? nil : allocationNumber
        entity.sourceType = "manual"
        entity.vatPeriod = taxPeriod(for: issueDate)
        entity.platformSource = currentPlatformSource
        if let data = attachedImageData {
            entity.attachmentLocalPath = saveAttachmentToDisk(data)
        }
        return entity
    }

    private func saveAttachmentToDisk(_ data: Data) -> String? {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
        let attachmentsDir = docs.appendingPathComponent("Attachments", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: attachmentsDir, withIntermediateDirectories: true)
            let filename = "Attachments/attachment_\(UUID().uuidString).jpg"
            let url = docs.appendingPathComponent(filename)
            try data.write(to: url, options: .atomic)
            return filename
        } catch {
            logger.warning("Failed to save attachment to disk: \(error.localizedDescription, privacy: .public)")
            return nil
        }
    }

    private func parseAmount(_ text: String) -> Double? {
        let cleaned = text
            .replacingOccurrences(of: "₪", with: "")
            .replacingOccurrences(of: ",", with: "")
            .trimmingCharacters(in: .whitespaces)
        guard !cleaned.isEmpty, let value = Double(cleaned), value >= 0 else { return nil }
        return (value * 100).rounded() / 100
    }

    private func taxPeriod(for date: Date) -> String {
        let cal = Calendar(identifier: .gregorian)
        let month = cal.component(.month, from: date)
        let year = cal.component(.year, from: date)
        let startMonth = ((month - 1) / 2) * 2 + 1
        return String(format: "%04d-%02d/%04d-%02d", year, startMonth, year, startMonth + 1)
    }

    private func loadSelectedPhoto() async {
        guard let item = selectedPhotoItem else {
            attachedImageData = nil
            attachedFileName = nil
            return
        }
        do {
            if let data = try await item.loadTransferable(type: Data.self) {
                attachedImageData = data
                attachedFileName = "scan.jpg"
            }
        } catch {
            logger.warning("Failed to load photo: \(error.localizedDescription, privacy: .public)")
        }
    }
}

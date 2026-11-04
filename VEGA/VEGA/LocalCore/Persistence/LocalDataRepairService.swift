import Foundation
import SwiftData

enum RepairMode: Sendable {
  case dryRun
  case apply
}

struct LocalDataRepairDetail: Sendable {
  var documentId: String
  var issue: String
  var action: String
  var beforeValue: String?
  var afterValue: String?
  var severity: String
}

struct LocalDataRepairReport: Sendable {
  var totalDocuments: Int = 0
  var activeDocuments: Int = 0
  var deletedDocuments: Int = 0
  var repairedDocuments: Int = 0
  var markedNeedsReview: Int = 0
  var invalidMoneyCount: Int = 0
  var missingPeriodCount: Int = 0
  var missingCurrencyCount: Int = 0
  var missingValidationStatusCount: Int = 0
  var missingSyncStateCount: Int = 0
  var details: [LocalDataRepairDetail] = []
}

/// Deterministic repairs for legacy on-device SwiftData documents.
/// Does not run automatically — invoke explicitly via debug hooks or tests.
@MainActor
enum LocalDataRepairService {
  static func inspect(context: ModelContext) throws -> LocalDataRepairReport {
    try repair(context: context, mode: .dryRun)
  }

  @discardableResult
  static func repair(context: ModelContext, mode: RepairMode) throws -> LocalDataRepairReport {
    let documents: [DocumentEntity]
    do {
      let descriptor = FetchDescriptor<DocumentEntity>(
        predicate: #Predicate { _ in true }
      )
      documents = try context.fetch(descriptor)
    } catch {
      documents = []
    }
    var report = LocalDataRepairReport()
    report.totalDocuments = documents.count

    var documentsTouched = Set<String>()

    for doc in documents {
      if doc.isDeleted {
        report.deletedDocuments += 1
        continue
      }
      report.activeDocuments += 1

      let beforeSnapshot = snapshot(doc)
      let details = repairDocument(doc, mode: mode, report: &report)
      if !details.isEmpty {
        report.details.append(contentsOf: details)
        documentsTouched.insert(doc.id)
      }

      if mode == .apply, snapshot(doc) != beforeSnapshot {
        doc.lastModifiedAt = .now
      }
    }

    report.repairedDocuments = documentsTouched.count

    if mode == .apply {
      try context.save()
    }

    return report
  }

  // MARK: - Per-document repair

  private static func repairDocument(
    _ doc: DocumentEntity,
    mode: RepairMode,
    report: inout LocalDataRepairReport
  ) -> [LocalDataRepairDetail] {
    guard !doc.isDeleted else { return [] }

    var details: [LocalDataRepairDetail] = []
    let mutate = mode == .apply
    var pendingReviewReasons: [String] = []

    // Malformed review reasons (repair JSON only; preserve decodable reasons when possible)
    let (_, wasMalformed) = ReviewReasonsRepair.decodeTolerant(doc.reviewReasonsRaw)
    if wasMalformed {
      let before = doc.reviewReasonsRaw
      if mutate {
        doc.reviewReasonsRaw = ReviewReasonsRepair.merge(
          existing: doc.reviewReasonsRaw,
          adding: [],
          repairMalformed: true
        )
      }
      details.append(detail(
        doc,
        issue: "malformed_review_reasons",
        action: mutate ? "repaired_json" : "would_repair_json",
        before: before,
        after: mutate ? doc.reviewReasonsRaw : nil,
        severity: "repair"
      ))
    }

    // Period
    if doc.taxPeriod.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      report.missingPeriodCount += 1
      let resolved = TaxPeriodResolver.bimonthlyPeriod(for: doc.issueDate)
      let before = doc.taxPeriod
      if mutate { doc.taxPeriod = resolved }
      details.append(detail(
        doc,
        issue: "missing_tax_period",
        action: mutate ? "set_tax_period" : "would_set_tax_period",
        before: before,
        after: resolved,
        severity: "repair"
      ))
    }

    if doc.vatPeriod?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
      let resolved = doc.taxPeriod.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        ? TaxPeriodResolver.bimonthlyPeriod(for: doc.issueDate)
        : doc.taxPeriod
      let before = doc.vatPeriod
      if mutate { doc.vatPeriod = resolved }
      details.append(detail(
        doc,
        issue: "missing_vat_period",
        action: mutate ? "set_vat_period" : "would_set_vat_period",
        before: before,
        after: resolved,
        severity: "repair"
      ))
    }

    // Currency
    if doc.currency.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      report.missingCurrencyCount += 1
      let before = doc.currency
      if mutate { doc.currency = "ILS" }
      details.append(detail(
        doc,
        issue: "missing_currency",
        action: mutate ? "set_currency_ils" : "would_set_currency_ils",
        before: before,
        after: "ILS",
        severity: "repair"
      ))
    }

    // Sync state
    if doc.syncState.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      report.missingSyncStateCount += 1
      let before = doc.syncState
      if mutate { doc.syncState = "localOnly" }
      details.append(detail(
        doc,
        issue: "missing_sync_state",
        action: mutate ? "set_sync_local_only" : "would_set_sync_local_only",
        before: before,
        after: "localOnly",
        severity: "repair"
      ))
    }

    // Money: zero total from subtotal + VAT
    if doc.totalAmountMinor == 0,
       doc.subtotalAmountMinor > 0,
       doc.vatAmountMinor >= 0
    {
      let computed = doc.subtotalAmountMinor + doc.vatAmountMinor
      let before = String(doc.totalAmountMinor)
      if mutate { doc.totalAmountMinor = computed }
      details.append(detail(
        doc,
        issue: "zero_total_with_components",
        action: mutate ? "set_total_from_subtotal_vat" : "would_set_total_from_subtotal_vat",
        before: before,
        after: String(computed),
        severity: "repair"
      ))
    }

    // Money: mismatch — mark only, never change amounts
    let expectedTotal = doc.subtotalAmountMinor + doc.vatAmountMinor
    if doc.totalAmountMinor != 0, doc.totalAmountMinor != expectedTotal {
      report.invalidMoneyCount += 1
      pendingReviewReasons.append("vat_total_mismatch")
      details.append(detail(
        doc,
        issue: "vat_total_mismatch",
        action: "mark_needs_review",
        before: String(doc.totalAmountMinor),
        after: String(expectedTotal),
        severity: "warning"
      ))
    }

    // Zero total
    if doc.totalAmountMinor <= 0 {
      pendingReviewReasons.append("zero_total")
      details.append(detail(
        doc,
        issue: "zero_total",
        action: "mark_needs_review",
        before: String(doc.totalAmountMinor),
        after: nil,
        severity: "warning"
      ))
    }

    // Missing invoice number
    if doc.invoiceNumber?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
      pendingReviewReasons.append("missing_invoice_number")
      details.append(detail(
        doc,
        issue: "missing_invoice_number",
        action: "mark_needs_review",
        before: doc.invoiceNumber,
        after: nil,
        severity: "warning"
      ))
    }

    // Missing supplier tax id
    if doc.supplierTaxId?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
      pendingReviewReasons.append("missing_supplier_tax_id")
      details.append(detail(
        doc,
        issue: "missing_supplier_tax_id",
        action: "mark_needs_review",
        before: doc.supplierTaxId,
        after: nil,
        severity: "warning"
      ))
    }

    if !pendingReviewReasons.isEmpty {
      report.markedNeedsReview += 1
      let beforeReasons = doc.reviewReasonsRaw
      let beforeNeedsReview = doc.needsReview
      if mutate {
        doc.reviewReasonsRaw = ReviewReasonsRepair.merge(
          existing: doc.reviewReasonsRaw,
          adding: pendingReviewReasons,
          repairMalformed: false
        )
        doc.needsReview = true
      }
      details.append(detail(
        doc,
        issue: "review_flags",
        action: mutate ? "merge_review_reasons" : "would_merge_review_reasons",
        before: beforeReasons,
        after: mutate ? doc.reviewReasonsRaw : pendingReviewReasons.joined(separator: ","),
        severity: "warning"
      ))
      _ = beforeNeedsReview
    }

    // Validation status (after needsReview may have changed)
    if doc.validationStatus.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      report.missingValidationStatusCount += 1
      let resolved = doc.needsReview ? "pending" : "valid"
      let before = doc.validationStatus
      if mutate { doc.validationStatus = resolved }
      details.append(detail(
        doc,
        issue: "missing_validation_status",
        action: mutate ? "set_validation_status" : "would_set_validation_status",
        before: before,
        after: resolved,
        severity: "repair"
      ))
    }

    return details
  }

  // MARK: - Helpers

  private static func detail(
    _ doc: DocumentEntity,
    issue: String,
    action: String,
    before: String?,
    after: String?,
    severity: String
  ) -> LocalDataRepairDetail {
    LocalDataRepairDetail(
      documentId: doc.id,
      issue: issue,
      action: action,
      beforeValue: before,
      afterValue: after,
      severity: severity
    )
  }

  private static func snapshot(_ doc: DocumentEntity) -> String {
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

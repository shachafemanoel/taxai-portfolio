import Foundation
import os
import SwiftData

// MARK: - ExtractionDataActor
// Owns its own ModelContext on SwiftData's serial background executor.
// All SwiftData I/O lives here — DocumentExtractionQueue never touches mainContext.

@ModelActor
actor ExtractionDataActor {
    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "ExtractionData")

    struct JobSnapshot: Sendable {
        let pdfPath: String?
        let attempts: Int
    }

    /// Returns true if a new job was inserted, false if one already exists for this id.
    func enqueueIfNeeded(documentId: String, pdfPath: String?) throws -> Bool {
        let descriptor = FetchDescriptor<ExtractionJobEntity>(
            predicate: #Predicate { $0.id == documentId }
        )
        if (try modelContext.fetch(descriptor)).first != nil { return false }
        let job = ExtractionJobEntity(id: documentId, pdfDataPath: pdfPath)
        modelContext.insert(job)
        do {
            try modelContext.save()
        } catch {
            logger.error("Save failed for new job \(documentId): \(error)")
            throw error
        }
        return true
    }

    func fetchPendingJobIds() throws -> [String] {
        let descriptor = FetchDescriptor<ExtractionJobEntity>(
            predicate: #Predicate { $0.status == "pending" },
            sortBy: [SortDescriptor(\.createdAt)]
        )
        return try modelContext.fetch(descriptor).map(\.id)
    }

    /// Atomically marks the job "processing" and returns its PDF path + attempt count.
    /// Returns nil if the job is missing or not in "pending" state.
    func beginProcessing(id: String) throws -> JobSnapshot? {
        let descriptor = FetchDescriptor<ExtractionJobEntity>(
            predicate: #Predicate { $0.id == id }
        )
        guard let job = try modelContext.fetch(descriptor).first, job.status == "pending" else {
            return nil
        }
        job.status = "processing"
        job.attempts += 1
        job.lastAttemptAt = .now
        do {
            try modelContext.save()
        } catch {
            logger.error("Save failed marking job \(id) processing: \(error)")
            throw error
        }
        return JobSnapshot(pdfPath: job.pdfDataPath, attempts: job.attempts)
    }

    func markCompleted(id: String) { setStatus(id: id, status: "completed") }
    func markFailed(id: String)    { setStatus(id: id, status: "failed") }

    func markFailedOrRetriable(id: String, attempts: Int) {
        setStatus(id: id, status: attempts >= 3 ? "failed" : "pending")
    }

    func updateConfidence(id: String, confidence: Double) {
        let descriptor = FetchDescriptor<ExtractionJobEntity>(
            predicate: #Predicate { $0.id == id }
        )
        guard let job = (try? modelContext.fetch(descriptor))?.first else { return }
        job.confidence = confidence
        do {
            try modelContext.save()
        } catch {
            logger.error("Save failed updating confidence for \(id): \(error)")
        }
    }

    private func setStatus(id: String, status: String) {
        let descriptor = FetchDescriptor<ExtractionJobEntity>(
            predicate: #Predicate { $0.id == id }
        )
        guard let job = (try? modelContext.fetch(descriptor))?.first else { return }
        job.status = status
        do {
            try modelContext.save()
        } catch {
            logger.error("Save failed setting status '\(status)' for job \(id): \(error)")
        }
    }
}

// MARK: - DocumentExtractionQueue

/// Serial actor that processes documents pending Vision extraction.
/// Applies confidence gating: ≥0.85 on-device → patch directly; 0.50–0.85 → server Gemini;
/// <0.50 → mark needs_review (still save partial fields).
/// All SwiftData I/O is delegated to ExtractionDataActor (background @ModelActor context).
actor DocumentExtractionQueue {

    private let extractor: InvoiceFieldExtractor
    private let apiClient: APIClient
    private let taxSessionStore: TaxSessionStore
    private let dataActor: ExtractionDataActor

    private(set) var isProcessing = false
    private(set) var pendingCount: Int = 0

    private let logger = Logger(subsystem: "com.autoinvoice.vega", category: "ExtractionQueue")

    init(
        extractor: InvoiceFieldExtractor,
        apiClient: APIClient,
        container: ModelContainer,
        taxSessionStore: TaxSessionStore
    ) {
        self.extractor = extractor
        self.apiClient = apiClient
        self.taxSessionStore = taxSessionStore
        self.dataActor = ExtractionDataActor(modelContainer: container)
    }

    // MARK: - Public API

    /// Enqueue a document that arrived via Gmail import for later extraction.
    /// The PDF bytes are written to Application Support/extraction-queue/ for durability across restarts.
    func enqueue(documentId: String, pdfData: Data) async {
        let storage = ExtractionQueueStorage.shared
        let path: String
        do {
            let url = try await storage.store(data: pdfData, id: documentId)
            path = url.path
        } catch {
            logger.error("Failed to store PDF for \(documentId): \(error)")
            return
        }
        do {
            let inserted = try await dataActor.enqueueIfNeeded(documentId: documentId, pdfPath: path)
            guard inserted else { return }
        } catch {
            logger.error("Failed to enqueue \(documentId): \(error)")
            return
        }
        pendingCount += 1
        logger.info("Enqueued document \(documentId) for extraction")
    }

    /// Process all pending jobs serially. Called from BackgroundExtractionTask.
    func processAll() async {
        guard !isProcessing else { return }
        isProcessing = true
        defer { isProcessing = false }

        let jobIds: [String]
        do {
            jobIds = try await dataActor.fetchPendingJobIds()
        } catch {
            logger.error("Failed to fetch pending jobs: \(error)")
            return
        }
        pendingCount = jobIds.count
        // #region agent log
        DebugAgentLog.emit(
            hypothesisId: "B",
            location: "DocumentExtractionQueue.swift:processAll",
            message: "extraction queue processing",
            data: ["pendingJobs": String(jobIds.count)]
        )
        // #endregion
        logger.info("Processing \(jobIds.count) pending extraction jobs")

        for jobId in jobIds {
            await processJob(id: jobId)
        }
    }

    /// Process a single document immediately after it arrives from Gmail import.
    func processSingle(documentId: String) async {
        await processJob(id: documentId)
    }

    // MARK: - Private: Job Processing

    private func processJob(id jobId: String) async {
        let snapshot: ExtractionDataActor.JobSnapshot?
        do {
            snapshot = try await dataActor.beginProcessing(id: jobId)
        } catch {
            logger.error("Failed to begin processing \(jobId): \(error)")
            return
        }
        guard let snapshot else { return }

        // Load from durable storage; if missing, attempt one server re-download before giving up.
        var pdfData: Data? = await ExtractionQueueStorage.shared.load(id: jobId)
        if pdfData == nil {
            logger.warning("PDF missing locally for \(jobId); attempting server re-download")
            if let downloaded = try? await apiClient.downloadData(.mobileDocumentFile(documentId: jobId)) {
                pdfData = downloaded
                _ = try? await ExtractionQueueStorage.shared.store(data: downloaded, id: jobId)
            }
        }
        guard let pdfData else {
            logger.error("No PDF data for job \(jobId) after re-download attempt")
            await dataActor.markFailed(id: jobId)
            return
        }

        do {
            let fields = try await extractor.extract(from: pdfData)
            await dataActor.updateConfidence(id: jobId, confidence: fields.confidence)

            if fields.confidence >= 0.85 {
                try await patchDocument(id: jobId, fields: fields, status: "parsed")
                await dataActor.markCompleted(id: jobId)
                await ExtractionQueueStorage.shared.delete(id: jobId)
                logger.info("On-device extraction succeeded for \(jobId) (confidence=\(fields.confidence))")
            } else if fields.confidence >= 0.50 {
                try await escalateToServer(documentId: jobId)
                await dataActor.markCompleted(id: jobId)
                await ExtractionQueueStorage.shared.delete(id: jobId)
                logger.info("Escalated to server extraction for \(jobId) (confidence=\(fields.confidence))")
            } else {
                try await patchDocument(id: jobId, fields: fields, status: "needs_review")
                await dataActor.markCompleted(id: jobId)
                await ExtractionQueueStorage.shared.delete(id: jobId)
                logger.info("Low confidence extraction for \(jobId) — needs_review (confidence=\(fields.confidence))")
            }
        } catch {
            logger.error("Extraction failed for \(jobId): \(error.localizedDescription)")
            await dataActor.markFailedOrRetriable(id: jobId, attempts: snapshot.attempts)
            if snapshot.attempts >= 3 {
                await ExtractionQueueStorage.shared.delete(id: jobId)
            }
        }

        pendingCount = max(0, pendingCount - 1)
        await refreshTaxSummary()
    }

    // MARK: - Server Operations

    private func patchDocument(id: String, fields: ExtractedInvoiceFields, status: String) async throws {
        var update = DocumentUpdateRequest()
        update.documentType = fields.documentType == "unknown" ? nil : fields.documentType
        update.documentNumber = fields.documentNumber
        update.relatedDocumentNumber = fields.relatedDocumentNumber
        update.issuedAt = fields.issuedAt
        update.issuerName = fields.issuerName
        update.issuerTaxId = fields.issuerTaxId
        update.receiverName = fields.receiverName
        update.receiverTaxId = fields.receiverTaxId
        update.subtotal = fields.subtotal
        update.vatRate = fields.vatRate
        update.vatAmount = fields.vatAmount
        update.total = fields.total
        update.currency = fields.currency
        update.withholdingTaxRate = fields.withholdingTaxRate
        update.withholdingTaxAmount = fields.withholdingTaxAmount
        update.netPayment = fields.netPayment

        _ = try await apiClient.patch(
            APIEndpoint.updateDocument(id),
            body: update,
            responseType: OrganizerItemResponse<DocumentRecord>.self
        )
    }

    private func escalateToServer(documentId: String) async throws {
        let body = BatchExtractRequest(documentIds: [documentId])
        _ = try await apiClient.post(
            APIEndpoint.documentsBatchExtract,
            body: body,
            responseType: BatchExtractResponse.self
        )
    }

    // MARK: - Tax Summary Refresh

    private func refreshTaxSummary() async {
        let period = currentPeriod()
        do {
            let response = try await apiClient.get(
                APIEndpoint.listDocuments(period: period),
                responseType: OrganizerListResponse<DocumentRecord>.self
            )
            await MainActor.run {
                taxSessionStore.refreshOnDevice(docs: response.data, period: period)
            }
        } catch {
            logger.error("Failed to refresh tax summary: \(error.localizedDescription)")
        }
    }

    // MARK: - Helpers

    private func currentPeriod() -> String {
        let cal = Calendar.current
        let now = Date()
        let y = cal.component(.year, from: now)
        let m = cal.component(.month, from: now)
        return String(format: "%04d-%02d", y, m)
    }
}

// MARK: - DTOs

private struct BatchExtractRequest: Encodable, Sendable {
    let documentIds: [String]

    enum CodingKeys: String, CodingKey {
        case documentIds = "document_ids"
    }
}

private struct BatchExtractResponse: Codable, Sendable {
    let success: Bool
    let data: BatchExtractResult
}

private struct BatchExtractResult: Codable, Sendable {
    let processed: Int
    let failed: Int
}

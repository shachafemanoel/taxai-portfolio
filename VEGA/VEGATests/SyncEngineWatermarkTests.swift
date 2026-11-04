import Foundation
import SwiftData
import Testing
@testable import VEGA

private final class SyncWatermarkURLProtocol: URLProtocol {
    nonisolated(unsafe) static var requestURLs: [URL] = []
    nonisolated(unsafe) static var invoicePageCount = 0
    nonisolated(unsafe) static var failSecondInvoicePage = false

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        guard let url = request.url else {
            client?.urlProtocol(self, didFailWithError: APIError.invalidResponse)
            return
        }

        Self.requestURLs.append(url)

        let body = Self.body(for: url)
        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"]
        )!

        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}

    private static func body(for url: URL) -> String {
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let entity = components?.queryItems?.first(where: { $0.name == "entity" })?.value
        let cursor = components?.queryItems?.first(where: { $0.name == "cursor" })?.value

        switch entity {
        case "sessions":
            return page(entity: "sessions", pulledAt: "2026-07-08T10:00:00.000Z")
        case "deleted":
            return """
            {"success":true,"data":{"invoices":[],"expenses":[],"pulled_at":"2026-07-08T10:01:00.000Z"}}
            """
        case "invoices":
            invoicePageCount += 1
            if failSecondInvoicePage, cursor != nil {
                return #"{"success":false,"error":{"code":"TEST_FAILURE","message":"invoice page failed"}}"#
            }
            if cursor == nil {
                return page(entity: "invoices", pulledAt: "2026-07-08T10:02:00.000Z", nextCursor: "invoice-page-2", hasMore: true)
            }
            return page(entity: "invoices", pulledAt: "2026-07-08T10:02:00.000Z")
        case "expenses":
            return page(entity: "expenses", pulledAt: "2026-07-08T10:03:00.000Z")
        default:
            return #"{"success":true,"data":{}}"#
        }
    }

    private static func page(entity: String, pulledAt: String, nextCursor: String? = nil, hasMore: Bool = false) -> String {
        let cursorJSON = nextCursor.map { "\"\($0)\"" } ?? "null"
        return """
        {"success":true,"data":{"entity":"\(entity)","data":[],"next_cursor":\(cursorJSON),"has_more":\(hasMore),"total_count":0,"pulled_at":"\(pulledAt)"}}
        """
    }
}

@Suite("SyncEngine server pull watermarks")
@MainActor
struct SyncEngineWatermarkTests {
    @Test("sync persists backend pulled_at values instead of device completion time")
    func syncPersistsServerWatermarks() async throws {
        SyncWatermarkURLProtocol.requestURLs = []
        SyncWatermarkURLProtocol.invoicePageCount = 0
        SyncWatermarkURLProtocol.failSecondInvoicePage = false

        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let settings = AppSettingsEntity(lastSyncAt: Date(timeIntervalSince1970: 1_704_067_200))
        settings.lastInvoiceSyncAt = Date(timeIntervalSince1970: 1_704_067_200)
        settings.lastExpenseSyncAt = Date(timeIntervalSince1970: 1_704_067_200)
        settings.lastTombstoneSyncAt = Date(timeIntervalSince1970: 1_704_067_200)
        context.insert(settings)
        try context.save()

        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [SyncWatermarkURLProtocol.self]
        let session = URLSession(configuration: configuration)
        let client = APIClient(
            baseURL: URL(string: "https://example.invalid")!,
            tokenProvider: { _ in "test-token" },
            session: session
        )
        let engine = SyncEngine(apiClient: client, container: container)

        try await engine.sync(trigger: .background)

        let persisted = try #require(try context.fetch(FetchDescriptor<AppSettingsEntity>()).first)
        #expect(persisted.lastSyncAt == SyncEngine.serverPullDate(from: "2026-07-08T10:00:00.000Z"))
        #expect(persisted.lastTombstoneSyncAt == SyncEngine.serverPullDate(from: "2026-07-08T10:01:00.000Z"))
        #expect(persisted.lastInvoiceSyncAt == SyncEngine.serverPullDate(from: "2026-07-08T10:02:00.000Z"))
        #expect(persisted.lastExpenseSyncAt == SyncEngine.serverPullDate(from: "2026-07-08T10:03:00.000Z"))
        #expect(SyncWatermarkURLProtocol.invoicePageCount == 2)
    }

    @Test("failed pagination does not advance stored sync watermarks")
    func failedPaginationDoesNotAdvanceWatermarks() async throws {
        SyncWatermarkURLProtocol.requestURLs = []
        SyncWatermarkURLProtocol.invoicePageCount = 0
        SyncWatermarkURLProtocol.failSecondInvoicePage = true

        let seedDate = Date(timeIntervalSince1970: 1_704_067_200)
        let container = ModelContainerFactory.makeInMemoryContainer()
        let context = container.mainContext
        let settings = AppSettingsEntity(lastSyncAt: seedDate)
        settings.lastInvoiceSyncAt = seedDate
        settings.lastExpenseSyncAt = seedDate
        settings.lastTombstoneSyncAt = seedDate
        context.insert(settings)
        try context.save()

        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [SyncWatermarkURLProtocol.self]
        let session = URLSession(configuration: configuration)
        let client = APIClient(
            baseURL: URL(string: "https://example.invalid")!,
            tokenProvider: { _ in "test-token" },
            session: session
        )
        let engine = SyncEngine(apiClient: client, container: container)

        await #expect(throws: (any Error).self) {
            try await engine.sync(trigger: .background)
        }

        let persisted = try #require(try context.fetch(FetchDescriptor<AppSettingsEntity>()).first)
        #expect(persisted.lastSyncAt == seedDate)
        #expect(persisted.lastTombstoneSyncAt == seedDate)
        #expect(persisted.lastInvoiceSyncAt == seedDate)
        #expect(persisted.lastExpenseSyncAt == seedDate)
        #expect(SyncWatermarkURLProtocol.invoicePageCount == 2)
    }
}

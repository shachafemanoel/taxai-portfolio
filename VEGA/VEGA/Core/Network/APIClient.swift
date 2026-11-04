import Foundation
import os

private extension String {
    var utf8Data: Data { Data(utf8) }
}

typealias TokenProvider = @Sendable (_ forceRefresh: Bool) async throws -> String

/// URLSession-based API client. All network calls are async/await.
/// The token provider is called before every request; a 401 response triggers one forced refresh.
actor APIClient {
    private let baseURL: URL
    private let tokenProvider: TokenProvider
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    init(
        baseURL: URL = AppConfig.apiBaseURL,
        tokenProvider: @escaping TokenProvider,
        session: URLSession = APIClient.makeSession()
    ) {
        self.baseURL = baseURL
        self.tokenProvider = tokenProvider
        self.session = session

        // Mobile DTOs define explicit CodingKeys for snake_case wire fields.
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .iso8601
        self.decoder = dec

        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .iso8601
        self.encoder = enc
    }

    // MARK: - Generic Request

    func get<R: Decodable>(_ endpoint: APIEndpoint, responseType: R.Type) async throws -> R {
        try await execute(method: "GET", endpoint: endpoint, bodyData: nil, responseType: responseType)
    }

    func post<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        return try await execute(method: "POST", endpoint: endpoint, bodyData: data, responseType: responseType)
    }

    func put<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        return try await execute(method: "PUT", endpoint: endpoint, bodyData: data, responseType: responseType)
    }

    func patch<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        return try await execute(method: "PATCH", endpoint: endpoint, bodyData: data, responseType: responseType)
    }

    func delete(_ endpoint: APIEndpoint) async throws {
        _ = try await execute(method: "DELETE", endpoint: endpoint, bodyData: nil, responseType: EmptyResponse.self)
    }

    func deleteEnveloped<R: Decodable>(_ endpoint: APIEndpoint, responseType: R.Type) async throws -> R {
        let envelope = try await execute(method: "DELETE", endpoint: endpoint, bodyData: nil, responseType: ApiEnvelope<R>.self)
        guard envelope.success, let payload = envelope.data else {
            let message = envelope.error?.message ?? envelope.error?.code ?? "success=false"
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func deleteMobile<R: Decodable>(_ endpoint: APIEndpoint, responseType: R.Type) async throws -> R {
        let wrapper = try await execute(method: "DELETE", endpoint: endpoint, bodyData: nil, responseType: MobileWrapper<R>.self)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile envelope failed DELETE \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    /// Multipart upload — sends raw image data to the server.
    func uploadImage(_ imageData: Data, mimeType: String, endpoint: APIEndpoint) async throws -> ScanResponseDTO {
        let boundary = UUID().uuidString
        var multipart = Data()
        let crlf = "\r\n"
        multipart.append("--\(boundary)\(crlf)".utf8Data)
        multipart.append("Content-Disposition: form-data; name=\"file\"; filename=\"scan.jpg\"\(crlf)".utf8Data)
        multipart.append("Content-Type: \(mimeType)\(crlf)\(crlf)".utf8Data)
        multipart.append(imageData)
        multipart.append("\(crlf)--\(boundary)--\(crlf)".utf8Data)

        let requestURL = endpoint.url(base: baseURL)
        let data = try await performAuthenticatedRequest(method: "POST", endpoint: endpoint) { token in
            var request = URLRequest(url: requestURL)
            request.httpMethod = "POST"
            request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue("ios", forHTTPHeaderField: "X-Mobile-Client")
            request.httpBody = multipart
            return request
        }
        return try decoder.decode(ScanResponseDTO.self, from: data)
    }

    // MARK: - Enveloped API (response wrapped in ApiEnvelope<T> by withTaxContextEnvelope)

    func getEnveloped<R: Decodable>(_ endpoint: APIEndpoint, responseType: R.Type) async throws -> R {
        let envelope = try await execute(method: "GET", endpoint: endpoint, bodyData: nil, responseType: ApiEnvelope<R>.self)
        guard envelope.success, let payload = envelope.data else {
            let message = envelope.error?.message ?? envelope.error?.code ?? "success=false"
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func postEnveloped<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        let envelope = try await execute(method: "POST", endpoint: endpoint, bodyData: data, responseType: ApiEnvelope<R>.self)
        guard envelope.success, let payload = envelope.data else {
            let message = envelope.error?.message ?? envelope.error?.code ?? "success=false"
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func patchEnveloped<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        let envelope = try await execute(method: "PATCH", endpoint: endpoint, bodyData: data, responseType: ApiEnvelope<R>.self)
        guard envelope.success, let payload = envelope.data else {
            let message = envelope.error?.message ?? envelope.error?.code ?? "success=false"
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    // MARK: - Mobile API (response wrapped in { success, data })

    func getMobile<R: Decodable>(_ endpoint: APIEndpoint, responseType: R.Type) async throws -> R {
        let wrapper = try await execute(method: "GET", endpoint: endpoint, bodyData: nil, responseType: MobileWrapper<R>.self)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile envelope failed GET \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func postMobile<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        let wrapper = try await execute(method: "POST", endpoint: endpoint, bodyData: data, responseType: MobileWrapper<R>.self)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile envelope failed POST \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func putMobile<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        let wrapper = try await execute(method: "PUT", endpoint: endpoint, bodyData: data, responseType: MobileWrapper<R>.self)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile envelope failed PUT \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func patchMobile<B: Encodable, R: Decodable>(_ endpoint: APIEndpoint, body: B, responseType: R.Type) async throws -> R {
        let data = try encoder.encode(body)
        let wrapper = try await execute(method: "PATCH", endpoint: endpoint, bodyData: data, responseType: MobileWrapper<R>.self)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile envelope failed PATCH \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        return payload
    }

    func downloadData(_ endpoint: APIEndpoint) async throws -> Data {
        let requestURL = endpoint.url(base: baseURL)
        return try await performAuthenticatedRequest(method: "GET", endpoint: endpoint) { token in
            var request = URLRequest(url: requestURL)
            request.httpMethod = "GET"
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue("ios", forHTTPHeaderField: "X-Mobile-Client")
            return request
        }
    }

    /// Multipart upload to a mobile endpoint that wraps its response in { success, data }.
    /// `mimeType` defaults to `image/jpeg`; pass `application/pdf` for scanned PDFs.
    func uploadMobileDocument(
        _ fileData: Data,
        fields: [String: String],
        endpoint: APIEndpoint,
        mimeType: String = "image/jpeg",
        filename: String? = nil
    ) async throws -> MobileDocumentStartResponse {
        let boundary = UUID().uuidString
        let resolvedFilename = filename ?? (mimeType == "application/pdf" ? "scan.pdf" : "scan.jpg")

        var body = Data()
        let crlf = "\r\n"
        for (key, value) in fields {
            body.append("--\(boundary)\(crlf)".utf8Data)
            body.append("Content-Disposition: form-data; name=\"\(key)\"\(crlf)\(crlf)".utf8Data)
            body.append("\(value)\(crlf)".utf8Data)
        }
        body.append("--\(boundary)\(crlf)".utf8Data)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(resolvedFilename)\"\(crlf)".utf8Data)
        body.append("Content-Type: \(mimeType)\(crlf)\(crlf)".utf8Data)
        body.append(fileData)
        body.append("\(crlf)--\(boundary)--\(crlf)".utf8Data)

        let requestURL = endpoint.url(base: baseURL)
        let data = try await performAuthenticatedRequest(method: "POST", endpoint: endpoint) { token in
            var request = URLRequest(url: requestURL)
            request.httpMethod = "POST"
            request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue("ios", forHTTPHeaderField: "X-Mobile-Client")
            request.httpBody = body
            return request
        }
        let wrapper = try decoder.decode(MobileWrapper<MobileDocumentStartResponse>.self, from: data)
        guard wrapper.success, let payload = wrapper.data else {
            let message = wrapper.message ?? wrapper.error?.displayMessage ?? "success=false"
            Logger.network.warning("Mobile upload envelope failed \(endpoint.path, privacy: .public): \(message, privacy: .public)")
            throw APIError.mobileEnvelopeFailure(message: message)
        }
        Logger.network.info("Mobile upload started \(endpoint.path, privacy: .public) documentId=\(payload.documentId, privacy: .public)")
        return payload
    }

    // MARK: - Private

    private func performAuthenticatedRequest(
        method: String,
        endpoint: APIEndpoint,
        isRetry: Bool = false,
        requestID: String = UUID().uuidString,
        startedAt: Date = Date(),
        makeRequest: @escaping (String) -> URLRequest
    ) async throws -> Data {
        let token = try await tokenProvider(isRetry)
        var request = makeRequest(token)
        request.setValue(requestID, forHTTPHeaderField: "X-VEGA-Request-ID")
        let (data, response) = try await session.data(for: request)

        if let http = response as? HTTPURLResponse {
            let durationMs = Date().timeIntervalSince(startedAt) * 1000
            Logger.network.debug("[\(requestID, privacy: .public)] \(method, privacy: .public) \(endpoint.path, privacy: .public) status=\(http.statusCode) durationMs=\(durationMs)")
            if http.statusCode == 401, !isRetry {
                Logger.network.warning("[\(requestID, privacy: .public)] \(method, privacy: .public) \(endpoint.path, privacy: .public) returned 401; retrying with fresh token")
                return try await performAuthenticatedRequest(
                    method: method,
                    endpoint: endpoint,
                    isRetry: true,
                    requestID: requestID,
                    startedAt: startedAt,
                    makeRequest: makeRequest
                )
            }
        }

        try validate(response: response, data: data)
        return data
    }

    private func execute<R: Decodable>(
        method: String,
        endpoint: APIEndpoint,
        bodyData: Data?,
        responseType: R.Type,
        isRetry: Bool = false,
        requestID: String = UUID().uuidString,
        startedAt: Date = Date()
    ) async throws -> R {
        let token = try await tokenProvider(isRetry)
        var request = URLRequest(url: endpoint.url(base: baseURL))
        request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("ios", forHTTPHeaderField: "X-Mobile-Client")
        request.setValue(requestID, forHTTPHeaderField: "X-VEGA-Request-ID")
        request.httpBody = bodyData

        let (data, response) = try await session.data(for: request)

        if let http = response as? HTTPURLResponse {
            let durationMs = Date().timeIntervalSince(startedAt) * 1000
            Logger.network.debug("[\(requestID, privacy: .public)] \(method, privacy: .public) \(endpoint.path, privacy: .public) status=\(http.statusCode) durationMs=\(durationMs)")
        }

        if let http = response as? HTTPURLResponse, http.statusCode == 401, !isRetry {
            Logger.network.warning("[\(requestID, privacy: .public)] \(method, privacy: .public) \(endpoint.path, privacy: .public) returned 401; retrying with fresh token")
            return try await execute(
                method: method,
                endpoint: endpoint,
                bodyData: bodyData,
                responseType: responseType,
                isRetry: true,
                requestID: requestID,
                startedAt: startedAt
            )
        }

        try validate(response: response, data: data)

        if R.self == EmptyResponse.self, let result = EmptyResponse() as Any as? R {
            return result
        }
        do {
            return try decoder.decode(responseType, from: data)
        } catch {
            let bodyPreview = String(data: data.prefix(500), encoding: .utf8) ?? "<binary>"
            Logger.network.error("[\(requestID, privacy: .public)] decode failed \(method, privacy: .public) \(endpoint.path, privacy: .public): \(error.localizedDescription, privacy: .public)")
            Logger.network.debug("[\(requestID, privacy: .public)] response body: \(bodyPreview, privacy: .private)")
            throw APIError.decodeFailed(endpoint: endpoint.path, underlying: error)
        }
    }

    private func validate(response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            // Try to surface the mobile envelope error message for better diagnostics.
            if let env = try? JSONDecoder().decode(MobileErrorEnvelope.self, from: data),
               let message = env.message ?? env.error?.displayMessage {
                throw APIError.httpError(statusCode: http.statusCode, message: message)
            }
            let rawBody = String(data: data, encoding: .utf8) ?? ""
            // HTML error pages (e.g. gateway 503) must not be shown raw to users.
            let isHTML = rawBody.hasPrefix("<") || rawBody.lowercased().contains("<html")
            let message = isHTML
                ? HTTPURLResponse.localizedString(forStatusCode: http.statusCode)
                : (rawBody.isEmpty ? "Unknown error" : rawBody)
            throw APIError.httpError(statusCode: http.statusCode, message: message)
        }
    }

    // MARK: - Session Factory

    private static func makeSession() -> URLSession {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 120
        config.waitsForConnectivity = true
        return URLSession(configuration: config)
    }

    // MARK: - Preview

    static var preview: APIClient {
        APIClient(tokenProvider: { _ in "preview-token" })
    }
}

// MARK: - Errors

enum APIError: LocalizedError {
    case invalidResponse
    case httpError(statusCode: Int, message: String)
    case mobileEnvelopeFailure(message: String)
    case decodeFailed(endpoint: String, underlying: Error)

    var errorDescription: String? {
        switch self {
        case .invalidResponse: "Invalid server response"
        case .httpError(let code, let msg): "Server error \(code): \(msg)"
        case .mobileEnvelopeFailure(let msg): "Mobile API error: \(msg)"
        case .decodeFailed(let endpoint, let underlying): "Decode failed at \(endpoint): \(underlying)"
        }
    }
}

private struct EmptyResponse: Codable {
    init() {}
}

private struct MobileWrapper<T: Decodable>: Decodable {
    let success: Bool
    let data: T?
    let error: MobileAPIErrorPayload?
    let message: String?
}

struct MobileAPIErrorPayload: Decodable, Sendable {
    let code: String?
    let message: String?

    enum CodingKeys: String, CodingKey {
        case code
        case message
    }

    var displayMessage: String {
        message ?? code ?? "success=false"
    }

    init(from decoder: Decoder) throws {
        if let text = try? decoder.singleValueContainer().decode(String.self) {
            self.code = nil
            self.message = text
            return
        }

        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.code = try container.decodeIfPresent(String.self, forKey: .code)
        self.message = try container.decodeIfPresent(String.self, forKey: .message)
    }
}

/// Minimal envelope used to extract error details from non-2xx mobile responses.
struct MobileErrorEnvelope: Decodable {
    let success: Bool?
    let error: MobileAPIErrorPayload?
    let message: String?
}

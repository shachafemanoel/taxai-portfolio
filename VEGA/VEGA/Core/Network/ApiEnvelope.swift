import Foundation

/// Mirrors the backend `ApiEnvelope<T>` shape returned by `withTaxContextEnvelope`.
/// Shape: `{ "success": bool, "data": T | null, "error": { code, message } | null, "meta": { ... } }`
struct ApiEnvelope<T: Decodable>: Decodable {
    let success: Bool
    let data: T?
    let error: EnvelopeError?

    struct EnvelopeError: Decodable {
        let code: String
        let message: String
    }
}

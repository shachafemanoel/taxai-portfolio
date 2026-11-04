import AuthenticationServices
import CryptoKit
import Foundation
import UIKit

struct GoogleTokens {
    let idToken: String
    let accessToken: String
}

enum GoogleWebAuth {
    private static let clientID = "803509822194-01p4q9du3kc835594tquldvrm6gs6pt7.apps.googleusercontent.com"
    private static let redirectURI = "com.googleusercontent.apps.803509822194-01p4q9du3kc835594tquldvrm6gs6pt7:/oauthredirect"
    private static let callbackScheme = "com.googleusercontent.apps.803509822194-01p4q9du3kc835594tquldvrm6gs6pt7"

    /// Dedicated session for OAuth token exchange — avoids `URLSession.shared` singleton
    /// and applies consistent timeout + connectivity settings.
    static let tokenExchangeSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60
        config.waitsForConnectivity = true
        return URLSession(configuration: config)
    }()

    @MainActor
    static func signIn(session: URLSession = tokenExchangeSession) async throws -> GoogleTokens {
        let verifier = codeVerifier()
        let challenge = codeChallenge(for: verifier)
        let authURL = buildAuthURL(challenge: challenge)
        let callbackURL = try await openBrowserSession(url: authURL)
        let code = try extractCode(from: callbackURL)
        return try await exchangeCode(code, verifier: verifier, session: session)
    }

    // MARK: - PKCE

    private static func codeVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        if status != errSecSuccess {
            // Fallback to Swift randoms if SecRandom fails
            for i in 0..<bytes.count { bytes[i] = UInt8.random(in: .min ... .max) }
        }
        return Data(bytes).base64URLEncoded()
    }

    private static func codeChallenge(for verifier: String) -> String {
        Data(SHA256.hash(data: Data(verifier.utf8))).base64URLEncoded()
    }

    // MARK: - Auth URL

    private static func buildAuthURL(challenge: String) -> URL {
        var comps = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        comps.queryItems = [
            .init(name: "client_id",            value: clientID),
            .init(name: "redirect_uri",          value: redirectURI),
            .init(name: "response_type",         value: "code"),
            .init(name: "scope",                 value: "email profile openid"),
            .init(name: "code_challenge",        value: challenge),
            .init(name: "code_challenge_method", value: "S256"),
            .init(name: "prompt",                value: "select_account"),
        ]
        return comps.url!
    }

    // MARK: - Browser Session

    @MainActor
    private static func openBrowserSession(url: URL) async throws -> URL {
        let anchor = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)

        // `ctx` and `session` are captured by the completion closure, keeping them alive
        // until the callback fires — no associated-object retain trick needed.
        let ctx = WindowAnchor(window: anchor)
        return try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: callbackScheme
            ) { [ctx] result, error in
                _ = ctx  // explicit capture to satisfy the compiler
                if let error { continuation.resume(throwing: error) }
                else if let result { continuation.resume(returning: result) }
            }
            session.presentationContextProvider = ctx
            session.prefersEphemeralWebBrowserSession = false
            session.start()
        }
    }

    private static func extractCode(from url: URL) throws -> String {
        guard
            let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
            let code = comps.queryItems?.first(where: { $0.name == "code" })?.value
        else { throw GoogleWebAuthError.missingCode }
        return code
    }

    // MARK: - Token Exchange

    private static func exchangeCode(_ code: String, verifier: String, session: URLSession) async throws -> GoogleTokens {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")

        let params: [String: String] = [
            "code":          code,
            "client_id":     clientID,
            "redirect_uri":  redirectURI,
            "code_verifier": verifier,
            "grant_type":    "authorization_code",
        ]
        request.httpBody = Data(
            params.map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed)!)" }
                  .joined(separator: "&")
                  .utf8
        )

        let (data, response) = try await session.data(for: request)
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            let body = String(data: data.prefix(500), encoding: .utf8) ?? "<binary>"
            throw GoogleWebAuthError.tokenExchangeFailed(statusCode: http.statusCode, body: body)
        }
        let tokenResponse = try JSONDecoder().decode(TokenResponse.self, from: data)
        guard let idToken = tokenResponse.id_token else { throw GoogleWebAuthError.missingIDToken }
        return GoogleTokens(idToken: idToken, accessToken: tokenResponse.access_token)
    }

    // MARK: - Private Types

    private struct TokenResponse: Decodable {
        let access_token: String
        let id_token: String?
    }

    private final class WindowAnchor: NSObject, ASWebAuthenticationPresentationContextProviding {
        private weak var window: UIWindow?
        init(window: UIWindow?) { self.window = window }
        func presentationAnchor(for _: ASWebAuthenticationSession) -> ASPresentationAnchor {
            if #available(iOS 26.0, *) {
                if let scene = window?.windowScene {
                    return ASPresentationAnchor(windowScene: scene)
                }
                if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                    return ASPresentationAnchor(windowScene: scene)
                }
                preconditionFailure("No window scene available for ASWebAuthenticationSession presentation.")
            } else {
                // On older iOS, ASPresentationAnchor is effectively a UIWindow
                if let window {
                    return window
                }
                // Create a throwaway window as a fallback
                return UIWindow(frame: .zero)
            }
        }
    }
}

enum GoogleWebAuthError: LocalizedError {
    case missingCode
    case missingIDToken
    case tokenExchangeFailed(statusCode: Int, body: String)

    var errorDescription: String? {
        switch self {
        case .missingCode:    "Google sign-in did not return an authorization code."
        case .missingIDToken: "Google token exchange did not return an ID token."
        case .tokenExchangeFailed(let code, _): "Google token exchange failed with status \(code)."
        }
    }
}

private extension Data {
    func base64URLEncoded() -> String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

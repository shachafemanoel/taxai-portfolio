import FirebaseAuth
import Foundation
import os
import SwiftUI

/// Source of truth for authentication state.
/// All API calls read the current Firebase ID token from here.
@Observable
@MainActor
final class AuthStore {
    private(set) var userId: String?
    private(set) var userEmail: String?
    private(set) var displayName: String?
    private(set) var isSignedIn: Bool = false
    private(set) var isRestoring: Bool = true

    private var authStateHandle: AuthStateDidChangeListenerHandle?

    init() {
        Logger.auth.info("AuthStore init")
        startObservingAuthState()
    }

    // MARK: - Auth State

    private func startObservingAuthState() {
        authStateHandle = Auth.auth().addStateDidChangeListener { [weak self] _, user in
            Task { @MainActor [weak self] in
                guard let self else { return }
                let wasSignedIn = self.isSignedIn
                self.userId = user?.uid
                self.userEmail = user?.email
                self.displayName = user?.displayName
                self.isSignedIn = user != nil
                self.isRestoring = false
                if user != nil && !wasSignedIn {
                    Logger.auth.info("Auth state: signed IN uid=\(user!.uid, privacy: .public) email=\(user?.email ?? "nil", privacy: .public)")
                } else if user == nil && wasSignedIn {
                    Logger.auth.info("Auth state: signed OUT")
                } else if user != nil {
                    Logger.auth.debug("Auth state: restored uid=\(user!.uid, privacy: .public)")
                } else {
                    Logger.auth.debug("Auth state: no session on launch")
                }
            }
        }
    }

    func restoreSessionIfNeeded() async {
        Logger.auth.debug("restoreSessionIfNeeded called isRestoring=\(self.isRestoring)")
        isRestoring = false
    }

    // MARK: - Sign In

    func signInWithGoogle() async throws {
        Logger.auth.info("signInWithGoogle: starting Google OAuth flow")
        do {
            let tokens = try await GoogleWebAuth.signIn()
            Logger.auth.info("signInWithGoogle: OAuth tokens obtained, signing into Firebase")
            let credential = GoogleAuthProvider.credential(
                withIDToken: tokens.idToken,
                accessToken: tokens.accessToken
            )
            try await Auth.auth().signIn(with: credential)
            Logger.auth.info("signInWithGoogle: Firebase signIn succeeded")
        } catch {
            Logger.auth.error("signInWithGoogle: failed error=\(error.localizedDescription, privacy: .public)")
            throw error
        }
    }

    func signOut() throws {
        Logger.auth.info("signOut: signing out uid=\(self.userId ?? "nil", privacy: .public)")
        do {
            try Auth.auth().signOut()
            Logger.auth.info("signOut: success")
        } catch {
            Logger.auth.error("signOut: failed error=\(error.localizedDescription, privacy: .public)")
            throw error
        }
    }

    // MARK: - Token

    /// Returns a fresh Firebase ID token. Used by `APIClient` middleware.
    /// `nonisolated` so it can be called from a `@Sendable` closure without actor hopping.
    /// Firebase's `currentUser` and `getIDTokenResult` are thread-safe.
    nonisolated func idToken(forceRefresh: Bool = false) async throws -> String {
        guard let user = Auth.auth().currentUser else {
            Logger.auth.error("idToken: no current user — not signed in")
            throw AuthError.notSignedIn
        }
        do {
            let result = try await user.getIDTokenResult(forcingRefresh: forceRefresh)
            if forceRefresh {
                Logger.auth.info("idToken: refreshed successfully uid=\(user.uid, privacy: .public) expiresAt=\(result.expirationDate.description, privacy: .public)")
            }
            return result.token
        } catch {
            Logger.auth.error("idToken: getIDTokenResult failed forceRefresh=\(forceRefresh) error=\(error.localizedDescription, privacy: .public)")
            throw error
        }
    }

    // MARK: - Backend Sync

    func syncWithBackend(apiClient: APIClient) async {
        Logger.auth.info("syncWithBackend: starting auth sync with server")
        do {
            _ = try await apiClient.post(APIEndpoint.authSync, body: EmptyBody(), responseType: EmptyBody.self)
            Logger.auth.info("syncWithBackend: success")
        } catch {
            Logger.auth.warning("syncWithBackend: failed (non-fatal) error=\(error.localizedDescription, privacy: .public)")
        }
    }

}

// MARK: - Errors

enum AuthError: LocalizedError {
    case notSignedIn
    case missingIDToken

    var errorDescription: String? {
        switch self {
        case .notSignedIn: String(localized: "auth.error.notSignedIn")
        case .missingIDToken: String(localized: "auth.error.missingIDToken")
        }
    }
}

// MARK: - Helper

private struct EmptyBody: Codable {}

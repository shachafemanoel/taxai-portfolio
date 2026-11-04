import Foundation
import SwiftUI

/// Central navigation router. Owns one NavigationPath per tab.
/// Inject at root and mutate from any @Observable store to push or switch tabs.
@Observable
@MainActor
final class AppRouter {
    var selectedTab: AppTab = .dashboard
    var dashboardPath = NavigationPath()
    var incomePath    = NavigationPath()
    var scannerPath   = NavigationPath()
    var settingsPath  = NavigationPath()
    var vatPath       = NavigationPath()

    // Sheet presentation flags (formerly standalone tabs)
    var showGmailImport = false
    var incomeShowReviewQueue  = false
    var expenseShowReviewQueue = false

    // MARK: - Navigation helpers

    func push(_ destination: AppDestination, to tab: AppTab) {
        selectedTab = tab
        switch tab {
        case .dashboard: dashboardPath.append(destination)
        case .income:    incomePath.append(destination)
        case .scanner:   scannerPath.append(destination)
        case .vat:       vatPath.append(destination)
        case .settings:  settingsPath.append(destination)
        }
    }

    func switchTab(_ tab: AppTab) {
        selectedTab = tab
    }

    // MARK: - Deep link handling (vega://)

    func handleDeepLink(_ url: URL) {
        guard url.scheme == "vega", let host = url.host else { return }
        switch host {
        case "dashboard":    switchTab(.dashboard)
        case "scanner":      switchTab(.scanner)
        case "income":       switchTab(.income)
        case "expense":      switchTab(.income)
        case "documents":    switchTab(.income)            // legacy deep link → income tab
        case "review":       switchTab(.income); incomeShowReviewQueue = true
        case "vat":          switchTab(.vat)
        case "vatReport":    switchTab(.vat)
        case "vatSession":   switchTab(.vat)
        case "export":       switchTab(.vat)
        case "gmail":        showGmailImport = true
        case "settings":     switchTab(.settings)
        case "document":
            if let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "id" })?.value {
                push(.documentDetail(id: id), to: .income)
            }
        default: break
        }
    }

    // MARK: - Notification routing

    func handleNotification(_ userInfo: [AnyHashable: Any]) {
        if let target = userInfo["target"] as? String {
            switch target {
            case "review":
                switchTab(.income)
                incomeShowReviewQueue = true
            case "vatReport":    switchTab(.vat)
            case "gmail":        showGmailImport = true
            case "document":
                if let id = userInfo["documentId"] as? String {
                    push(.documentDetail(id: id), to: .income)
                }
            default: break
            }
        }
    }
}

/// Singleton used by background tasks and notification handler to reach the router
/// without coupling to SwiftUI environment.
@MainActor
final class NotificationRouter {
    static let shared = NotificationRouter()
    weak var router: AppRouter?
    private var deviceToken: String?

    func updateDeviceToken(_ token: String) {
        deviceToken = token
    }

    func handle(_ userInfo: [AnyHashable: Any]) {
        router?.handleNotification(userInfo)
    }
}

#if os(iOS)
@preconcurrency import BackgroundTasks
#endif
import FirebaseCore
import os
import SwiftData
import SwiftUI
@preconcurrency import UserNotifications

#if os(iOS)
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        BackgroundSyncTask.registerAll()
        BackgroundExtractionTask.register()
        return true
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let token = deviceToken.map { String(format: "%02.2hhx", $0) }.joined()
        Task { @MainActor in
            NotificationRouter.shared.updateDeviceToken(token)
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        Task { @MainActor in
            NotificationRouter.shared.handle(info)
        }
        completionHandler()
    }
}
#endif

@main
struct VEGAApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    #endif
    @State private var env: AppEnvironment
    @State private var router = AppRouter()

    init() {
        FirebaseApp.configure()
        Logger.auth.info("VEGAApp.init: Firebase configured")
        _env = State(initialValue: MainActor.assumeIsolated {
            let t0 = Date()
            let environment = AppEnvironment.makeProductionSync()
            let ms = Int(Date().timeIntervalSince(t0) * 1000)
            Logger.persistence.info("VEGAApp.init: AppEnvironment ready durationMs=\(ms) hasRecoveryMessage=\(environment.startupRecoveryMessage != nil)")
            if let msg = environment.startupRecoveryMessage {
                Logger.persistence.warning("VEGAApp.init: startup recovery message=\(msg, privacy: .public)")
            }
            DebugAgentLog.emit(
                hypothesisId: "D",
                location: "VEGAApp.swift:init",
                message: "app environment created",
                data: [
                    "onMainActor": String(Thread.isMainThread),
                    "hasRecoveryMessage": String(environment.startupRecoveryMessage != nil)
                ]
            )
            return environment
        })
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(env)
                .environment(router)
                .modelContainer(env.container)
                .environment(\.layoutDirection, .rightToLeft)
                // Soft Linen is a LIGHT theme — force light so system dark-mode
                // doesn't flip our linen surfaces to dark.
                .preferredColorScheme(.light)
                .tint(Color.vegaGold)                      // teal accent app-wide
                .background(Color.vegaDark.ignoresSafeArea())
                .task {
                    await env.authStore.restoreSessionIfNeeded()
                }
                .task(id: env.authStore.userId) {
                    guard let uid = env.authStore.userId else {
                        Logger.auth.info("VEGAApp: userId cleared — skipping foreground sync")
                        return
                    }
                    Logger.auth.info("VEGAApp: userId set uid=\(uid, privacy: .public) — starting foreground setup")
                    await env.authStore.syncWithBackend(apiClient: env.apiClient)
                    let t0 = Date()
                    do {
                        try await env.syncEngine.sync(trigger: .foreground)
                        Logger.sync.info("VEGAApp: foreground sync completed durationMs=\(Int(Date().timeIntervalSince(t0) * 1000))")
                        env.triggerDocumentRefresh()
                        DebugAgentLog.emit(
                            hypothesisId: "E",
                            location: "VEGAApp.swift:foregroundSync",
                            message: "foreground sync ok",
                            data: ["durationMs": String(Int(Date().timeIntervalSince(t0) * 1000))]
                        )
                    } catch {
                        Logger.sync.error("VEGAApp: foreground sync FAILED durationMs=\(Int(Date().timeIntervalSince(t0) * 1000)) error=\(error.localizedDescription, privacy: .public)")
                        DebugAgentLog.emit(
                            hypothesisId: "E",
                            location: "VEGAApp.swift:foregroundSync",
                            message: "foreground sync failed",
                            data: ["error": error.localizedDescription]
                        )
                    }
                    BackgroundSyncTask.scheduleRefresh()
                    #if os(iOS)
                    BackgroundExtractionTask.schedule()
                    #endif
                    Logger.auth.info("VEGAApp: background tasks scheduled")
                }
                .onOpenURL { url in
                    router.handleDeepLink(url)
                }
        }
    }
}

struct ContentView: View {
    @Environment(AppEnvironment.self) private var env

    var body: some View {
        VStack(spacing: 0) {
            if let message = env.startupRecoveryMessage {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(8)
                    .background(Color.expense)
            }
            if env.authStore.isSignedIn {
                MainTabView()
            } else {
                SignInView()
            }
        }
        .alert("שגיאה", isPresented: Binding(
            get: { env.errorStore.isPresented },
            set: { if !$0 { env.errorStore.dismiss() } }
        )) {
            Button("סגור") { env.errorStore.dismiss() }
        } message: {
            Text(env.errorStore.currentError?.localizedDescription ?? "")
        }
    }
}

import SafariServices
import SwiftUI

/// In-app Safari sheet for Gmail OAuth. Uses SFSafariViewController (NOT WKWebView)
/// because Google blocks OAuth in WKWebView with "disallowed_useragent". SFSafariViewController
/// is Safari-backed, shares cookies with Safari, and is explicitly allowed by Google's policy.
/// `onDone` fires when the user dismisses the sheet.
struct GmailWebAuthSheet: View {
    let url: URL
    let onDone: () -> Void

    var body: some View {
        SafariView(url: url, onFinish: onDone)
            .ignoresSafeArea()
    }
}

private struct SafariView: UIViewControllerRepresentable {
    let url: URL
    let onFinish: () -> Void

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let config = SFSafariViewController.Configuration()
        config.entersReaderIfAvailable = false
        config.barCollapsingEnabled = true

        let vc = SFSafariViewController(url: url, configuration: config)
        vc.delegate = context.coordinator
        vc.dismissButtonStyle = .done
        return vc
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }

    final class Coordinator: NSObject, SFSafariViewControllerDelegate {
        let onFinish: () -> Void
        init(onFinish: @escaping () -> Void) { self.onFinish = onFinish }

        // Fires when user taps Done — re-check Gmail connection in caller.
        func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
            onFinish()
        }
    }
}


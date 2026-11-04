import SwiftUI
import UIKit
import VisionKit

/// SwiftUI wrapper for VNDocumentCameraViewController.
/// Returns the cropped, perspective-corrected pages as [UIImage] on completion.
struct DocumentScannerView: UIViewControllerRepresentable {
    let onFinish: @MainActor ([UIImage]) -> Void
    let onCancel: @MainActor () -> Void
    let onError: @MainActor (Error) -> Void

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let controller = VNDocumentCameraViewController()
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ uiViewController: VNDocumentCameraViewController, context: Context) {}

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish, onCancel: onCancel, onError: onError)
    }

    @MainActor
    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let onFinish: @MainActor ([UIImage]) -> Void
        let onCancel: @MainActor () -> Void
        let onError: @MainActor (Error) -> Void

        init(
            onFinish: @escaping @MainActor ([UIImage]) -> Void,
            onCancel: @escaping @MainActor () -> Void,
            onError: @escaping @MainActor (Error) -> Void
        ) {
            self.onFinish = onFinish
            self.onCancel = onCancel
            self.onError = onError
        }

        nonisolated func documentCameraViewController(
            _ controller: VNDocumentCameraViewController,
            didFinishWith scan: VNDocumentCameraScan
        ) {
            var images: [UIImage] = []
            for i in 0..<scan.pageCount {
                images.append(scan.imageOfPage(at: i))
            }
            let captured = images
            Task { @MainActor in
                controller.dismiss(animated: true)
                self.onFinish(captured)
            }
        }

        nonisolated func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
            Task { @MainActor in
                controller.dismiss(animated: true)
                self.onCancel()
            }
        }

        nonisolated func documentCameraViewController(
            _ controller: VNDocumentCameraViewController,
            didFailWithError error: Error
        ) {
            Task { @MainActor in
                controller.dismiss(animated: true)
                self.onError(error)
            }
        }
    }
}

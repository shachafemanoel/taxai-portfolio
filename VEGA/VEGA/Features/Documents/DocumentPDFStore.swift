import Foundation
import PDFKit
import UIKit

@Observable
@MainActor
final class DocumentPDFStore {
    enum State {
        case idle
        case loading
        case loaded(document: PDFDocument, fileURL: URL)
        case loadedImage(image: UIImage, fileURL: URL)
        case failed(String)
    }

    var state: State = .idle

    func load(documentId: String, title: String, apiClient: APIClient) async {
        state = .loading
        do {
            let data = try await apiClient.downloadData(.mobileDocumentFile(documentId: documentId))

            // Source files may be PDFs or images (scanned receipts). Try PDF first,
            // then fall back to an image so both render in the viewer.
            if let document = PDFDocument(data: data) {
                let fileURL = try writeTemporaryFile(data: data, title: title, ext: "pdf")
                state = .loaded(document: document, fileURL: fileURL)
            } else if let image = UIImage(data: data) {
                let fileURL = try writeTemporaryFile(data: data, title: title, ext: "jpg")
                state = .loadedImage(image: image, fileURL: fileURL)
            } else {
                state = .failed("לא ניתן לפתוח את קובץ המקור")
            }
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private func writeTemporaryFile(data: Data, title: String, ext: String) throws -> URL {
        let safeBase = title
            .replacingOccurrences(of: #"\.(pdf|jpe?g|png|heic)$"#, with: "", options: [.regularExpression, .caseInsensitive])
            .replacingOccurrences(of: #"[^A-Za-z0-9._-]+"#, with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "-._"))
        let fileName = (safeBase.isEmpty ? "document" : safeBase) + "." + ext
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
        if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
        try data.write(to: url, options: .atomic)
        return url
    }
}

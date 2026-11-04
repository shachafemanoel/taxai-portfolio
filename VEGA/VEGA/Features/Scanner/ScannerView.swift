import SwiftData
import SwiftUI
import UIKit

struct ScannerView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @Environment(AppRouter.self) private var router
    @State private var store: ScannerStore?
    @State private var presentScanner = false

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                VStack(spacing: 24) {
                    Spacer()

                    Image(systemName: "doc.viewfinder")
                        .font(.system(size: 80, weight: .ultraLight))
                        .foregroundStyle(Color.vegaGold)

                    Text(String(localized: "scanner.prompt"))
                        .font(.vegaTitle)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)

                    Spacer()

                    Button {
                        presentScanner = true
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "camera.viewfinder")
                                .font(.vegaHeadline)
                            Text(String(localized: "scanner.cta"))
                                .font(.vegaHeadline)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(16)
                        .background(Color.vegaGold)
                        .foregroundStyle(.black)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                    .padding(.horizontal, 24)
                    .padding(.bottom, 32)
                }

                if case .extracting(let ocrText, _) = store?.state {
                    Color.black.opacity(0.7).ignoresSafeArea()
                    VStack(spacing: 20) {
                        ProgressView()
                            .progressViewStyle(.circular)
                            .tint(Color.vegaGold)
                            .scaleEffect(1.5)
                        Text(ocrText.isEmpty
                             ? String(localized: "scanner.processing")
                             : String(localized: "scanner.uploading"))
                            .font(.vegaBody)
                            .foregroundStyle(.white)
                        if !ocrText.isEmpty {
                            Text(String(ocrText.prefix(120)))
                                .font(.vegaCaption)
                                .foregroundStyle(.white.opacity(0.6))
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 32)
                                .lineLimit(4)
                        }
                    }
                }
            }
            .navigationTitle(String(localized: "tab.scanner"))
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        router.showGmailImport = true
                    } label: {
                        Label(String(localized: "tab.gmail"), systemImage: "envelope.fill")
                    }
                }
            }
            .task {
                store = ScannerStore(env: env)
            }
            .sheet(isPresented: Binding(
                get: { router.showGmailImport },
                set: { router.showGmailImport = $0 }
            )) {
                NavigationStack {
                    GmailImportView()
                }
            }
            .sheet(isPresented: $presentScanner) {
                DocumentScannerView(
                    onFinish: { images in
                        presentScanner = false
                        Task { await store?.processPages(images, taxSessionId: nil) }
                    },
                    onCancel: { presentScanner = false },
                    onError: { _ in presentScanner = false }
                )
                .ignoresSafeArea()
            }
            .navigationDestination(isPresented: Binding(
                get: { if case .result = store?.state { return true }; return false },
                set: { if !$0 { store?.reset() } }
            )) {
                if case .result(let result) = store?.state {
                    ScanResultView(result: result, capturedImage: store?.capturedImage)
                }
            }
        }
    }
}

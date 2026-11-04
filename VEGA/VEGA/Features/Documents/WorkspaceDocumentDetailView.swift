import SwiftUI

struct WorkspaceDocumentDetailView: View {
    let document: WorkspaceDocumentDTO?
    let localDocument: DocumentEntity?
    let onEditLocal: (String) -> Void
    let onOpenPDF: (String) -> Void
    let onAction: (String) -> Void

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()
            if let document {
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        Text(document.title)
                            .font(.vegaTitle)

                        SourceThumbnailView(
                            source: sourceThumbnail(for: document),
                            fallbackSystemImage: document.source.isPdf ? "doc.richtext" : "doc.text.image",
                            tint: Color.vegaGold,
                            size: 180,
                            cornerRadius: 14
                        )
                        .frame(maxWidth: .infinity, alignment: .center)

                        Text(documentSummary(for: document))
                            .font(.vegaBody)
                            .foregroundStyle(Color.vegaInk)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.vegaSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 12))

                        info(String(localized: "workspace.detail.type"), value: kindLabel(document.kind))
                        info(String(localized: "workspace.detail.status"), value: statusLabel(document.status ?? document.stage))
                        info(String(localized: "workspace.detail.source"), value: document.source.originalFileName ?? document.source.label)
                        if let amount = document.totalAmount ?? document.amount {
                            info(String(localized: "workspace.detail.total"), value: MoneyFormatter.shared.formatILS(amount))
                        }
                        info(String(localized: "workspace.detail.vat"), value: MoneyFormatter.shared.formatILS(document.vat ?? 0))
                        Text(document.vatImpact.summary)
                            .font(.footnote)
                            .foregroundStyle(.secondary)

                        if let review = document.review, !review.issues.isEmpty {
                            VStack(alignment: .leading, spacing: 8) {
                                Text(String(localized: "workspace.detail.reviewReasons"))
                                    .font(.headline)
                                ForEach(review.issues, id: \.self) { issue in
                                    Text(DocumentReviewReason.hebrew(issue))
                                        .font(.footnote)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .padding(12)
                            .background(Color.vegaSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        // Recovery banner for failed documents
                        if document.stage == "failed" {
                            VStack(alignment: .leading, spacing: 6) {
                                Label(String(localized: "workspace.detail.failedBanner.title"),
                                      systemImage: "exclamationmark.triangle.fill")
                                    .font(.subheadline.bold())
                                    .foregroundStyle(.orange)
                                Text(String(localized: "workspace.detail.failedBanner.body"))
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(12)
                            .background(Color.orange.opacity(0.1))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        // Blocking reasons when approval is not yet possible
                        if !document.actions.canApprove && !document.actions.blockingReasons.isEmpty {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(String(localized: "workspace.detail.blockingTitle"))
                                    .font(.subheadline.bold())
                                    .foregroundStyle(.secondary)
                                ForEach(document.actions.blockingReasons, id: \.self) { reason in
                                    Label(DocumentReviewReason.hebrew(reason), systemImage: "xmark.circle")
                                        .font(.footnote)
                                        .foregroundStyle(.orange)
                                }
                            }
                            .padding(12)
                            .background(Color.vegaSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        if let localDocument {
                            PrimaryButton(
                                title: String(localized: "workspace.detail.editFields"),
                                action: { onEditLocal(localDocument.id) }
                            )
                        }
                        if document.source.isPdf, document.source.fileDownloadPath != nil {
                            Button {
                                onOpenPDF(document.source.originalFileName ?? document.title)
                            } label: {
                                Label(String(localized: "workspace.detail.openPDF"), systemImage: "doc.richtext")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.borderedProminent)
                        }
                        if document.actions.canApprove {
                            PrimaryButton(
                                title: String(localized: "workspace.detail.approve"),
                                action: { onAction("approve") }
                            )
                        }
                        if document.actions.canRetry {
                            VStack(spacing: 8) {
                                Button(String(localized: "workspace.detail.rescan")) {
                                    onAction("re_run_extraction")
                                }
                                .frame(maxWidth: .infinity)
                                Button(String(localized: "workspace.detail.rescanAgent")) {
                                    onAction("re_run_extraction_agent")
                                }
                                .frame(maxWidth: .infinity)
                                .foregroundStyle(.green)
                            }
                        } else if document.actions.canRescan {
                            Button(String(localized: "workspace.detail.rerunExtraction")) {
                                onAction("re_run_extraction")
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    .padding(16)
                }
            } else {
                ContentUnavailableView(String(localized: "detail.notFound"), systemImage: "doc.text")
            }
        }
        .navigationTitle(String(localized: "detail.title"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func sourceThumbnail(for document: WorkspaceDocumentDTO) -> SourceThumbnail {
        guard let urlString = document.source.sourceFileUrl, let url = URL(string: urlString) else {
            return .none
        }
        return document.source.isPdf ? .pdf(url) : .image(url)
    }

    private func documentSummary(for document: WorkspaceDocumentDTO) -> String {
        DocumentSummary.rowSubtitle(
            kind: document.kind,
            typeLabel: kindLabel(document.kind),
            total: document.totalAmount ?? document.amount,
            vat: document.vat,
            date: document.documentDate ?? document.createdAt
        )
    }

    private func kindLabel(_ kind: String) -> String {
        switch kind {
        case "invoice": return "חשבונית הכנסה"
        case "expense": return "חשבונית הוצאה"
        case "scanJob": return "מסמך בעיבוד"
        default: return "מסמך"
        }
    }

    private func statusLabel(_ status: String) -> String {
        switch status {
        case "approved", "persisted", "completed": return "אושר"
        case "needs_review", "needsReview": return "דורש בדיקה"
        case "ready_for_user_approval", "readyForUserApproval": return "מוכן לאישור"
        case "duplicate": return "חשד לכפילות"
        case "failed", "rejected": return "נכשל"
        case "draft", "processing", "pending", "uploaded", "queued": return "בעיבוד"
        default: return status
        }
    }

    private func info(_ label: String, value: String) -> some View {
        HStack {
            Text(label)
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            Spacer()
            Text(value)
                .font(.vegaBody)
                .multilineTextAlignment(.trailing)
        }
        .padding(12)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

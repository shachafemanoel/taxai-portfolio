import SwiftUI

@Observable
@MainActor
final class ReportApprovalStore {
    var session: TaxSession
    var overrideStatus: TaxSessionStatus?
    var approvedSnapshotId: String?
    var isApproving = false
    var isSharing = false
    var approveError: String?
    var shareResult: ReportShareDTO?
    var shareError: String?
    var emailSent = false
    var showShareSheet = false
    var accountantEmail: String = ""

    private let service: VATReportService

    init(apiClient: APIClient, session: TaxSession) {
        self.service = VATReportService(apiClient: apiClient)
        self.session = session
    }

    var effectiveStatus: TaxSessionStatus { overrideStatus ?? session.status }

    func approve() async {
        isApproving = true
        approveError = nil
        defer { isApproving = false }
        do {
            let result = try await service.approveSession(id: session.id)
            approvedSnapshotId = result.snapshotId
            overrideStatus = .locked
        } catch {
            approveError = error.localizedDescription
        }
    }

    func shareReport() async {
        isSharing = true
        shareError = nil
        defer { isSharing = false }
        do {
            let email: String? = accountantEmail.isEmpty ? nil : accountantEmail
            let share = try await service.createShare(sessionId: session.id, accountantEmail: email)
            shareResult = share
            showShareSheet = true
        } catch {
            shareError = error.localizedDescription
        }
    }

    func sendEmail() async {
        guard !accountantEmail.isEmpty else { return }
        isSharing = true
        shareError = nil
        defer { isSharing = false }
        do {
            _ = try await service.sendShareEmail(sessionId: session.id, accountantEmail: accountantEmail)
            emailSent = true
        } catch {
            shareError = error.localizedDescription
        }
    }
}

struct ReportApprovalView: View {
    @State private var store: ReportApprovalStore
    @Environment(AppEnvironment.self) private var env

    init(apiClient: APIClient, session: TaxSession) {
        _store = State(wrappedValue: ReportApprovalStore(apiClient: apiClient, session: session))
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()
                ScrollView {
                    VStack(spacing: 20) {
                        statusCard(session: store.session)
                        if store.effectiveStatus == .draftReady {
                            approveSection
                        } else if store.effectiveStatus == .locked {
                            shareSection(session: store.session)
                        }
                    }
                    .padding(16)
                }
            }
            .navigationTitle("אישור דוח")
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    @ViewBuilder
    private func statusCard(session: TaxSession) -> some View {
        let currentStatus = store.effectiveStatus
        let statusLabel: String = switch currentStatus {
        case .draftReady: "טיוטה ממתינה לאישור"
        case .locked: "מאושר ונעול"
        case .approved: "בתהליך נעילה"
        default: session.status.rawValue
        }
        let statusColor: Color = switch currentStatus {
        case .draftReady: .purple
        case .locked: .income
        default: .secondary
        }

        HStack(spacing: 12) {
            Image(systemName: currentStatus == .locked ? "lock.fill" : "doc.badge.clock")
                .foregroundStyle(statusColor)
                .font(.title2)
            VStack(alignment: .leading, spacing: 4) {
                Text(statusLabel).font(.vegaHeadline).foregroundStyle(statusColor)
                if let approved = session.approvedAt {
                    Text("אושר: \(MoneyFormatter.shared.formatDate(approved))")
                        .font(.vegaCaption)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
        }
        .padding(16)
        .background(statusColor.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private var approveSection: some View {
        VStack(spacing: 12) {
            Text("לאחר האישור הדוח ינעל ולא ניתן יהיה לערוך אותו.")
                .font(.vegaBody)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            if let err = store.approveError {
                Text(err).font(.vegaCaption).foregroundStyle(.red)
            }

            Button {
                Task { await store.approve() }
            } label: {
                HStack {
                    if store.isApproving {
                        ProgressView().tint(.black).scaleEffect(0.8)
                    } else {
                        Image(systemName: "checkmark.seal.fill")
                    }
                    Text("אשר וחתום על הדוח")
                        .font(.vegaHeadline)
                }
                .foregroundStyle(.black)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(Color.vegaGold)
                .clipShape(RoundedRectangle(cornerRadius: 14))
            }
            .disabled(store.isApproving)
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder
    private func shareSection(session: TaxSession) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("שתף עם רואה חשבון")
                .font(.vegaHeadline)

            TextField("אימייל רואה חשבון (אופציונלי)", text: Binding(
                get: { store.accountantEmail },
                set: { store.accountantEmail = $0 }
            ))
            .textInputAutocapitalization(.never)
            .keyboardType(.emailAddress)
            .padding(12)
            .background(Color.vegaDark)
            .clipShape(RoundedRectangle(cornerRadius: 10))

            HStack(spacing: 10) {
                Button {
                    Task { await store.shareReport() }
                } label: {
                    HStack {
                        if store.isSharing {
                            ProgressView().tint(.black).scaleEffect(0.8)
                        } else {
                            Image(systemName: "link")
                        }
                        Text("צור קישור")
                    }
                    .font(.vegaHeadline)
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .background(Color.vegaGold)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .disabled(store.isSharing)

                if !store.accountantEmail.isEmpty {
                    Button {
                        Task { await store.sendEmail() }
                    } label: {
                        HStack {
                            Image(systemName: "envelope")
                            Text("שלח")
                        }
                        .font(.vegaHeadline)
                        .foregroundStyle(Color.vegaGold)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(Color.vegaGold.opacity(0.12))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                    .disabled(store.isSharing)
                }
            }

            if store.emailSent {
                HStack {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.income)
                    Text("נשלח בהצלחה").font(.vegaCaption).foregroundStyle(.income)
                }
            }

            if let err = store.shareError {
                Text(err).font(.vegaCaption).foregroundStyle(.red)
            }
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .sheet(isPresented: Binding(get: { store.showShareSheet }, set: { store.showShareSheet = $0 })) {
            if let share = store.shareResult, let url = URL(string: share.url) {
                ShareLink(item: url, subject: Text("דוח מע\"מ"), message: Text("הדוח זמין בקישור עד \(String(share.expiresAt.prefix(10)))")) {
                    Label("שתף קישור לדוח", systemImage: "square.and.arrow.up")
                        .font(.vegaHeadline)
                        .foregroundStyle(Color.vegaGold)
                        .padding()
                }
                .presentationDetents([.height(180)])
            }
        }
    }
}

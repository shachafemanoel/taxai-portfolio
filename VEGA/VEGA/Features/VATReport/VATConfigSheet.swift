import SwiftUI

struct VATConfigSheet: View {
    let store: VATReportStore
    @Environment(\.dismiss) private var dismiss

    @State private var businessType = "osek_morsheh"
    @State private var reportingPeriod = "bimonthly"
    @State private var annualTurnover = ""
    @State private var taxId = ""
    @State private var businessName = ""
    @State private var isSaving = false
    @State private var saveError: String?

    private let businessTypes = ["osek_morsheh", "osek_patur", "amuta", "chevra"]
    private let reportingPeriods = ["bimonthly", "monthly", "annual"]

    var body: some View {
        NavigationStack {
            Form {
                Section(String(localized: "vatConfig.businessInfo")) {
                    TextField(String(localized: "vatConfig.businessName"), text: $businessName)
                    TextField(String(localized: "vatConfig.taxId"), text: $taxId)
                        .keyboardType(.numberPad)
                    TextField(String(localized: "vatConfig.annualTurnover"), text: $annualTurnover)
                        .keyboardType(.decimalPad)
                }

                Section(String(localized: "vatConfig.reporting")) {
                    Picker(String(localized: "vatConfig.businessType"), selection: $businessType) {
                        ForEach(businessTypes, id: \.self) { t in
                            Text(localizedBusinessType(t)).tag(t)
                        }
                    }
                    Picker(String(localized: "vatConfig.reportingPeriod"), selection: $reportingPeriod) {
                        ForEach(reportingPeriods, id: \.self) { p in
                            Text(localizedReportingPeriod(p)).tag(p)
                        }
                    }
                }

                if let err = saveError {
                    Section {
                        Text(err).foregroundStyle(.red).font(.vegaCaption)
                    }
                }
            }
            .navigationTitle(String(localized: "vatReport.config"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(String(localized: "vatReport.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(String(localized: "vatConfig.save")) {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
            .onAppear { populate() }
        }
    }

    private func populate() {
        guard let cfg = store.config else { return }
        businessType = cfg.businessType
        reportingPeriod = cfg.reportingPeriod
        annualTurnover = cfg.annualTurnover == 0 ? "" : String(Int(cfg.annualTurnover))
        taxId = cfg.taxId
        businessName = cfg.businessName
    }

    private func save() async {
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        let req = VATConfigUpdateRequest(
            businessType: businessType,
            reportingPeriod: reportingPeriod,
            annualTurnover: Double(annualTurnover) ?? 0,
            taxId: taxId,
            businessName: businessName,
            businessDescription: nil,
            vatRate: nil,
            driveFolderId: nil,
            spreadsheetId: nil
        )
        do {
            _ = try await store.env.apiClient.post(APIEndpoint.vatConfig, body: req, responseType: EmptyVATResponse.self)
            await store.loadConfig()
            dismiss()
        } catch {
            saveError = error.localizedDescription
        }
    }

    private func localizedBusinessType(_ t: String) -> String {
        switch t {
        case "osek_morsheh": return "עוסק מורשה"
        case "osek_patur": return "עוסק פטור"
        case "amuta": return "עמותה"
        case "chevra": return "חברה"
        default: return t
        }
    }

    private func localizedReportingPeriod(_ p: String) -> String {
        switch p {
        case "bimonthly": return "דו-חודשי"
        case "monthly": return "חודשי"
        case "annual": return "שנתי"
        default: return p
        }
    }
}

struct EmptyVATResponse: Codable {
    let success: Bool?
}

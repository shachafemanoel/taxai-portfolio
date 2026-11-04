import SwiftUI

/// VAT Settings — reads from GET /api/vat/config, saves via POST /api/vat/config.
/// After save, refreshes report and pending periods.
struct VATSettingsView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(\.dismiss) private var dismiss

    // MARK: - Form state

    @State private var businessType = "osek_morsheh"
    @State private var reportingPeriod = "bimonthly"
    @State private var annualTurnover = ""
    @State private var taxId = ""
    @State private var businessName = ""
    @State private var businessDescription = ""
    @State private var vatRate = "0.18"
    @State private var driveFolderId = ""
    @State private var spreadsheetId = ""

    @State private var config: VATConfigDTO?
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var successMessage: String?

    /// Optional callback: invoked after a successful save so the parent can refresh.
    var onSaved: (() -> Void)?

    private let businessTypes = ["osek_morsheh", "osek_patur", "amuta", "chevra"]
    private let reportingPeriods = ["bimonthly", "monthly", "annual"]

    // MARK: - Body

    var body: some View {
        NavigationStack {
            ZStack {
                if isLoading {
                    ProgressView()
                        .tint(Color.vegaGold)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    form
                }
            }
            .navigationTitle(String(localized: "vatSettings.title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(String(localized: "vatReport.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(String(localized: "vatConfig.save")) {
                        Task { await save() }
                    }
                    .disabled(isSaving || isLoading)
                }
            }
            .task { await load() }
        }
    }

    // MARK: - Form

    private var form: some View {
        Form {
            Section(String(localized: "vatConfig.businessInfo")) {
                TextField(String(localized: "vatConfig.businessName"), text: $businessName)
                TextField(String(localized: "vatConfig.taxId"), text: $taxId)
                    .keyboardType(.numberPad)
                TextField(String(localized: "vatConfig.annualTurnover"), text: $annualTurnover)
                    .keyboardType(.decimalPad)
                TextField(String(localized: "vatSettings.businessDescription"), text: $businessDescription)
                    .autocorrectionDisabled()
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
                HStack {
                    Text(String(localized: "vatSettings.vatRate"))
                    Spacer()
                    TextField("0.18", text: $vatRate)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                        .frame(width: 80)
                }
            }

            Section(String(localized: "vatSettings.integrations")) {
                HStack {
                    Image(systemName: "folder")
                        .foregroundStyle(.secondary)
                    TextField(String(localized: "vatSettings.driveFolderId"), text: $driveFolderId)
                        .autocorrectionDisabled()
                }
                HStack {
                    Image(systemName: "tablecells")
                        .foregroundStyle(.secondary)
                    TextField(String(localized: "vatSettings.spreadsheetId"), text: $spreadsheetId)
                        .autocorrectionDisabled()
                }
            }

            if let successMessage {
                Section {
                    Label(successMessage, systemImage: "checkmark.circle")
                        .foregroundStyle(.green)
                        .font(.vegaCaption)
                }
            }

            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle")
                        .foregroundStyle(.red)
                        .font(.vegaCaption)
                }
            }

            if isSaving {
                Section {
                    HStack {
                        ProgressView().scaleEffect(0.8)
                        Text(String(localized: "vatSettings.saving"))
                            .font(.vegaCaption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    // MARK: - Load

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let cfg = try await env.apiClient.get(.vatConfig, responseType: VATConfigDTO.self)
            config = cfg
            populate(from: cfg)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func populate(from cfg: VATConfigDTO) {
        businessType = cfg.businessType
        reportingPeriod = cfg.reportingPeriod
        annualTurnover = cfg.annualTurnover == 0 ? "" : String(Int(cfg.annualTurnover))
        taxId = cfg.taxId
        businessName = cfg.businessName
        businessDescription = cfg.businessDescription ?? ""
        vatRate = String(cfg.vatRate)
        driveFolderId = cfg.driveFolderId ?? ""
        spreadsheetId = cfg.spreadsheetId ?? ""
    }

    // MARK: - Save

    private func save() async {
        isSaving = true
        errorMessage = nil
        successMessage = nil
        defer { isSaving = false }

        let req = VATConfigUpdateRequest(
            businessType: businessType,
            reportingPeriod: reportingPeriod,
            annualTurnover: Double(annualTurnover) ?? 0,
            taxId: taxId,
            businessName: businessName,
            businessDescription: businessDescription.isEmpty ? nil : businessDescription,
            vatRate: Double(vatRate),
            driveFolderId: driveFolderId.isEmpty ? nil : driveFolderId,
            spreadsheetId: spreadsheetId.isEmpty ? nil : spreadsheetId
        )

        do {
            let result = try await env.apiClient.post(.vatConfig, body: req, responseType: VATSettingsSaveResult.self)
            if result.success == true {
                successMessage = "הגדרות נשמרו בהצלחה"
                onSaved?()
                try? await Task.sleep(for: .seconds(1))
                dismiss()
            } else {
                errorMessage = "שגיאה בשמירת ההגדרות"
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Localization helpers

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

private struct VATSettingsSaveResult: Decodable {
    let success: Bool?
}

#Preview {
    VATSettingsView()
        .environment(AppEnvironment.preview)
}

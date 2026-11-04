import SwiftData
import SwiftUI

struct BusinessProfileView: View {
    @Environment(AppEnvironment.self) private var env
    @Environment(\.modelContext) private var context
    @Environment(AppRouter.self) private var router

    @State private var businessName = ""
    @State private var businessNumber = ""
    @State private var businessType = "osek_murshe"
    @State private var vatFilingFrequency = "bimonthly"
    @State private var annualTurnoverEstimate = ""
    @State private var accountantName = ""
    @State private var accountantEmail = ""
    @State private var accountantPackageCadence = "bimonthly"
    @State private var deadlineAlertsEnabled = true
    @State private var invoiceRemindersEnabled = true
    @State private var utilityBillTrackingEnabled = true
    @State private var vatExempt = false
    @State private var isSaving = false
    @State private var isLoadingProfile = false
    @State private var error: Error?

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()

                ScrollView {
                    VStack(alignment: .leading, spacing: 28) {
                        Text(String(localized: "businessProfile.title"))
                            .font(.vegaLargeTitle)
                            .padding(.top, 8)

                        VStack(alignment: .leading, spacing: 20) {
                            formField(
                                label: String(localized: "businessProfile.name"),
                                placeholder: "ישראל ישראלי",
                                text: $businessName
                            )

                            formField(
                                label: String(localized: "businessProfile.taxId"),
                                placeholder: "123456789",
                                text: $businessNumber,
                                keyboard: .numberPad
                            )

                            VStack(alignment: .leading, spacing: 8) {
                                Text(String(localized: "freelancerOps.businessType"))
                                    .font(.vegaCaption)
                                    .foregroundStyle(.secondary)

                                Picker("", selection: $businessType) {
                                    Text(String(localized: "freelancerOps.osekMurshe")).tag("osek_murshe")
                                    Text(String(localized: "freelancerOps.osekPatur")).tag("osek_patur")
                                    Text(String(localized: "freelancerOps.esekZair")).tag("esek_zair")
                                }
                                .pickerStyle(.segmented)
                            }

                            if businessType == "osek_murshe" {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text(String(localized: "businessProfile.vatFrequency"))
                                        .font(.vegaCaption)
                                        .foregroundStyle(.secondary)

                                    Picker("", selection: $vatFilingFrequency) {
                                        Text(String(localized: "businessProfile.bimonthly")).tag("bimonthly")
                                        Text(String(localized: "businessProfile.monthly")).tag("monthly")
                                        Text(String(localized: "freelancerOps.detailedVat")).tag("detailed")
                                    }
                                    .pickerStyle(.segmented)
                                }
                            } else {
                                Toggle(String(localized: "businessProfile.vatExempt"), isOn: $vatExempt)
                                    .font(.vegaBody)
                            }

                            formField(
                                label: String(localized: "freelancerOps.annualTurnoverEstimate"),
                                placeholder: "122833",
                                text: $annualTurnoverEstimate,
                                keyboard: .decimalPad
                            )

                            formField(
                                label: String(localized: "freelancerOps.accountantName"),
                                placeholder: "רואה החשבון",
                                text: $accountantName
                            )

                            formField(
                                label: String(localized: "freelancerOps.accountantEmail"),
                                placeholder: "cpa@example.com",
                                text: $accountantEmail,
                                keyboard: .emailAddress
                            )

                            VStack(alignment: .leading, spacing: 8) {
                                Text(String(localized: "freelancerOps.packageCadence"))
                                    .font(.vegaCaption)
                                    .foregroundStyle(.secondary)

                                Picker("", selection: $accountantPackageCadence) {
                                    Text(String(localized: "businessProfile.monthly")).tag("monthly")
                                    Text(String(localized: "businessProfile.bimonthly")).tag("bimonthly")
                                    Text(String(localized: "freelancerOps.quarterly")).tag("quarterly")
                                    Text(String(localized: "freelancerOps.annual")).tag("annual")
                                }
                                .pickerStyle(.segmented)
                            }

                            Toggle(String(localized: "freelancerOps.deadlineAlerts"), isOn: $deadlineAlertsEnabled)
                            Toggle(String(localized: "freelancerOps.invoiceReminders"), isOn: $invoiceRemindersEnabled)
                            Toggle(String(localized: "freelancerOps.utilityTracking"), isOn: $utilityBillTrackingEnabled)
                        }

                        if let error {
                            Text(error.localizedDescription)
                                .font(.vegaCaption)
                                .foregroundStyle(Color.expense)
                        }

                        PrimaryButton(
                            title: String(localized: "businessProfile.save"),
                            action: save,
                            isLoading: isSaving
                        )
                        .disabled(businessName.isEmpty || businessNumber.isEmpty)
                    }
                    .padding(24)
                }
            }
            .navigationTitle(String(localized: "businessProfile.navTitle"))
            .navigationBarTitleDisplayMode(.inline)
            .task {
                await loadProfile()
            }
            .onChange(of: businessType) { _, newValue in
                if newValue == "osek_patur" || newValue == "esek_zair" {
                    vatFilingFrequency = "annual"
                    vatExempt = true
                } else if vatFilingFrequency == "annual" {
                    vatFilingFrequency = "bimonthly"
                    vatExempt = false
                }
            }
        }
    }

    @MainActor
    private func loadProfile() async {
        guard !isLoadingProfile else { return }
        isLoadingProfile = true
        defer { isLoadingProfile = false }

        let localSettings = fetchOrCreateSettings()
        if businessName.isEmpty {
            businessName = localSettings.businessName
        }
        if businessNumber.isEmpty {
            businessNumber = localSettings.businessNumber
        }
        if vatFilingFrequency == "bimonthly", !localSettings.vatFrequency.isEmpty {
            vatFilingFrequency = localSettings.vatFrequency
        }
        vatExempt = localSettings.vatExempt

        do {
            let profile = try await env.apiClient.getMobile(
                APIEndpoint.freelancerOpsProfile,
                responseType: FreelancerOpsProfileDTO.self
            )
            businessType = profile.businessType
            vatFilingFrequency = profile.vatFilingFrequency
            vatExempt = profile.businessType == "osek_patur" || profile.businessType == "esek_zair"
            if let annual = profile.annualTurnoverEstimate {
                annualTurnoverEstimate = String(format: "%.0f", annual)
            }
            accountantName = profile.accountantName
            accountantEmail = profile.accountantEmail
            accountantPackageCadence = profile.accountantPackageCadence
            deadlineAlertsEnabled = profile.deadlineAlertsEnabled
            invoiceRemindersEnabled = profile.invoiceRemindersEnabled
            utilityBillTrackingEnabled = profile.utilityBillTrackingEnabled
        } catch {
            // Keep local defaults available when offline.
        }
    }

    private func save() {
        guard !isSaving else { return }
        isSaving = true
        error = nil
        Task {
            do {
                // Save locally
                let settings = fetchOrCreateSettings()
                settings.businessName = businessName
                settings.businessNumber = businessNumber
                settings.vatFrequency = vatFilingFrequency
                settings.vatExempt = vatExempt
                try context.save()

                // Push to server
                let annual = Double(annualTurnoverEstimate.replacingOccurrences(of: ",", with: ""))
                let request = UpdateFreelancerOpsProfileRequest(
                    businessType: businessType,
                    isEsekZair: businessType == "esek_zair",
                    vatFilingFrequency: businessType == "osek_murshe" ? vatFilingFrequency : "annual",
                    annualTurnoverEstimate: annual,
                    accountantName: accountantName,
                    accountantEmail: accountantEmail,
                    accountantPackageCadence: accountantPackageCadence,
                    deadlineAlertsEnabled: deadlineAlertsEnabled,
                    invoiceRemindersEnabled: invoiceRemindersEnabled,
                    utilityBillTrackingEnabled: utilityBillTrackingEnabled
                )
                _ = try await env.apiClient.putMobile(
                    APIEndpoint.freelancerOpsProfile,
                    body: request,
                    responseType: FreelancerOpsProfileDTO.self
                )
            } catch {
                self.error = error
            }
            isSaving = false
        }
    }

    private func fetchOrCreateSettings() -> AppSettingsEntity {
        AppSettingsEntity.fetchOrCreate(in: context)
    }

    @ViewBuilder
    private func formField(
        label: String,
        placeholder: String,
        text: Binding<String>,
        keyboard: UIKeyboardType = .default
    ) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label)
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .padding(14)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }
}

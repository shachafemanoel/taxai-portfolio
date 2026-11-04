import SwiftUI

struct AutomationSettingsView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var store: AutomationSettingsStore?

    var body: some View {
        NavigationStack {
            ZStack {
                Color.vegaDark.ignoresSafeArea()
                Group {
                    if let store {
                        content(store: store)
                    } else {
                        ProgressView().tint(Color.vegaGold)
                    }
                }
            }
            .navigationTitle("אוטומציה")
            .navigationBarTitleDisplayMode(.inline)
            .task {
                let s = AutomationSettingsStore(apiClient: env.apiClient)
                store = s
                await s.load()
            }
        }
    }

    @ViewBuilder
    private func content(store: AutomationSettingsStore) -> some View {
        switch store.state {
        case .idle, .loading:
            ProgressView().tint(Color.vegaGold).frame(maxWidth: .infinity, maxHeight: .infinity)

        case .loaded(let prefs):
            List {
                gmailSection(store: store, prefs: prefs)
                reportSection(store: store, prefs: prefs)
                notificationsSection(store: store, prefs: prefs)
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .overlay(alignment: .bottom) {
                if let err = store.saveError {
                    Text(err)
                        .font(.vegaCaption)
                        .foregroundStyle(.red)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 8)
                }
            }

        case .failed(let error):
            VStack(spacing: 12) {
                Image(systemName: "exclamationmark.triangle").foregroundStyle(.orange).font(.title)
                Text(error.localizedDescription).font(.vegaBody).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("נסה שוב") { Task { await store.load() } }.foregroundStyle(Color.vegaGold)
            }
            .padding()
        }
    }

    private func gmailSection(store: AutomationSettingsStore, prefs: AutomationPreferencesDTO) -> some View {
        Section("Gmail") {
            Toggle("ייבוא Gmail אוטומטי", isOn: Binding(
                get: { prefs.gmailAutoImportEnabled },
                set: { val in Task { await store.toggle(\.gmailAutoImportEnabled, to: val) } }
            ))
            .disabled(store.isSaving)

            if prefs.gmailAutoImportEnabled {
                Picker("תדירות סריקה", selection: Binding(
                    get: { prefs.gmailScanFrequency },
                    set: { val in Task { await store.updateFrequency(val) } }
                )) {
                    Text("יומי").tag("daily")
                    Text("פעמיים ביום").tag("twice_daily")
                    Text("שבועי").tag("weekly")
                }
                .disabled(store.isSaving)
            }
        }
        .listRowBackground(Color.vegaSurface)
    }

    private func reportSection(store: AutomationSettingsStore, prefs: AutomationPreferencesDTO) -> some View {
        Section("דוח מע\"מ") {
            Toggle("טיוטת דוח אוטומטית", isOn: Binding(
                get: { prefs.autoDraftVatReport },
                set: { val in Task { await store.toggle(\.autoDraftVatReport, to: val) } }
            ))
            .disabled(store.isSaving)
            Text("בסוף כל תקופה יוצר טיוטת דוח מע\"מ לאישורך")
                .font(.vegaCaption)
                .foregroundStyle(.secondary)
        }
        .listRowBackground(Color.vegaSurface)
    }

    private func notificationsSection(store: AutomationSettingsStore, prefs: AutomationPreferencesDTO) -> some View {
        Section("התראות") {
            Toggle("שלח התראה לאימייל", isOn: Binding(
                get: { prefs.notifyEmail },
                set: { val in Task { await store.toggle(\.notifyEmail, to: val) } }
            ))
            .disabled(store.isSaving)
        }
        .listRowBackground(Color.vegaSurface)
    }
}

import SwiftUI
import SwiftData
import PhotosUI

/// Sheet for manually adding an income or expense transaction.
/// On save: creates a local DocumentEntity, triggers sync, and recalculates the VAT session.
struct TransactionEntryView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Environment(AppEnvironment.self) private var env

    @State private var store: TransactionEntryStore?

    var body: some View {
        NavigationStack {
            Group {
                if let store {
                    form(store: store)
                } else {
                    ProgressView()
                }
            }
            .background(Color.vegaDark.ignoresSafeArea())
            .navigationTitle("עסקה חדשה")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { toolbarContent }
        }
        .onAppear {
            if store == nil {
                store = TransactionEntryStore(
                    syncEngine: env.syncEngine,
                    vatSessionStore: env.vatSessionStore,
                    context: context
                )
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }

    // MARK: - Form

    @ViewBuilder
    private func form(store: TransactionEntryStore) -> some View {
        ScrollView {
            VStack(spacing: 16) {
                // Direction toggle
                directionToggle(store: store)

                // Counterparty
                fieldSection(title: store.isIncome ? "שם הלקוח / שולח" : "שם הספק") {
                    TextField("לדוגמה: חברה בע\"מ", text: Bindable(store).counterpartyName)
                        .textFieldStyle(.plain)
                        .multilineTextAlignment(.trailing)
                }

                // Document type
                fieldSection(title: "סוג מסמך") {
                    Picker("", selection: Bindable(store).documentType) {
                        Text("חשבונית מס").tag("tax_invoice")
                        Text("קבלה").tag("receipt")
                        Text("חשבונית קבלה").tag("tax_invoice_receipt")
                        Text("חשבון עסקה").tag("proforma")
                        Text("זיכוי").tag("credit_note")
                    }
                    .pickerStyle(.menu)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                }

                // Date
                fieldSection(title: "תאריך") {
                    DatePicker("", selection: Bindable(store).issueDate, displayedComponents: .date)
                        .datePickerStyle(.compact)
                        .labelsHidden()
                        .environment(\.locale, Locale(identifier: "he-IL"))
                }

                // Amounts
                amountsSection(store: store)

                // Invoice number + allocation
                fieldSection(title: "מספר חשבונית (אופציונלי)") {
                    TextField("123456", text: Bindable(store).invoiceNumber)
                        .textFieldStyle(.plain)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.numberPad)
                }

                if !store.isIncome {
                    fieldSection(title: "מספר הקצאה (₪25,000+)") {
                        TextField("הקצאה", text: Bindable(store).allocationNumber)
                            .textFieldStyle(.plain)
                            .multilineTextAlignment(.trailing)
                            .keyboardType(.numberPad)
                    }
                }

                // File attachment
                attachmentSection(store: store)

                // VAT summary card
                vatSummaryCard(store: store)

                if let error = store.saveError {
                    Text(error)
                        .font(.vegaCaption)
                        .foregroundStyle(Color.expense)
                        .multilineTextAlignment(.center)
                }
            }
            .padding(16)
        }
    }

    // MARK: - Direction Toggle

    private func directionToggle(store: TransactionEntryStore) -> some View {
        HStack(spacing: 0) {
            toggleButton(label: "הוצאה", icon: "arrow.up.circle.fill", isSelected: !store.isIncome, color: .expense) {
                store.isIncome = false
            }
            toggleButton(label: "הכנסה", icon: "arrow.down.circle.fill", isSelected: store.isIncome, color: .income) {
                store.isIncome = true
            }
        }
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func toggleButton(label: String, icon: String, isSelected: Bool, color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                    .foregroundStyle(isSelected ? color : Color.vegaInkMuted)
                Text(label)
                    .font(.vegaHeadline)
                    .foregroundStyle(isSelected ? color : Color.vegaInkMuted)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(isSelected ? color.opacity(0.12) : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }

    // MARK: - Amounts

    private func amountsSection(store: TransactionEntryStore) -> some View {
        VStack(spacing: 12) {
            fieldSection(title: "סכום לפני מע\"מ (₪)") {
                HStack {
                    TextField("0.00", text: Bindable(store).subtotalText)
                        .textFieldStyle(.plain)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.decimalPad)
                    Text("₪")
                        .foregroundStyle(Color.vegaInkSub)
                }
            }

            fieldSection(title: "מע\"מ 18% (₪)") {
                HStack(spacing: 8) {
                    Button("חשב אוטו׳") {
                        store.autofillVat()
                    }
                    .font(.vegaCaption)
                    .foregroundStyle(Color.vegaGold)
                    .buttonStyle(.plain)

                    Spacer()

                    TextField("0.00", text: Bindable(store).vatText)
                        .textFieldStyle(.plain)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.decimalPad)
                    Text("₪")
                        .foregroundStyle(Color.vegaInkSub)
                }
            }
        }
    }

    // MARK: - Attachment

    private func attachmentSection(store: TransactionEntryStore) -> some View {
        VStack(alignment: .trailing, spacing: 8) {
            Text("קובץ מצורף (אופציונלי)")
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)

            if let imageData = store.attachedImageData, let uiImage = UIImage(data: imageData) {
                HStack {
                    Button {
                        store.attachedImageData = nil
                        store.attachedFileName = nil
                        store.selectedPhotoItem = nil
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(Color.expense)
                    }
                    .buttonStyle(.plain)

                    Spacer()

                    Image(uiImage: uiImage)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 72, height: 72)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .padding(12)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            } else {
                PhotosPicker(selection: Bindable(store).selectedPhotoItem, matching: .images) {
                    HStack(spacing: 8) {
                        Image(systemName: "photo.badge.plus")
                        Text("בחר תמונה / קבלה")
                    }
                    .font(.vegaBody)
                    .foregroundStyle(Color.vegaGold)
                    .frame(maxWidth: .infinity)
                    .padding(14)
                    .background(Color.vegaSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .strokeBorder(Color.vegaGold.opacity(0.4), lineWidth: 1)
                    )
                }
            }
        }
    }

    // MARK: - VAT Summary Card

    private func vatSummaryCard(store: TransactionEntryStore) -> some View {
        VStack(alignment: .trailing, spacing: 10) {
            Text("סיכום עסקה")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaInk)

            Divider()

            summaryRow(label: "בסיס (לפני מע\"מ)", value: store.normalizedSubtotal)
            summaryRow(label: "מע\"מ 18%", value: store.normalizedVat)
            Divider()
            summaryRow(
                label: "סה\"כ לתשלום",
                value: store.normalizedTotal,
                isBold: true,
                color: store.isIncome ? .income : .expense
            )
        }
        .padding(16)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .strokeBorder(Color.vegaBorder, lineWidth: 1)
        )
    }

    private func summaryRow(label: String, value: String, isBold: Bool = false, color: Color = .vegaInk) -> some View {
        HStack {
            Text(value)
                .font(isBold ? .vegaHeadline : .vegaBody)
                .foregroundStyle(color)
            Spacer()
            Text(label)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
        }
    }

    // MARK: - Field Section Helper

    private func fieldSection(title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .trailing, spacing: 6) {
            Text(title)
                .font(.vegaCaption)
                .foregroundStyle(Color.vegaInkSub)
            content()
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .background(Color.vegaSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    // MARK: - Toolbar

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button("ביטול") { dismiss() }
                .foregroundStyle(Color.vegaGold)
        }
        ToolbarItem(placement: .topBarTrailing) {
            if let store {
                if store.isSaving {
                    ProgressView()
                        .progressViewStyle(.circular)
                        .scaleEffect(0.8)
                } else {
                    Button("שמור") {
                        Task {
                            await store.save()
                            if store.didSave { dismiss() }
                        }
                    }
                    .font(.vegaHeadline)
                    .foregroundStyle(store.isValid ? Color.vegaGold : Color.vegaInkMuted)
                    .disabled(!store.isValid)
                }
            }
        }
    }
}

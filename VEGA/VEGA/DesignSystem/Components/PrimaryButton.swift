import SwiftUI

/// Primary CTA. Filled teal on linen — white text gives strong contrast.
struct PrimaryButton: View {
    let title: String
    let action: () -> Void
    var isLoading: Bool = false
    var isDestructive: Bool = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if isLoading {
                    ProgressView()
                        .progressViewStyle(.circular)
                        .tint(.white)
                        .scaleEffect(0.8)
                }
                Text(title)
                    .font(.vegaHeadline)
                    .foregroundStyle(.white)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(
                (isDestructive ? Color.expense : Color.vegaGold),
                in: RoundedRectangle(cornerRadius: 14, style: .continuous)
            )
            .shadow(color: (isDestructive ? Color.expense : Color.vegaGold).opacity(0.22),
                    radius: 10, y: 4)
        }
        .disabled(isLoading)
    }
}

#Preview {
    VStack(spacing: 12) {
        PrimaryButton(title: "שלח לרואה חשבון", action: {})
        PrimaryButton(title: "מחק מסמך", action: {}, isDestructive: true)
        PrimaryButton(title: "טוען…", action: {}, isLoading: true)
    }
    .padding()
    .background(Color.vegaDark)
    .environment(\.layoutDirection, .rightToLeft)
}

import SwiftUI

struct SignInView: View {
    @Environment(AppEnvironment.self) private var env
    @State private var isSigningIn = false
    @State private var error: Error?

    var body: some View {
        ZStack {
            Color.vegaDark.ignoresSafeArea()

            VStack(spacing: 40) {
                Spacer()

                // Logo + Brand
                VStack(spacing: 16) {
                    Image(systemName: "doc.text.magnifyingglass")
                        .font(.system(size: 64, weight: .light))
                        .foregroundStyle(Color.vegaGold)

                    Text("VEGA")
                        .font(.system(size: 48, weight: .black))
                        .foregroundStyle(Color.vegaGold)

                    Text(String(localized: "signIn.subtitle"))
                        .font(.vegaBody)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }

                Spacer()

                // Sign In Button
                VStack(spacing: 16) {
                    PrimaryButton(
                        title: String(localized: "signIn.googleButton"),
                        action: signIn,
                        isLoading: isSigningIn
                    )

                    if let error {
                        Text(error.localizedDescription)
                            .font(.vegaCaption)
                            .foregroundStyle(Color.expense)
                            .multilineTextAlignment(.center)
                    }
                }
                .padding(.horizontal, 32)
                .padding(.bottom, 48)
            }
        }
    }

    private func signIn() {
        guard !isSigningIn else { return }
        isSigningIn = true
        error = nil
        Task {
            do {
                try await env.authStore.signInWithGoogle()
            } catch {
                self.error = error
            }
            isSigningIn = false
        }
    }
}

#Preview {
    SignInView()
        .environment(AppEnvironment.preview)
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
}

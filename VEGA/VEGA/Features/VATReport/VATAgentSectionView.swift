import SwiftUI

struct VATAgentSectionView: View {
    let store: VATReportStore
    @State private var question = ""
    @FocusState private var isFieldFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("שאל את סוכן המע\"מ", systemImage: "brain.head.profile")
                .font(.vegaHeadline)
                .foregroundStyle(Color.vegaGold)

            HStack(spacing: 8) {
                TextField("שאל שאלה על הדוח...", text: $question, axis: .vertical)
                    .font(.vegaBody)
                    .focused($isFieldFocused)
                    .lineLimit(2...4)
                    .submitLabel(.send)
                    .onSubmit { ask() }

                Button {
                    ask()
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.title2)
                        .foregroundStyle(question.trimmingCharacters(in: .whitespaces).isEmpty ? Color.vegaGold.opacity(0.4) : Color.vegaGold)
                }
                .disabled(question.trimmingCharacters(in: .whitespaces).isEmpty || store.isLoadingInsights)
                .buttonStyle(.plain)
            }
            .padding(12)
            .background(Color.vegaSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12))

            if store.isLoadingInsights {
                HStack(spacing: 8) {
                    ProgressView().scaleEffect(0.8).tint(Color.vegaGold)
                    Text("מחשב...").font(.vegaCaption).foregroundStyle(.secondary)
                }
            } else if let answer = store.aiSummary, !answer.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Label("תשובה", systemImage: "sparkles")
                        .font(.vegaCaption)
                        .foregroundStyle(Color.vegaGold)
                    Text(answer)
                        .font(.vegaBody)
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.vegaGold.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
        }
        .padding(14)
        .background(Color.vegaSurface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private func ask() {
        let trimmed = question.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return }
        isFieldFocused = false
        Task {
            let req = VATInsightsAskRequest(action: "ask", question: trimmed, context: nil)
            if let resp = try? await store.env.apiClient.post(
                .vatInsights,
                body: req,
                responseType: VATInsightsResponse.self
            ) {
                store.aiSummary = resp.answer
            }
        }
        question = ""
    }
}

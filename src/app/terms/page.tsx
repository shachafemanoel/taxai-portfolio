export const metadata = {
  title: "Terms of Service | Auto-Invoice AI",
};

export default function TermsPage() {
  return (
    <main className="max-w-4xl mx-auto px-6 py-20 text-foreground animate-fade-in-up">
      <div dir="ltr" className="space-y-12">
        <header className="border-b border-gold-dim pb-8">
          <h1 className="text-4xl font-bold mb-4 text-gold-gradient">Terms of Service</h1>
          <p className="text-sm text-muted-foreground">Last updated: April 14, 2026</p>
        </header>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">1. Acceptance of Terms</h2>
          <p className="text-slate-300 leading-relaxed">
            By accessing or using Auto-Invoice AI, you agree to be bound by these Terms of
            Service. If you do not agree, please do not use the service.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">2. Description of Service</h2>
          <p className="text-slate-300 leading-relaxed">
            Auto-Invoice AI is a web application that processes financial documents such as
            invoices and receipts. Users may connect their Google account to allow
            the application to read relevant emails and Drive files for document
            extraction purposes.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">3. User Responsibilities</h2>
          <ul className="list-disc pl-6 space-y-3 text-slate-300">
            <li>You are responsible for maintaining the security of your account.</li>
            <li>You must not use the service for any unlawful purpose.</li>
            <li>
              You grant Auto-Invoice AI permission to access your Gmail and Google Drive data
              solely for the purpose of processing your financial documents.
            </li>
          </ul>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">4. Intellectual Property</h2>
          <p className="text-slate-300 leading-relaxed">
            All content, features, and functionality of Auto-Invoice AI are the exclusive
            property of Auto-Invoice AI and its developers. You may not copy, modify, or
            distribute any part of the service without prior written permission.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">5. Disclaimer of Warranties</h2>
          <p className="text-slate-300 leading-relaxed">
            Auto-Invoice AI is provided &quot;as is&quot; without warranties of any kind. We do not
            guarantee that the service will be error-free or uninterrupted. The
            extracted financial data should always be verified by the user.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">6. Limitation of Liability</h2>
          <p className="text-slate-300 leading-relaxed">
            To the fullest extent permitted by law, Auto-Invoice AI shall not be liable for
            any indirect, incidental, or consequential damages arising from your
            use of the service.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">7. Changes to Terms</h2>
          <p className="text-slate-300 leading-relaxed">
            We reserve the right to update these Terms at any time. Continued use
            of the service after changes constitutes acceptance of the new Terms.
          </p>
        </section>

        <section className="prose prose-invert max-w-none border-t border-gold-dim pt-8">
          <h2 className="text-2xl font-semibold mb-4 text-primary">8. Contact</h2>
          <p className="text-slate-300">
            For any questions regarding these Terms, contact us at:{" "}
            <a href="mailto:shachaf331@gmail.com" className="text-primary hover:text-gold-light underline transition-colors">
              shachaf331@gmail.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}

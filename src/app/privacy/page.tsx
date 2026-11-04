export const metadata = {
  title: "Privacy Policy | Auto-Invoice AI",
};

export default function PrivacyPage() {
  return (
    <main className="max-w-4xl mx-auto px-6 py-20 text-foreground animate-fade-in-up">
      <div dir="ltr" className="space-y-12">
        <header className="border-b border-gold-dim pb-8">
          <h1 className="text-4xl font-bold mb-4 text-gold-gradient">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground">Last updated: April 14, 2026</p>
        </header>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">1. Introduction</h2>
          <p className="text-slate-300 leading-relaxed">
            Auto-Invoice AI (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;) is a financial document processing
            application that helps users manage invoices and receipts. This Privacy
            Policy explains how we collect, use, and protect your information when
            you use our service.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">2. Information We Collect</h2>
          <p className="mb-4 text-slate-300">We collect the following types of information:</p>
          <ul className="list-disc pl-6 space-y-3 text-slate-300">
            <li>
              <strong>Google Account information:</strong> Your name, email address,
              and profile picture via Google OAuth.
            </li>
            <li>
              <strong>Gmail data:</strong> With your explicit permission, we access
              emails containing invoices and financial documents for processing
              purposes only.
            </li>
            <li>
              <strong>Google Drive data:</strong> With your explicit permission, we
              read and store financial documents you choose to connect.
            </li>
            <li>
              <strong>Uploaded documents:</strong> Invoices, receipts, and other
              financial files you manually upload to the platform.
            </li>
          </ul>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">3. How We Use Your Information</h2>
          <ul className="list-disc pl-6 space-y-3 text-slate-300">
            <li>To extract and process invoice and receipt data on your behalf.</li>
            <li>To display your financial documents within the Auto-Invoice AI dashboard.</li>
            <li>To authenticate you securely via Google OAuth.</li>
            <li>We do NOT sell, share, or use your data for advertising purposes.</li>
          </ul>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">4. Google API Data Usage</h2>
          <p className="text-slate-300 leading-relaxed">
            Auto-Invoice AI&apos;s use of data received from Google APIs adheres to the{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-gold-light underline transition-colors"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. We only access Gmail and
            Drive data that is directly relevant to invoice and financial document
            processing, and we do not use this data for any other purpose.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">5. Data Storage & Security</h2>
          <p className="text-slate-300 leading-relaxed">
            Your data is stored securely using Google Firebase and Google Cloud
            infrastructure. We implement industry-standard security measures to
            protect your information from unauthorized access, alteration, or
            disclosure.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">6. Data Retention</h2>
          <p className="text-slate-300 leading-relaxed">
            We retain your data for as long as your account is active. You may
            request deletion of your data at any time by contacting us at the
            email below.
          </p>
        </section>

        <section className="prose prose-invert max-w-none">
          <h2 className="text-2xl font-semibold mb-4 text-primary">7. Your Rights</h2>
          <ul className="list-disc pl-6 space-y-3 text-slate-300">
            <li>Access the personal data we hold about you.</li>
            <li>Request correction or deletion of your data.</li>
            <li>Revoke Google OAuth permissions at any time via your Google Account settings.</li>
          </ul>
        </section>

        <section className="prose prose-invert max-w-none border-t border-gold-dim pt-8">
          <h2 className="text-2xl font-semibold mb-4 text-primary">8. Contact</h2>
          <p className="text-slate-300">
            For any privacy-related questions, contact us at:{" "}
            <a href="mailto:shachaf331@gmail.com" className="text-primary hover:text-gold-light underline transition-colors">
              shachaf331@gmail.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}

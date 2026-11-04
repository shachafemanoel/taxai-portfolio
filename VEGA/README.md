# VEGA — Auto-Invoice iOS App

Native iOS app for the Auto-invoice backend. Ground-up rebuild targeting iOS 26 with Swift 6, SwiftUI Liquid Glass, Apple Foundation Models, and SwiftData.

## Setup in Xcode

### 1. Create the Xcode project

1. Open Xcode → **File → New → Project**
2. Choose **iOS → App**
3. Product Name: `VEGA`
4. Bundle Identifier: `com.autoinvoice.vega`
5. Interface: **SwiftUI**
6. Language: **Swift**
7. Check "Include Tests"
8. Save into: `Auto-invoice_IOS+web/VEGA/`

### 2. Add source files

After creating the project, the generated template files (`ContentView.swift`, `VEGAApp.swift`) will conflict with our source files. Delete the template files and add the source directory:

1. In Xcode Navigator, right-click the `VEGA` group → **Add Files to VEGA**
2. Navigate into `VEGA/VEGA/` and add all folders:
   - `AI/`, `Core/`, `DesignSystem/`, `Features/`, `Navigation/`
   - `VEGAApp.swift`, `AppEnvironment.swift`
3. Similarly add `VEGATests/` files to the test target

### 3. Add Swift Package Dependencies

**File → Add Package Dependencies**, add:

| URL | Products to link |
|---|---|
| `https://github.com/firebase/firebase-ios-sdk` | FirebaseAuth, FirebaseCrashlytics |
| `https://github.com/google/GoogleSignIn-iOS` | GoogleSignIn, GoogleSignInSwift |
| `https://github.com/apple/swift-log` | Logging |

### 4. Configure capabilities

In the target's **Signing & Capabilities** tab, add:
- Push Notifications
- Background Modes: ✓ Background fetch, ✓ Background processing, ✓ Remote notifications

### 5. Info.plist additions

Add these keys:
```xml
<key>NSCameraUsageDescription</key>
<string>לסריקת חשבוניות וקבלות</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>לבחירת תמונות לסריקה</string>
<key>NSSpeechRecognitionUsageDescription</key>
<string>להכתבה קולית בעוזר</string>
<key>BGTaskSchedulerPermittedIdentifiers</key>
<array>
    <string>com.autoinvoice.vega.refresh</string>
    <string>com.autoinvoice.vega.uploadQueue</string>
</array>
<key>API_BASE_URL</key>
<string>https://YOUR_BACKEND_URL</string>
```

### 6. GoogleService-Info.plist

Download from Firebase Console → Project Settings → iOS App and add to the VEGA target.

---

## Architecture

```
VEGAApp
├── AppEnvironment          — DI container (AuthStore, APIClient, SyncEngine, AI services)
├── AppRouter               — @Observable navigation with NavigationPath per tab
│
├── Core/
│   ├── Auth/               — Firebase Auth + Google Sign-In
│   ├── Network/            — URLSession actor + all DTOs
│   ├── Persistence/        — SwiftData SchemaV1 + migration plan
│   ├── Sync/               — SyncEngine actor (pull → resolve → push)
│   └── Utils/              — VATCalculator, IncomeTaxCalculator, MoneyFormatter
│
├── AI/
│   ├── OCRService          — Vision framework (he-IL + en-US)
│   ├── DocumentClassifier  — Rules-based income/expense classifier
│   ├── FoundationModels    — iOS 26 on-device LLM (@Generable extraction)
│   └── ExtractionPipeline  — OCR → FM → CoreML → server fallback
│
├── Features/               — 8 screens, each with Store (@Observable) + View
│   ├── Onboarding/         — SignIn + BusinessProfile
│   ├── Dashboard/          — Financial tiles + AI briefing
│   ├── Scanner/            — Camera + result review
│   ├── Documents/          — List + detail + edit
│   ├── ReviewQueue/        — AI confidence review cards
│   ├── VATReport/          — Form 874 + AI summary
│   ├── Copilot/            — Chat UI + tool result cards
│   └── Settings/           — Profile, integrations, sync
│
└── DesignSystem/           — Colors, typography, reusable components, Localizable.xcstrings
```

## Key Design Decisions

- **`@Observable` + `actor`**: Swift 6 strict concurrency enforced. No Combine, no `DispatchQueue`.
- **Apple Foundation Models**: iOS 26 on-device LLM for document extraction — no bundled model weights.
- **SwiftData**: Versioned schema (SchemaV1) with migration plan from day one.
- **No Firestore SDK**: All data flows through the Next.js API (`/api/mobile/sync/*`).
- **RTL enforced**: `.environment(\.layoutDirection, .rightToLeft)` at root + `he-IL` locale for all formatters.

## Running Tests

```bash
# Unit tests only (no device needed)
xcodebuild test -scheme VEGA -destination 'platform=iOS Simulator,name=iPhone 16'
```

Tests use Swift Testing (`import Testing`). Key suites:
- `VATCalculatorTests` — Israeli deduction ratios + Form 874
- `IncomeTaxCalculatorTests` — 2026 brackets + BI
- `ConflictResolverTests` — sync conflict resolution rules
- `MoneyFormatterTests` — ILS locale + Hebrew period labels

## Environment Variables

Set `API_BASE_URL` in Info.plist to your backend URL. For local development against the Next.js dev server:

```
http://YOUR_MAC_IP:3001
```

(Localhost won't work on a real device — use your Mac's local network IP.)

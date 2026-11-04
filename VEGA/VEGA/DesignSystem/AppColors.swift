import SwiftUI

// MARK: - VEGA Design System · "Soft Linen"
// Calm modern palette: linen background, deep teal primary, amber accent.
// Token names are preserved (vegaGold, vegaDark, etc.) so all existing call sites
// keep working — only the color values changed.

extension Color {
    // MARK: - Brand (was warm-gold-on-obsidian; now teal-on-linen)

    /// Primary tint — used everywhere the old design used gold.
    static let vegaGold      = Color(red: 0.176, green: 0.365, blue: 0.361)   // #2D5D5C deep teal
    /// Hover / lighter variant of primary.
    static let vegaGoldLight = Color(red: 0.361, green: 0.541, blue: 0.537)   // #5C8A89 mid teal

    /// App background (was near-black, now warm linen).
    static let vegaDark      = Color(red: 0.933, green: 0.918, blue: 0.878)   // #EEEAE0 linen
    /// Card / list-row background (was dark surface, now white).
    static let vegaSurface   = Color(white: 1.0)                              // #FFFFFF
    static let vegaCard      = Color(white: 1.0)                              // #FFFFFF

    /// Hairline borders — ink at low opacity for warm separators on linen.
    static let vegaBorder    = Color(red: 0.102, green: 0.176, blue: 0.173).opacity(0.10)

    // MARK: - New semantic tokens (preferred for new code)

    /// Primary text color on linen surfaces.
    static let vegaInk        = Color(red: 0.102, green: 0.176, blue: 0.173)  // #1A2D2C
    /// Secondary text.
    static let vegaInkSub     = Color(red: 0.365, green: 0.420, blue: 0.416)  // #5D6B6A
    /// Tertiary text / icons.
    static let vegaInkMuted   = Color(red: 0.580, green: 0.627, blue: 0.627)  // #94A0A0

    /// Amber accent — secondary actions, highlights, "review" pill.
    static let vegaAmber      = Color(red: 0.831, green: 0.647, blue: 0.455)  // #D4A574
    /// Soft amber wash for badges.
    static let vegaAmberSoft  = Color(red: 0.961, green: 0.922, blue: 0.851)  // #F5EBD9
    /// Soft teal wash for badges.
    static let vegaTealSoft   = Color(red: 0.851, green: 0.890, blue: 0.886)  // #D9E3E2

    /// Alternate surface (off-white linen for sections).
    static let vegaSurfaceAlt = Color(red: 0.969, green: 0.957, blue: 0.929)  // #F7F4ED

    // MARK: - Semantic financial colors (warm, calm)

    static let income        = Color(red: 0.176, green: 0.365, blue: 0.361)   // #2D5D5C teal (income reads as primary)
    static let expense       = Color(red: 0.659, green: 0.322, blue: 0.231)   // #A8523B warm terracotta
    static let warning       = Color(red: 0.784, green: 0.541, blue: 0.247)   // #C88A3F amber

    // MARK: - Confidence (calm replacements)
    static let lowConfidence  = Color(red: 0.659, green: 0.322, blue: 0.231)  // #A8523B
    static let midConfidence  = Color(red: 0.784, green: 0.541, blue: 0.247)  // #C88A3F
    static let highConfidence = Color(red: 0.176, green: 0.365, blue: 0.361)  // #2D5D5C
}

extension ShapeStyle where Self == Color {
    static var vegaGold: Color  { .vegaGold }
    static var income: Color    { .income }
    static var expense: Color   { .expense }
    static var vegaAmber: Color { .vegaAmber }
    static var vegaInk: Color   { .vegaInk }
}

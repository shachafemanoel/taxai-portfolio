# VEGA · Soft Linen Patch

7 קבצי Swift מעודכנים שמחליפים את הפלטה הקיימת (זהב על שחור) ל-**Soft Linen** —
פשתן בהיר, ירוק-תכלת עמוק, וענבר חם. שאר הקוד באפליקציה לא משתנה: שמרתי
את שמות הטוקנים (`vegaGold`, `vegaDark`, `vegaSurface`, וכו') וכל הקריאות
הקיימות אליהם ימשיכו לעבוד — רק הערכים השתנו.

## איך להתקין

העתקי את 7 הקבצים האלה למיקומים המתאימים בריפו VEGA שלך, כל אחד מחליף את הקיים:

| מהפאצ' | אל הריפו |
|---|---|
| `DesignSystem/AppColors.swift` | `VEGA/VEGA/DesignSystem/AppColors.swift` |
| `DesignSystem/Components/MetricCard.swift` | `VEGA/VEGA/DesignSystem/Components/MetricCard.swift` |
| `DesignSystem/Components/PrimaryButton.swift` | `VEGA/VEGA/DesignSystem/Components/PrimaryButton.swift` |
| `DesignSystem/Components/DocumentRow.swift` | `VEGA/VEGA/DesignSystem/Components/DocumentRow.swift` |
| `VEGAApp.swift` | `VEGA/VEGA/VEGAApp.swift` |
| `Features/MainTabView.swift` | `VEGA/VEGA/Features/MainTabView.swift` |
| `Features/Dashboard/DashboardView.swift` | `VEGA/VEGA/Features/Dashboard/DashboardView.swift` |

ואז Build → Run. כל המסכים האחרים (Scanner, Documents, VATReport, Gmail,
ReviewQueue, Settings, Onboarding) ישתמשו אוטומטית בצבעים החדשים דרך הטוקנים.

## מה השתנה

### `AppColors.swift` — לב השינוי
מיפוי הטוקנים הקיימים לערכים החדשים:

| טוקן | מ- (Golden) | אל- (Soft Linen) |
|---|---|---|
| `vegaGold` | `#FFD700` זהב | `#2D5D5C` תכלת עמוק |
| `vegaGoldLight` | `#FFEB66` | `#5C8A89` תכלת בינוני |
| `vegaDark` | `#121219` שחור | `#EEEAE0` פשתן |
| `vegaSurface` | `#1C1C24` סורפייס כהה | `#FFFFFF` לבן |
| `vegaCard` | `#1C1C24` | `#FFFFFF` |
| `vegaBorder` | `rgba(white, .08)` | `rgba(ink, .10)` |
| `income` | `#2DCC70` ירוק עז | `#2D5D5C` תכלת |
| `expense` | `#FF4444` אדום | `#A8523B` טרקוטה חמה |
| `warning` | `#FFC000` | `#C88A3F` ענבר |

### טוקנים חדשים (אופציונליים, לקוד עתידי)
- `vegaInk` `#1A2D2C` — טקסט ראשי
- `vegaInkSub` `#5D6B6A` — טקסט משני
- `vegaInkMuted` `#94A0A0` — שלישוני
- `vegaAmber` `#D4A574` — ענבר accent
- `vegaAmberSoft` `#F5EBD9` — wash לבאדג'ים
- `vegaTealSoft` `#D9E3E2` — wash לבאדג'ים
- `vegaSurfaceAlt` `#F7F4ED` — סורפייס משני

### `VEGAApp.swift`
- `.preferredColorScheme(.dark)` → `.preferredColorScheme(.light)`
  (Soft Linen היא ערכת נושא בהירה — מאלץ light כדי שמצב כהה של iOS לא יהפוך
  את הפשתן בחזרה לכהה.)
- הוספתי `.tint(Color.vegaGold)` ו-`.background(Color.vegaDark.ignoresSafeArea())`
  ברמת ה-root, כדי לקבל את הצבעים האחידים בכל האפליקציה.

### `MainTabView.swift`
- `.preferredColorScheme(.dark)` ב-Preview → `.light`.
- ה-`.tint(Color.vegaGold)` נשמר — עכשיו ה-tab tint יהיה תכלת.

### `MetricCard.swift`
- רקע: היה `.ultraThinMaterial` (זכוכית כהה) → עכשיו `Color.vegaSurface` (לבן).
- כותרת: uppercase + tracking 0.6 (אסתטיקה אדיטוריאלית).
- צבע טקסט מותאם לקריאות על רקע לבן (`vegaInkSub`).
- corner radius עלה ל-18 (תואם לסגנון).

### `PrimaryButton.swift`
- טקסט: היה שחור על זהב → עכשיו לבן על תכלת.
- נוספה צללית עדינה תואמת לצבע הכפתור.

### `DocumentRow.swift`
- מעגל אייקון: היה צבע באופסיטי 12% → עכשיו `vegaTealSoft`/`vegaAmberSoft` (washes נעימים).
- "ממתין לבדיקה": מתוייג עכשיו ב-capsule עם רקע ענבר רך.
- צבעי טקסט: `vegaInk`/`vegaInkSub` במקום `.primary`/`.secondary` (קונסיסטנטיות בכל מצב).

### `DashboardView.swift`
- הוסר `.preferredColorScheme(.dark)` מה-Preview.
- "פעילות אחרונה" מקובצת כעת לתוך כרטיס לבן אחד עם מפרידים — feel של workspace.
- AI Briefing: ה-`sparkles` יושב במעגל `vegaTealSoft`, הטקסט בכרטיס לבן.

## דברים שלא נגעתי בהם

- `AppTypography.swift` — נשאר כפי שהוא. אם תרצי, אפשר להחליף את ה-system font ל-Heebo
  (תצטרכי לרשום את הפונט ב-Info.plist).
- שאר 30+ הקבצים ב-`Features/*` — אינם זקוקים לשינוי. הם משתמשים בטוקנים שהמיפוי שלהם השתנה.
- `Localizable.xcstrings` — לא נגעתי.

## אחרי ה-build הראשון

הצבעים יוחלפו אוטומטית בכל המסכים. ייתכן שתרצי לעדכן בנפרד 2 דברים קוסמטיים:

1. **`PrimaryButton`** — הטקסט עכשיו לבן. אם יש מקום שכפית אותו עם פרמטר נוסף שמצפה לטקסט שחור, צריך לבדוק.
2. **`GmailWebAuthSheet.swift` שורה 29** — `preferredControlTintColor = UIColor.systemYellow`. החליפי ל-UIColor שמתאים לתכלת VEGA:
   ```swift
   vc.preferredControlTintColor = UIColor(red: 0.176, green: 0.365, blue: 0.361, alpha: 1)
   ```

זהו. אם תרצי להחליף עוד מסכים (Scanner / VATReport / Gmail) לפי הסטייל של V3 בצורה עמוקה יותר (לא רק palette), אגיע בנפרד.

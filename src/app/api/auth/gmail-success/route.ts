import { NextResponse } from 'next/server';

/**
 * Landing page after Gmail OAuth completes.
 * The iOS SFSafariViewController opens this; the user taps Done to return to VEGA.
 */
export function GET() {
  const html = `<!DOCTYPE html>
<html dir="rtl" lang="he">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Gmail מחובר</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, sans-serif;
      background: #0f0f0f;
      color: #f0f0f0;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
      padding: 32px 24px;
      text-align: center;
    }
    .icon { font-size: 64px; line-height: 1; }
    h1 { font-size: 24px; font-weight: 700; color: #f5c842; }
    p  { font-size: 16px; color: #aaa; line-height: 1.5; }
    .hint {
      margin-top: 12px;
      font-size: 14px;
      color: #666;
      border: 1px solid #333;
      border-radius: 12px;
      padding: 12px 16px;
    }
  </style>
</head>
<body>
  <div class="icon">✅</div>
  <h1>Gmail חובר בהצלחה!</h1>
  <p>חשבון ה-Gmail שלך חובר לאפליקציה.</p>
  <p class="hint">לחץ על <strong>סיום</strong> (Done) בפינה העליונה כדי לחזור לאפליקציה.</p>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

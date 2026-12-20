# CarPing: שלד MVP

תקשורת בין נהגים לפי לוחית רישוי (כמו וואטסאפ), בלי לחשוף טלפון או מייל.

## מבנה התיקייה

```
docs/architecture.md                       תרשימי זרימה (Quick Ping, WebRTC + Push), טבלת RLS, סיכונים פתוחים
supabase/migrations/…_init.sql             סכמה מלאה: טבלאות, RLS, RPCs, Rate limit, TTL לצ'אט
supabase/functions/_shared/rules.ts        כללי זכאות (פונקציה טהורה: מצב, מרחק, חסימה)
supabase/functions/_shared/rules_test.ts   בדיקות יחידה לכללים
supabase/functions/ping-eligibility/      בדיקה לפני פנייה (ללא יצירה, ללא דליפת נתונים)
supabase/functions/send-quick-ping/       שליחת Quick Ping (בדיקה מחדש בשרת + Push)
supabase/functions/open-chat/             פתיחת צ'אט (רק כשהרכב חונה)
supabase/functions/start-call/            תזמון שיחה + ICE + Push
app/                                      Expo / React Native (חיפוש לוחית, חניתי כאן + מחוון מרחק, Quick Ping, תיבת התראות וחסימות, TTS)
docs/PRD.md                                דרישות מוצר (PRD)
docs/PLAN.md                               תוכנית מסירה לפי שלבים
```

## סטאק חינמי ופריסה

| שירות | תוכנית | משמש ל | מצב |
|---|---|---|---|
| Supabase | Free | מסד נתונים, Auth, Edge Functions, Realtime, pg_cron | **פרוס**: פרויקט `carping` (eu-central-1) |
| GitHub Actions | חינם בריפו ציבורי | בדיקות בכל push, פריסת Edge Functions מהריפו | `.github/workflows/ci.yml` |
| Vercel | Hobby | דף נחיתה ודף הזמנה (`web/`) | מוכן לחיבור |
| Expo Push | חינם | התראות Push | בקוד |
| EAS Build | שכבה חינמית | בניית האפליקציה | לא הוגדר |

### מה עלול לעלות כסף
- **מיילים בכמות גדולה**: הכניסה היא עם קוד במייל (חינם). שולח המיילים המובנה של Supabase מוגבל מאוד ומיועד לבדיקות. לפני השקה צריך SMTP משלכם (Authentication → SMTP Settings). כרגע מחובר Brevo בשכבה החינמית (300 מיילים ביום), עם כתובת Gmail כשולח; לפני השקה עוברים לדומיין משלכם כדי שהמיילים לא יגיעו לספאם.
- **TURN לשיחות**: STUN חינמי. שרת TURN (לשיחות מאחורי NAT קשוח) בדרך כלל בתשלום או בשכבה חינמית מוגבלת.

### מגבלות של התוכנית החינמית
- פרויקט חינמי ב-Supabase נכנס להשהיה אחרי שבוע בלי פעילות. מפעילים אותו מחדש מהדשבורד.
- בארגון יש עכשיו שני פרויקטים חינמיים (`smart-menu` ו-`carping`), וזו המכסה של התוכנית החינמית.
- Vercel Hobby מיועד לשימוש לא מסחרי. לשימוש מסחרי: Vercel Pro, או חלופה חינמית כמו Cloudflare Pages או GitHub Pages לדף סטטי.

### כניסה עם מייל: הגדרה חד-פעמית בדשבורד
המשתמש מקבל מייל עם קישור **Sign in**, לוחץ עליו בטלפון, והאפליקציה נפתחת מחוברת. כדי ש-Supabase יחזיר את הקישור לאפליקציה:

1. בדשבורד של הפרויקט: **Authentication → URL Configuration** (תחת CONFIGURATION).
2. ב-**Redirect URLs** לוחצים **Add URL** ומוסיפים:
   - `carping://auth-callback` (גרסת פיתוח וגרסת חנות)
   - `exp://**` ו-`exps://**` (רק לבדיקות ב-Expo Go; `exps` כשמריצים עם `--tunnel`)
3. שומרים.

בלי הצעד הזה Supabase מפנה ל-Site URL (כברירת מחדל `http://localhost:3000`), והקישור לא נפתח.

הקישור עובד רק אם פותחים את המייל **באותו טלפון** שבו ביקשו אותו (PKCE).

**קוד במקום קישור (בהמשך):** עם שולח המיילים המובנה אי אפשר לערוך את התבניות. אחרי חיבור SMTP (Authentication → Emails → Set up SMTP) מוסיפים לתבניות **Magic link or OTP** ו-**Confirm signup** את `{{ .Token }}`, והמסך באפליקציה כבר תומך בהזנת הקוד.

### Supabase (פרוס)
- הסכמה הוחלה, ו-4 ה-Edge Functions פעילות.
- הריפו הוא מקור האמת. כדי לפרוס מחדש מהריפו:
```bash
supabase functions deploy --project-ref <project-ref>
```
- או אוטומטית: הוסיפו ב-GitHub (Settings → Secrets and variables → Actions) את `SUPABASE_ACCESS_TOKEN` ואת `SUPABASE_PROJECT_REF`. מכאן כל push לענף ברירת המחדל יפרוס את הפונקציות.

### Vercel (דף נחיתה והזמנה)
1. ב-vercel.com: **Add New → Project** ובחרו את הריפו `CarPing`.
2. **Root Directory**: `web`. **Framework Preset**: Other. בלי פקודת build.
3. אחרי הפריסה, הגדירו באפליקציה `EXPO_PUBLIC_INVITE_URL=https://<הכתובת>.vercel.app/invite`.

כל push מתעדכן אוטומטית ב-Vercel.

## הרצה מקומית

### 1. Supabase
```bash
supabase init            # אם אין עדיין supabase/config.toml
supabase start
supabase db reset        # מריץ את המיגרציה
supabase functions serve --no-verify-jwt=false
```
משתני סביבה ל-Edge Functions (לא לאפליקציה):
```bash
supabase secrets set TURN_URL=turn:turn.example.com:3478 TURN_SECRET=...   # אופציונלי
```
`SUPABASE_URL` ו-`SUPABASE_SERVICE_ROLE_KEY` מוזרקים אוטומטית לפונקציות.

### 2. בדיקות כללים
```bash
node --test supabase/functions/_shared/rules_test.ts     # Node >= 22.6
# או: deno test supabase/functions/_shared/rules_test.ts
```

### 3. אפליקציה
```bash
cd app
cp .env.example .env     # URL + publishable key מהדשבורד: Project Settings → API
npm install
npx expo start
```
בדיקת טייפים: `npm run typecheck`.

## עקרונות שחייבים לשמור עליהם
- הלקוח לא מקבל מייל או טלפון, `user_id` של אחרים, מיקום, מצב נהיגה או מרחק מדויק.
- כל החלטה על זכאות נעשית בשרת (`_shared/eligibility.ts`). אסור להסתמך על תוצאה שהלקוח מדווח.
- מפתח `service_role` לעולם לא נכנס לאפליקציה.
- ערכי `reason` לשולח הם גסים בכוונה (`unavailable` לחסימה, השעיה ועצמי).

## לא כלול בשלד (מתוכנן)
- מסך צ'אט ומסך שיחה (WebRTC) בצד הלקוח. ה-Edge וה-RLS כבר תומכים בהם.
- רקע: מיקום ו-TTS ברקע ב-iOS.
- אימות מכשיר (App Attest / Play Integrity) לפני שימוש במיקום.

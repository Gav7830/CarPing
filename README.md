# CarPing: שלד MVP

תקשורת בין נהגים לפי לוחית רישוי (כמו וואטסאפ), בלי לחשוף מספרי טלפון.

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
cp .env.example .env     # מלא URL + publishable key
npm install
npx expo start
```
בדיקת טייפים: `npm run typecheck`.

## עקרונות שחייבים לשמור עליהם
- הלקוח לא מקבל `phone`, `user_id` של אחרים, מיקום, מצב נהיגה או מרחק מדויק.
- כל החלטה על זכאות נעשית בשרת (`_shared/eligibility.ts`). אסור להסתמך על תוצאה שהלקוח מדווח.
- מפתח `service_role` לעולם לא נכנס לאפליקציה.
- ערכי `reason` לשולח הם גסים בכוונה (`unavailable` לחסימה, השעיה ועצמי).

## לא כלול בשלד (מתוכנן)
- מסך צ'אט ומסך שיחה (WebRTC) בצד הלקוח. ה-Edge וה-RLS כבר תומכים בהם.
- רקע: מיקום ו-TTS ברקע ב-iOS.
- אימות מכשיר (App Attest / Play Integrity) לפני שימוש במיקום.

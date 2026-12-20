# CarPing: ארכיטקטורה ותרשימי זרימה

## 1. עקרונות

| עיקרון | איך הוא נאכף |
|---|---|
| פרטי קשר (מייל) לעולם לא חוזרים ללקוח | המייל נשאר ב-`auth.users` (לא נחשף דרך ה-API). אין טבלה ציבורית שמכילה אותו. |
| תקשורת לפי `user_id` פנימי | `conversations`, `calls`, `quick_pings` מתייחסים רק ל-UUID פנימיים. |
| מקבל התראה לא יודע מי שלח | `list_received_pings()` מחזיר `id, kind, created_at` בלבד. Push לא כולל זהות שולח. |
| מיקום לא נחשף | `user_locations` ללא גישת קריאה ללקוח. החלטות מרחק נעשות בשרת. |
| אין אכיפה רק בלקוח | כל החלטת זכאות (מצב, מרחק, חסימה, השעיה, Rate limit) רצה ב-Edge Function או ב-RLS. |

## 2. סכמה (סיכום)

```
auth.users (מייל, פרטי כניסה)            ← לא נחשף ב-API
  └─ profiles (id, nickname, is_suspended)
       ├─ vehicles (plate 7-8 ספרות, distance_limit_m, parked_lat/lng)   owner_id
       ├─ user_locations (lat, lng, speed_mps, mode GENERATED, updated_at)   שורה אחת לכל משתמש
       ├─ blocks (id, blocker_id, blocked_id)                              ללא גישה ישירה; id אטום לביטול
       ├─ quick_pings (sender_id, vehicle_id, kind)                        INSERT רק מ-Edge
       ├─ reports (reporter_id, reported_user_id, ping_id)                 דרך RPC בלבד
       ├─ conversations (user_a < user_b) → messages (expires_at = +24h)
       └─ calls (caller_id, callee_id, status)
private.user_secrets (push_token)                                          לא ב-API
rate_limit_buckets                                                          service role בלבד
```

המימוש המלא: `supabase/migrations/20261220201552_carping_init.sql`. שם הקובץ תואם לגרסה שנרשמה בפרויקט ה-Supabase החי, כך ש-`supabase db push` לא ינסה להריץ אותו שוב.

## 3. מדיניות RLS (טבלה)

| טבלה | SELECT | INSERT / UPDATE / DELETE | הערות |
|---|---|---|---|
| `profiles` | `id = auth.uid()` | UPDATE רק `nickname` | אין טלפון, אין אימייל |
| `vehicles` | בעלים בלבד | INSERT בעלים (עד 5 לכל משתמש), DELETE בעלים, UPDATE עמודות מוגדרות | אחרים מחפשים דרך `ping-eligibility` בלבד |
| `user_locations` | אין | רק דרך RPC `report_location` | `mode` מחושב במסד: מעל 15 קמ"ש = `driving` |
| `blocks` | אין (`list_my_blocks` מחזיר רק `id` ותאריך) | רק דרך RPC: `report_ping`, `block_call_peer`, `block_conversation_peer`, `unblock_by_id` | חסימה דו-כיוונית |
| `quick_pings` | השולח רואה את מה ששלח | רק Edge (service role) | המקבל משתמש ב-`list_received_pings()` ללא זהות שולח |
| `reports` | המדווח | רק דרך ה-RPCs לחסימה ולדיווח (ping / call / chat) | 3 מדווחים שונים ב-7 ימים ⇒ השעיה אוטומטית |
| `conversations` | משתתפים | רק Edge `open-chat` | |
| `messages` | משתתפים, לא פג תוקף | משתתף, **ורק אם `chat_allowed()`** (אף צד לא נוהג, אין חסימה) | TTL 24 שעות + pg_cron כל 10 דקות |
| `calls` | משתתפים | Edge `start-call`; סטטוס דרך RPC `update_call_status` | |
| `rate_limit_buckets` | אין | service role | |

## 4. זכאות (Decision)

המקור היחיד לכללים: `supabase/functions/_shared/rules.ts` (פונקציה טהורה, נבדקת ב-`rules_test.ts`).

```
                 ┌──────────── target (plate) ────────────┐
sender location ─┤  mode = driving ? live GPS : parked    │
                 │  distance (אם יש מגבלה, ברירת מחדל 300 מ׳)│
                 │    parked  → parking spot ?? phone     │
                 │    driving → live GPS                  │
                 │  blocked / suspended / self → deny     │
                 └────────────────────────────────────────┘
   driving → allowed_kinds = DRIVING_KINDS, chat ✗, call ✗
   parked  → allowed_kinds = PARKED_KINDS,  chat ✓, call ✓
```

**חסימה דו-כיוונית:** בדיקת הזכאות בשרת (`evaluateTarget`) בודקת חסימה בשני הכיוונים, וגם `chat_allowed()` במסד. מי שנחסם מקבל `unavailable` על כל ערוץ.

ערכי `reason` שחוזרים לשולח הם גסים: `unavailable` (חסימה, השעיה, עצמי), `too_far`, `sender_location_required`, `no_reference_location`. מצב (`mode`) ומרחק מדויק **לא** נחשפים.

### Rate limits (fixed window, `consume_rate_limit`)

| מפתח | מגבלה | סיבה |
|---|---|---|
| `lookup:{user}` | 30 / 10 דק' | מניעת סריקת לוחיות (oracle של קיום) |
| `ping_from:{user}` | 20 / שעה | אנטי-ספאם כללי |
| `ping_pair:{user}:{plate}` | 3 / שעה | ציד ממוקד לרכב אחד |
| `ping_to:{plate}` | 30 / שעה | הצפה מכמה חשבונות לאותו רכב |
| `chat_open:{user}` | 30 / שעה | |
| `call_start:{user}` | 10 / שעה | |

## 5. תרשים זרימה: Quick Ping

```mermaid
sequenceDiagram
  autonumber
  actor S as שולח (App)
  participant EF as Edge: send-quick-ping
  participant DB as Postgres (RLS + RPC)
  participant EXPO as Expo Push
  actor R as בעל הרכב (App)

  S->>EF: POST {plate, kind, lat, lng} + JWT
  EF->>DB: consume_rate_limit (שולח / זוג / יעד)
  EF->>DB: טען vehicle, user_locations, blocks, profiles (service role)
  EF->>EF: decide(): mode, מרחק, חסימה, השעיה
  alt לא מורשה / kind לא תואם מצב
    EF-->>S: 403 / 409 (קוד גס בלבד)
  else מורשה
    EF->>DB: INSERT quick_pings (ללא חשיפה לנמען)
    EF->>DB: get_push_token(owner_id)
    EF->>EXPO: push {title, body, data:{kind, tts}} (ללא זהות שולח)
    EF-->>S: 200 {ok:true}
    EXPO-->>R: התראה
    alt kind נהיגה (tts=true)
      R->>R: Speech.speak(he-IL) אוטומטי
    end
  end
```

## 6. תרשים זרימה: שיחה קולית (WebRTC) + Push

הערה: השרת לא מעביר מדיה. הוא מתזמן את השיחה, מחזיר ICE, ושולח Push. המדיה עצמה P2P (ועם TURN כשאין NAT traversal).

```mermaid
sequenceDiagram
  autonumber
  actor A as מתקשר (App)
  participant EF as Edge: start-call
  participant DB as Postgres
  participant EXPO as Expo Push
  actor B as בעל הרכב (App, חונה)
  participant RT as Supabase Realtime<br/>(private: call:{id})
  participant TURN as STUN / TURN (coturn)

  A->>EF: POST {plate, lat, lng}
  EF->>DB: evaluate (חייב parked, מרחק, אין חסימה)
  EF->>DB: INSERT calls (status=ringing)
  EF->>EXPO: push "שיחה נכנסת" {call_id} (ללא זהות מתקשר)
  EF-->>A: {call_id, ice_servers (TURN credentials זמניים)}
  EXPO-->>B: התראה נכנסת
  B->>EF: RPC update_call_status(call_id, active)
  Note over A,B: ערוץ סיגנלינג פרטי call:{call_id}<br/>RLS על realtime.messages: משתתפי השיחה בלבד
  A->>RT: broadcast offer (SDP)
  RT-->>B: offer
  B->>RT: broadcast answer (SDP)
  RT-->>A: answer
  par ICE
    A->>RT: ICE candidates
    RT-->>B: ICE candidates
    B->>RT: ICE candidates
    RT-->>A: ICE candidates
  end
  A-->>TURN: STUN binding / TURN allocation (אם נדרש)
  B-->>TURN: STUN binding / TURN allocation (אם נדרש)
  A<-->B: מדיה SRTP (P2P או דרך TURN)
  Note over A,B: סיום: update_call_status(call_id, ended)
```

מבחינת פרטיות: המתקשר לא מקבל את פרטי הקשר (מייל) של בעל הרכב, ובעל הרכב לא מקבל את אלה של המתקשר. שני הצדדים מזוהים רק על ידי `user_id` פנימי בתוך השרת.

## 7. תרשים זרימה: "חניתי כאן" ו-Anti-Spam

```mermaid
flowchart LR
  A[חניתי כאן] --> B[UPDATE vehicles parked_lat/lng<br/>RLS: בעלים בלבד]
  C[נהיגה: GPS כל 30 שנ'] --> D[RPC report_location]
  D --> E[(user_locations<br/>mode = GENERATED)]
  E -->|speed > 15 km/h| F[mode = driving]
  F --> G[chat/call נחסמים<br/>ב-Edge וב-RLS]
  H[חסימה: ping / שיחה / צ'אט] --> I[RPC report_ping / block_call_peer /<br/>block_conversation_peer]
  I --> J{3 מדווחים שונים<br/>ב-7 ימים?}
  J -->|כן| K[profiles.is_suspended = true]
```

## 8. מה עדיין לא מוגן (ידוע, לשיפור)

- **זיוף מהירות**: מצב `driving` נקבע לפי `speed_mps` שמדווח הלקוח. מומלץ לאמת מהירות מול שינוי מיקום בין דגימות.
- **זיוף מיקום השולח**: המיקום של השולח מגיע מהלקוח. מומלץ לחייב App Attest / Play Integrity לפני מיקום מרחק.
- **`conversations.user_a/user_b`** חשופים לשני הצדדים כ-UUID פנימיים. אפשר להחליף לכינויים לכל שיחה.
- **Background TTS** ב-iOS לא נתמך בשלד הזה.
- **בעלים עם כמה רכבים**: מיקום הנהיגה הוא לכל המשתמש, לא לכל רכב.
- **חסימה לפי חשבון**: משתמש שפותח חשבון חדש אינו חסום. ההשעיה האוטומטית והאימות (שלב 3) מצמצמים את זה.

## 9. חסימה: זרימה

1. **ממקור ההתראה**: מסך "התראות וחסימות" ← `report_ping(ping_id, reason, block)`. השרת מזהה את השולח, והבעלים לא רואה אותו.
2. **משיחה**: `block_call_peer(call_id)`. מי שנמצא בשיחה חוסם את הצד השני, והשיחה מסתיימת (`ended`).
3. **מצ'אט**: `block_conversation_peer(conversation_id)`. `chat_allowed()` נכשל מיד לשני הצדדים.
4. **ניהול**: `list_my_blocks()` מחזיר `id` ותאריך בלבד. `unblock_by_id(id)` מבטל את החסימה.
5. **דיווח**: כל חסימה נשמרת גם ב-`reports` (עם `ping_id`, `call_id` או `conversation_id`).

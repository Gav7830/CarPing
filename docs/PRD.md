# CarPing: Product Requirements Document (PRD)

**Status:** Draft, MVP scope
**Last updated:** 2026-12-20 (slider distance limit; blocking from calls and chats)
**Related:** [docs/PLAN.md](PLAN.md), [docs/architecture.md](architecture.md)

---

## 1. Summary

CarPing lets drivers reach the owner of a car by its license plate, the way a messaging app reaches a contact. A driver who is blocking someone, leaving lights on, or who sees a door left open can send a Quick Ping to the car's owner. Phone numbers are never shown to either side.

## 2. Problem

- Drivers block each other in parking lots and have no quick, private way to reach the owner.
- Owners do not learn about lights left on, an open window, damage to the car, or a tow or enforcement action until they return.
- The usual alternatives (leaving a note, calling a number visible on a sticker) expose personal phone numbers and work poorly for the owner who is driving.

## 3. Goals (MVP)

| # | Goal | Measure of success |
|---|---|---|
| G1 | Owners can be reached by plate without anyone seeing their contact details | 0 emails or phone numbers in any client-visible response (tested) |
| G2 | Quick Pings reach the owner in seconds | p95 send-to-push under 3 s (to be measured in beta) |
| G3 | Owners control who can reach them | Distance slider and blocking (pings, chats, calls) work end to end |
| G4 | Drivers who are driving get hands-free alerts | TTS plays on arrival in the foreground app |
| G5 | Abuse is contained | Rate limits in place; auto-suspend after 3 distinct reporters in 7 days |

## 4. Non-goals (MVP)

- Chat or call UI on the client (the backend supports them; the screens come later).
- Background location and background TTS on iOS.
- Business accounts, fleet management, payments.
- Public plate directory or search by owner name.
- Vehicles outside the Israeli 7–8 digit plate format.

## 5. Users

- **Owner:** registered vehicle owner. Sets parking spot and distance limit, receives pings, and can block people who harass them.
- **Sender:** anyone with a plate and the app. May be a non-owner driver.
- **Non-registered owner:** a plate with no account. The sender sees an invite share screen.

## 6. Core Requirements

### 6.1 Identity and privacy
- R1.1 Sign-in by email (free with Supabase Auth): a one-time sign-in link that opens the app. Once a custom SMTP provider is set up, the email can also carry a code that the user types. The address stays in the auth provider and is never shown to other users.
- R1.2 No client-visible response includes a phone number, email, or another user's raw `user_id` beyond the conversation ids the caller is part of.
- R1.3 Pings expose only the ping kind and time to the owner. The sender is not identifiable.
- R1.4 Push notifications carry no sender identity.
- R1.5 Locations are stored as the latest point only, with no history, and are never readable by clients.

### 6.2 License plates
- R2.1 A plate is stored as digits only, 7 or 8 digits, with dashes and spaces removed.
- R2.2 Lookup is fast (unique index) and rate limited per user (30 per 10 min) to prevent plate enumeration.
- R2.3 A user can register up to 5 vehicles.

### 6.3 Eligibility (server-side, before any action)
- R3.1 `ping-eligibility` returns the allowed actions without creating anything. The response holds only coarse reasons.
- R3.2 Mode is `driving` when the owner's live speed is above 15 km/h and the location is fresh (within 120 s). Otherwise `parked`.
- R3.3 Parked pings are only allowed while parked; driving pings only while driving.
- R3.4 Chat and calls are allowed only while the owner is parked.
- R3.5 Distance limit, set by the owner with a slider. Default 300 m. Steps: 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000 m, and "any distance".
  - The sender must be within the limit of the parked spot (or the owner's phone if no spot is saved), or of the live GPS while driving.
  - "Any distance" skips the check.
  - Missing sender location or missing reference location fails closed.
- R3.6 Blocked senders, suspended accounts, and self-targeting all return the same generic `unavailable` reason.
- R3.7 Each send re-runs the full check on the server. Client results are not trusted.

### 6.4 Quick Pings
- R4.1 Parked kinds: blocked, lights on, window open, scratched or hit, parking officer or tow.
- R4.2 Driving kinds: turn signal on, lights off, door or trunk open. These are spoken automatically on the owner's device (Hebrew TTS).
- R4.3 Anti-spam limits:
  - 20 pings per sender per hour.
  - 3 pings per sender to the same plate per hour.
  - 30 pings per plate per hour, from any sender.
- R4.4 A Quick Ping is stored. The owner sees its kind and time in an inbox, and can block the sender and report it.

### 6.5 Chat and calls
- R5.1 Chat is opened only while the owner is parked. Messages expire after 24 hours.
- R5.2 Chat is blocked at the database level while either participant is driving, and while a block exists in either direction.
- R5.3 Voice calls use WebRTC. The server schedules the call, sends the incoming-call push, and issues short-lived TURN credentials. Media is peer-to-peer where possible.
- R5.4 Signaling runs on private Realtime channels, limited to the two participants.

### 6.6 Block and report
- R6.1 A user can block a person who harasses them, from a received ping, an incoming or active call, or a chat. The blocked person is never told, and the blocker never learns the other person's identity.
- R6.1a A block works in both directions: the blocked person cannot send pings, open chats, or call the blocker. Any open call is ended and any open chat stops working at once.
- R6.1b Every block is also a report for review. Blocks can be undone from the "blocked" list, which shows only an opaque number and the date.
- R6.1c Blocking is per account. A person who opens a new account is not blocked by the old block; repeated abuse is handled by reports and auto-suspension.
- R6.2 Three distinct reporters within 7 days suspend the account automatically. Suspension is reviewed by an operator (process to define).

### 6.7 Registration and invites
- R7.1 If a plate is not registered, the sender sees an invite share screen. The invite text contains no personal data.

## 7. User Flows

**Quick Ping (parked car):** Sender enters plate → app calls `ping-eligibility` → shows allowed parked kinds → sender taps "lights on" → `send-quick-ping` re-checks → owner gets a push and sees the ping.

**Driving alert:** Owner's app reports location every 30 s. Owner speed goes above 15 km/h → mode becomes driving. A sender taps "door open" → owner's device speaks it in Hebrew on arrival.

**Not registered:** Sender enters plate → `not_registered` → share invite.

**Call (parked):** Sender taps call → `start-call` checks eligibility → owner gets an incoming-call push → on accept, SDP and ICE go over a private channel and media flows peer-to-peer or through TURN.

## 8. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Security | Service-role key never in the client. Least-privilege grants plus RLS on every table. |
| Privacy | No contact details (email, phone), sender identity, or raw locations exposed. Locations overwritten, never historized. |
| Performance | Eligibility and send under 500 ms server time (to verify). |
| Availability | Managed Supabase; push depends on Expo Push. |
| Compliance | Israeli privacy law review required before launch (see Open Questions). |
| Cost | Free tiers first: Supabase Free, GitHub Actions, Vercel Hobby, Expo Push. Known paid items: TURN relay; a custom SMTP provider at production email volume (free tiers exist). |
| Localization | Hebrew UI, RTL. |
| Platforms | iOS and Android via Expo. |

## 9. Success Metrics (first 90 days after beta)

- Quick Pings sent per active owner per month.
- Share of pings delivered (push acknowledged by the device).
- Blocks and reports per 1,000 pings (abuse signal).
- Share of new users who register a vehicle within 24 hours of sign-up.

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Speed or location spoofing | Wrong mode or distance decisions | Plan a cross-sample speed check and device attestation (PLAN phase 3) |
| Plate enumeration | Privacy leak | Lookup rate limit; generic responses |
| Harassment by many accounts | Owner annoyance | Per-plate rate limit, block, auto-suspend |
| Harasser opens new accounts | Blocks do not carry over | Auto-suspend, account verification (Phase 3), and per-plate limits |
| iOS background limits | Driving TTS only in foreground | Set expectations; evaluate native options later |
| Privacy regulation | Launch delay | Legal review before beta |
| Distance limit misread as a sender-side setting | Feature mismatch | Confirm with product (Open Question 1) |

## 11. Open Questions

1. Confirm that the distance limit is an owner setting (current implementation: slider, default 300 m) and not a sender setting.
2. Does a parked car's chat stay open after the owner leaves (currently: chat expires after 24 h)?
3. Who operates the suspension review, and what is the appeal process?
4. Target launch markets and whether plates from other countries are needed.
5. Retention: are ping records kept after 30 days? (Currently kept with no automatic deletion.)
6. ~~Sign-in method~~ Decided 2026-12-20: email sign-in link (free, works with Supabase's default templates); email code once custom SMTP is set up. Phone SMS was dropped because it needs a paid SMS provider.

## 12. Out of Scope Decisions (recorded)

- Conversations expose internal UUIDs to both participants. Per-conversation pseudonyms are a later improvement.
- Driving mode is self-reported from device speed in the MVP.

# CarPing: Delivery Plan

**Status:** Draft
**Last updated:** 2026-12-20 (slider distance limit; blocking from calls and chats)
**Related:** [docs/PRD.md](PRD.md), [docs/architecture.md](architecture.md)

This plan is phased by milestone, not by calendar date. Durations are left for the team to estimate once owners are assigned.

## Current state (done in skeleton commit `1f0e894`)

- Database schema, RLS, least-privilege grants, rate limit, chat TTL, plate normalization, auto-suspend. Verified on local Postgres 16.
- Edge Functions: `ping-eligibility`, `send-quick-ping`, `open-chat`, `start-call`.
- Pure eligibility rules with 14 unit tests passing.
- Expo app skeleton: auth, plate search with invite, "I parked here", distance slider (50 m to any, default 300 m), Quick Ping sending, inbox with block and unblock, Hebrew TTS on driving alerts. Typechecks.
- Blocking from pings, calls and chats, in both directions, with an opaque block list. Verified on local Postgres.
- Architecture diagrams (Quick Ping, WebRTC + Push).

Not yet verified: Edge Functions running on Supabase (no Deno in the build environment), the app on a device, and the Realtime signaling policy.

## Phase 0: Environment and verification

Progress (2026-12-20): 0.1 partly done (one free project `carping`, no staging or production yet), 0.2 done (migration applied, cron job present), 0.3 and 0.7 done in `.github/workflows/ci.yml`, 0.4 deployed and smoke-tested live (each function boots, rejects the anon key with its own `unauthorized`, answers CORS preflight). A signed-in end-to-end test is still open: it needs the Redirect URL setting (README), a device build, and a test inbox.

Progress (2026-12-21): signed-in test on a real Android phone in Expo Go passed: email-link sign-in (PKCE), add vehicle, "parked here", location reporting every 30 s, plate lookup (not registered / own plate), distance slider saved (500 m). Done along the way:
- App moved to Expo SDK 58 (the store Expo Go runs only the latest SDK).
- Custom SMTP through Brevo free tier (300 emails/day, sender is a verified Gmail address); Supabase email limit raised from 2/h to 30/h. Before launch: own domain with DKIM/DMARC, or mail lands in spam.
- In Expo Go the sign-in link returns to `exp(s)://<dev server>/--/auth-callback`, built from the bundle URL (Expo Go reports `executionEnvironment` as `bare`, so `Linking.createURL` gave `carping://`).
- Push registration no longer throws where push is unavailable (Expo Go on Android since SDK 53).
Still open: ping between two users, inbox and block flow (doable on one phone with a second `+alias` email), push and TTS on a development build.

| # | Task | Done when |
|---|---|---|
| 0.1 | Create Supabase projects: dev, staging, production | Three projects, keys stored in a secrets manager |
| 0.2 | Run migration in dev with `supabase db reset` | Migration applies cleanly; pg_cron job exists |
| 0.3 | Run `rules_test.ts` in CI (Deno or Node) | CI fails on rule regressions |
| 0.4 | Deploy the four Edge Functions to dev and smoke test with curl | Each returns the documented status codes |
| 0.5 | Enable Realtime private channels and add the `realtime.messages` policy | Two test users can exchange a broadcast; a third cannot |
| 0.6 | Create EAS project, fill `extra.eas.projectId` | Dev build installs on one iOS and one Android device |
| 0.7 | Set up CI: typecheck app, lint SQL, run rules tests | Green pipeline on every PR |

## Phase 1: Core MVP (Quick Pings, registration, owner controls)

| # | Task | Notes |
|---|---|---|
| 1.1 | Email link sign-in end to end on a device, including profile creation; add `carping://auth-callback` to Redirect URLs | Verify the email is never returned by any endpoint |
| 1.2 | Vehicle registration with the 5-vehicle limit | Duplicate plate returns a clear message |
| 1.3 | Owner: "I parked here" and distance slider (50 m to any, default 300 m) | Slider saves once per gesture; server enforces the chosen limit |
| 1.4 | Owner: location reporting in the foreground every 30 s | Mode switches to driving above 15 km/h |
| 1.5 | Sender: plate search, eligibility, Quick Ping send | All reasons shown in Hebrew |
| 1.6 | Owner: receive push, see pings via `list_received_pings` | No sender field exists in any response |
| 1.7 | Owner: inbox of received pings; block sender and report (`report_ping`); blocked list with unblock | Blocked sender gets `unavailable` on every channel |
| 1.8 | Hebrew TTS on driving alerts (foreground) | Spoken within 1 s of push arrival |
| 1.9 | Invite share screen for unregistered plates | Share text has no personal data |
| 1.10 | Error and empty states, loading states, RTL review | Reviewed on both platforms |

**Exit criteria:** an internal beta of about 20 users can exchange pings across the app, with all automated checks green.

## Phase 2: Chat and voice calls

| # | Task | Notes |
|---|---|---|
| 2.1 | Chat screen using `open-chat`, realtime message updates | Expired messages disappear without a refresh |
| 2.2 | Block chat in the UI while the owner is driving, and show why | Matches the DB rule |
| 2.3 | Call screen: incoming-call push, accept or reject via `update_call_status` | Works from a closed app (push tap opens call) |
| 2.4 | WebRTC: SDP and ICE over Realtime, TURN configured (coturn or managed) | Call connects on mobile data across NAT |
| 2.5 | Call quality and failure handling, call history with status only | Missed calls recorded as `missed` |
| 2.6 | Load test: `start-call` and `open-chat` under expected beta load | Rate limits return 429 correctly |
| 2.7 | Block button on the call and chat screens (`block_call_peer`, `block_conversation_peer`) | Open call ends; chat stops for both sides |

**Exit criteria:** two beta users complete a text chat and a voice call from different networks.

## Phase 3: Hardening and trust

| # | Task | Notes |
|---|---|---|
| 3.1 | Speed cross-check: derive speed from consecutive positions and flag large gaps | Reduces spoofed "parked" or "driving" |
| 3.2 | Device attestation (App Attest, Play Integrity) before location-based decisions | Blocks scripted clients |
| 3.3 | Per-conversation pseudonyms replacing shared internal UUIDs | Addresses architecture risk |
| 3.4 | Operator tooling: review suspensions, unsuspend, view reports | Process defined in PRD Open Question 3 |
| 3.5 | Data retention job: delete pings and reports after the agreed period | Pending PRD Open Question 5 |
| 3.6 | Security review and penetration test of RLS and Edge Functions | Findings closed or accepted in writing |
| 3.7 | Privacy review (Israeli law) and privacy policy | Sign-off before public launch |

**Exit criteria:** security review closed, privacy sign-off received.

## Phase 4: Launch

| # | Task | Notes |
|---|---|---|
| 4.1 | Background location (expo-task-manager) and its store review | Needed for driving mode without the app open |
| 4.2 | Background TTS evaluation on iOS (native options) | Decide: ship, defer, or accept limitation |
| 4.3 | Monitoring: Edge Function errors, push delivery rate, rate-limit hits | Alerts routed to the on-call owner |
| 4.4 | App store assets, onboarding, Hebrew copy review | |
| 4.5 | Staged rollout: beta, then a limited public release by city | Rollback plan rehearsed |

## Milestones at a glance

```
Phase 0  Environment & verification ──► Phase 1  Core MVP ──► Phase 2  Chat & calls
                                                          │
                                         Phase 4  Launch ◄── Phase 3  Hardening & trust
```

Phase 3 can start in parallel with Phase 2 for items 3.1, 3.5, and 3.7.

## Dependencies and critical path

- Phase 1 needs a deployed Supabase dev project (0.1–0.4).
- Phase 2 calls need Realtime policy (0.5) and TURN (2.4).
- Phase 4 store submission needs Phase 3 privacy sign-off (3.7).

## Risks to the plan

| Risk | Effect on plan | Response |
|---|---|---|
| Supabase features behave differently from the local test setup | Rework in Phase 0 | Verify each migration on dev before staging |
| TURN costs or latency higher than expected | Call quality problems | Start with a managed TURN provider; revisit with usage data |
| Store review rejects background location | Phase 4 slips | Prepare justification and fallback (foreground only) |
| Privacy review requires design changes | Phase 3 work added | Start the review in Phase 1 |

## Decisions needed before Phase 1 ends

1. Distance filter owner setting, confirmed (PRD Open Question 1).
2. Chat lifetime after the owner leaves (PRD Open Question 2).
3. Suspension review owner (PRD Open Question 3).

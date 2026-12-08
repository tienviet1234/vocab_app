# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Students (primary):** Vietnamese primary-school children, about 6–11 years old, learning English at a language center. They mostly use a phone (≈390px wide), at home after class, sometimes at the center. Many read Vietnamese still slowly and English barely; they join a class with the teacher's join code and a username (no email).
- **Teachers:** teachers of the center. They put each lesson day's words up for the class, check who studied what (student × day monitoring), see sorting mistakes, and project the class leaderboard on the classroom TV during lessons (confirmed 08/12/2026).

## Product Purpose

"Sổ Từ" is the class's vocabulary notebook: words are organised by LESSON DAY (not by topic), the teacher's list plus each student's own notebook words (asked to compile, not memorised at the oral check, not understood in homework). Students learn and review them with spaced repetition (Leitner boxes; "đã thuộc" = box ≥ 4), listening questions, part-of-speech sorting and a 60-second speed review. Success = children come back on their own between lessons and the teacher can see it.

## Positioning

- Tied to the real class: the words are exactly what the teacher taught that day, and the teacher sees every student's work per day.
- Rewards are EARNED only by learning: blind boxes with original mascots (17, with rarities) and ⭐ points worked out by the server from real answers. Nothing is ever sold for money.

## Operating Context

- Student: short sessions on a phone at home; Vietnamese UI; English audio through the browser's own speech voice.
- Teacher: laptop at home or at the center; the leaderboard is shown full screen on the classroom TV, read by the whole class from their seats.
- Hosting is free tier (Render sleeps; a GitHub cron keeps it awake 06:00–22:00), so first loads can be slow.

## Capabilities and Constraints

- ⭐ points: computed on the server from saved answers (word right the first time that day 10, again 2; sorting 5 / 1; speed round 1 per right answer, max 100/day). Never negative, totals never reset to 0; this week's points are shown beside the total.
- Daily goal: 3 choices — 🐣 Nhẹ nhàng 50 · 🐰 Vừa sức 100 · 🐯 Chăm chỉ 200 ⭐.
- Class leaderboard: whole class listed, ON by default, the teacher can turn it off.
- No student data (names, answers, voices, images) goes to third-party services.
- Undecided: image source for words (phase 10); extra blind-box rewards.

## Brand Commitments

- Name "Sổ Từ", the 🎁 app icon (`public/icon.svg`), the 17 original mascots (`server/src/utils/mascots.ts`, drawn in `src/features/boxes/MascotArt.tsx`).
- Original product: never copy Parroto, Memrise or any other app's branding or UI.
- Voice: warm, simple Vietnamese addressed to the child ("em"); the teacher is "cô".

## Evidence on Hand

- Real product, live since 04/12/2026; no testimonials, usage numbers or press — do not invent any.

## Product Principles

1. Learning earns everything; money buys nothing.
2. Motivate without shaming: no minus points, no reset, everyone appears on the board, effort this week is visible next to the total.
3. A child must understand each screen in seconds: big targets, few words, pictures and numbers they can read.
4. Numbers are honest: the server computes them from real answers; the device never sends points.
5. The teacher stays in control of what the class sees.

## Accessibility & Inclusion

- Young readers: large type, high contrast, touch targets ≥ 44px, emoji + words rather than words alone.
- The leaderboard must be readable from the back of a classroom on a TV.
- Respect `prefers-reduced-motion` for every celebration animation.

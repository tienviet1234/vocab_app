---
version: 1
slug: "src-features-points-leaderboardpage-tsx"
primary_target: "src/features/points/LeaderboardPage.tsx"
related_targets: ["src/features/points/DailyGoalCard.tsx"]
---

# Bảng thi đua lớp (class leaderboard) + mục tiêu ngày

Scope: student/teacher leaderboard page with a full-screen TV mode, the daily-goal card, today's ⭐ on finish screens. Visitor mode: Operate (TV mode reads like a wall display).
Audience/job: children 6–11 on phones check their place and this week's effort; the teacher projects the whole class on the classroom TV.
Constraints: whole class always listed; totals never drop; nobody shamed (equal tiles, no "last place" styling); teacher can hide it from students; readable from the back of a classroom; reduced motion respected.

## Direction contract

THESIS: The classroom wall chart made live — every child owns an equal tile, a podium crowns the top 3. Refuses the app-store ranked list where one winner shines and the bottom rows read as "last".
OWN-WORLD: Incumbent Sổ Từ world raised to Committed colour: the board sits on a deep brand-purple field (felt board); tiles are white 16px-radius stickers; Nunito 900 numerals; podium blocks in sun gold / silver / coral bronze; this-week gains are mint stickers set at a slight tilt; 🌟 Ngôi sao tuần badge in sun; mascots (MascotArt) are the avatars, a silhouette for children with none yet.
STORY: The child finds their own tile instantly (pinned and outlined), sees the total that never goes down and the week's gain beside it, and wants a bigger sticker next week. The teacher presses 📺 and the whole class appears at once.
FIRST VIEWPORT: Phone 390px — title row (class, week range), my tile pinned as a wide strip, podium of 3 (1st centre and tallest, 72px mascots), then the rest as a 2-column tile grid. TV — full-screen purple field: podium on the left third (mascots ~16vh), right two thirds a tile grid sized so every student fits without scrolling (numerals ≥ 3vh), header strip with class name + week, auto-refresh every minute, Esc / button to leave.
FORM: Structure "Bảng thi đua lớp" (position 1 of 7 on the ordered list) with the user's steer "thêm bục cho top 3"; seed key 502290a8. Signature interaction: on open, totals count up from 0 (ease-out), podium blocks rise, week stickers stamp on in a short stagger; one orchestrated moment, none on refresh.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

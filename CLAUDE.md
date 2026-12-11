# CLAUDE.md — Sổ Từ (vocab_app)

App học từ vựng **độc lập** (không gắn LMS app_edu — người dùng yêu cầu tách riêng). Xem `README.md` cho cách chạy và bảng tiến độ.

## Giao tiếp
- Giải thích bằng **tiếng Việt**; code, tên biến, comment bằng **tiếng Anh**. Chữ hiện cho người dùng bằng tiếng Việt.
- Người dùng chính là học sinh tiểu học: câu chữ ngắn, gọi "em", nút to.

## Quy ước
- Màu chỉ lấy từ `C` (`src/constants/colors.ts`), không hardcode hex trong component.
- Dùng `Btn`, `Card`, `Field`, `Alert` ở `src/components/ui.tsx` thay vì tự viết.
- Nút ghi dữ liệu đi qua `useSubmit()` (`src/lib/useSubmit.ts`): khóa bằng ref, hai cú bấm liền nhau không gửi hai lần. Chỉ báo thành công SAU khi server xác nhận.
- Mọi chỗ gia hạn đăng nhập đi qua `refreshSession()` (`src/lib/api.ts`). Server chỉ cho dùng mỗi refresh token 1 lần, nên gọi song song là bị văng ra.
- Quy tắc có nhiều trường hợp biên phải viết thành **hàm thuần có test**: server ở `server/src/utils/*Rules.ts`, máy ở `src/business/*.ts`. Quy tắc dùng chung (VD tên đăng nhập, mã lớp) thì máy import thẳng file của server, không chép thành 2 bản.
- API theo REST, danh từ số nhiều: `/api/classes`, `/api/class-memberships`, `/api/auth/sessions`. Trả về qua helper ở `server/src/utils/response.ts`, controller bọc `asyncHandler`, body kiểm bằng Zod (`server/src/schemas`).
- Server kiểm quyền ở MỌI route. Giáo viên chỉ đụng lớp của mình; học sinh chỉ đụng dữ liệu của mình. Mỗi quy tắc quyền mới cần có ca test tích hợp trong `server/src/api.int.test.ts`.

## Học & ôn (đợt 3)
- Lịch ôn CHỈ do server tính (`server/src/utils/srsRules.ts`, có test): máy chỉ báo đúng/sai. Đúng nhiều lần trong 1 ngày chỉ lên 1 hộp; sai luôn về hộp 1. `MASTERED_BOX` = 4 là "đã thuộc" — đợt 4 (hộp mù) và đợt 5 (giám sát) dựa vào định nghĩa này, đổi thì đổi cả 2.
- Ngày "hôm nay" ở server theo giờ Việt Nam (`dayInZone`), KHÔNG theo UTC.
- Mỗi câu trả lời có `answerId` riêng; server ghi `ReviewLog` (khóa duy nhất) TRƯỚC rồi mới cập nhật hộp → gửi lại / gửi trùng không bị tính 2 lần. Máy giữ câu chưa gửi ở `localStorage` (`src/lib/reviewQueue.ts`) tới khi server xác nhận. Dòng "đang chờ lưu" chỉ hiện khi gửi bị kẹt, không nhấp nháy mỗi câu.
- Từ cô ghi vào sổ học sinh: học sinh chỉ xem (`canWriteVocab` + `createdBy`).

## Bảo mật / trẻ em
- Mật khẩu: bcrypt, `select: false`, không ai xem được, chỉ đặt lại (giáo viên đặt lại cho học sinh trong lớp).
- Học sinh không cần email. Không thu thập thêm thông tin cá nhân của trẻ nếu không thật cần.
- Hộp mù chỉ kiếm được bằng việc học. **Không bao giờ bán hộp/vật phẩm bằng tiền**, không có cơ chế mua may rủi.

## Theo dõi (đợt 5)
- Mọi con số của màn "📊 Theo dõi" tính ở `buildMonitoring` (`server/src/utils/monitoringRules.ts`, có test); controller chỉ gom dữ liệu: nhật ký trả lời được GỘP trong MongoDB theo (em, từ) và (em, ngày) — đừng tải nguyên `ReviewLog` về (lớn dần theo năm).
- Ô "xong" = cùng định nghĩa phát hộp thường (đúng mọi từ ≥ 1 lần, gồm sổ riêng); "đã thuộc" = `MASTERED_BOX`. Đổi định nghĩa ở 1 nơi thì đổi cả hai.
- Chỉ tính học sinh ĐANG trong lớp; em đã rời lớp không vào bảng, không vào "từ hay sai".

## Hộp mù (đợt 4)
- Quy tắc phát hộp + chọn linh vật CHỈ ở server (`server/src/utils/rewardRules.ts`, có test): hộp thường = mọi từ của 1 ngày học (từ cô + sổ em) đã trả lời ĐÚNG ≥ 1 lần, chỉ ngày CÓ từ của cô (chặn tự tạo ngày 1 từ để lấy hộp); hộp hiếm = mỗi 3 ngày học liền. Mỗi thành tích 1 hộp (khóa duy nhất `studentId + key`); bóc 2 lần ra cùng 1 linh vật.
- Kiểm tra phát hộp chạy sau mỗi câu trả lời; lỗi ở đó KHÔNG được làm mất câu trả lời (đã lưu trước), câu sau kiểm lại.
- Linh vật ở `server/src/utils/mascots.ts` (dùng chung máy + server) — không đổi/xóa `id` đã phát. Tỉ lệ `ODDS` hiện công khai cho học sinh; đổi tỉ lệ thì đổi cả test.

- Bộ sưu tập (11/12, `server/src/utils/collectionRules.ts`, dùng chung, có test): 17 linh vật chia 4 bộ (🌱 Khu vườn nhỏ · 🐾 Bạn thú cưng · ☁️ Bầu trời · 👑 Lâu đài chữ), mỗi linh vật đúng 1 bộ. Gom đủ 1 bộ → mở KHUNG ảnh đại diện; em tự chọn đeo (`PUT /me/avatar-frame`, `User.avatarFrame`), server từ chối khung của bộ chưa đủ (`frameProblem`). Khung hiện ở mọi chỗ `MascotAvatar` (bảng thi đua, bục, chiếu TV, trang hộp). Thêm linh vật MỚI thì phải xếp vào 1 bộ (test bắt) — bộ đã đủ của em có thể thành chưa đủ, khung đó tự thôi hiện (`wornFrame`). Không đổi `id` bộ. Màu khung: `FRAME` ở `colors.ts`.

## Phiên âm & loại từ (đợt 6)
- Từ điển nằm SẴN trong app (`server/data/dictionary.tsv.gz`, ~236.000 mục), không gọi dịch vụ ngoài (dữ liệu trẻ em). Dựng lại bằng `cd server && npx tsx src/scripts/buildDictionary.ts <thư mục tải>` rồi commit file .gz. Nguồn: ipa-dict en_US + Britfone (MIT) + WordNet 3.0; KHÔNG dùng ipa-dict en_UK (GPL). Giấy phép ở `server/data/LICENSES.md`.
- Mọi quy tắc đổi phiên âm/loại từ ở `server/src/utils/dictionaryRules.ts` (có test, máy dùng chung). ipa-dict không xếp cách đọc theo độ phổ biến: từ thông dụng mà bản đầu là kiểu Anh thì thêm vào `US_PREFERRED_VARIANT` (VD tomato, either, vase) + test, rồi dựng lại từ điển và so `diff` chỉ đổi đúng các dòng đó.
- Lưu từ: trường KHÔNG gửi = server tự điền; gửi '' / [] = giữ trống (giáo viên cố ý xóa). "Điền còn trống" chỉ điền ô trống, không bao giờ ghi đè; học sinh chỉ điền từ chính em ghi.
- Nút "✨ Điền phiên âm…" chỉ đếm từ mà từ điển ĐIỀN ĐƯỢC (`fillableWords`, cùng `fillEmptyDetails` với server). Britfone chỉ có ~15.000 từ Anh-Anh, đếm mọi ô trống thì nút hiện mãi mà bấm không điền được gì.
- Màn Học: phiên âm chỉ hiện khi từ tiếng Anh đã ở trên màn (thẻ từ mới, câu "nghĩa của từ", tự chấm, sau khi trả lời) — KHÔNG hiện dưới nghĩa (lộ đáp án).
- Ô gõ từng từ: lưu xong chỉ xóa ô nếu nội dung vẫn là từ vừa lưu (gõ từ tiếp theo trong lúc chờ không bị mất); chỉnh tay phiên âm gắn với ĐÚNG 1 từ (`touchedFor`), không mang sang từ sau.

## Xếp loại từ & nhóm từ (đợt 7)
- Bài xếp loại từ do SERVER chấm (`gradeSort`, `server/src/utils/posSortRules.ts`, có test); máy dùng cùng hàm chỉ để báo đúng/sai ngay. Đúng = 1 trong các loại từ của từ nằm trong hộp của lớp ("water" n + v: hộp nào trong 2 cũng đúng). Từ không có loại từ thuộc hộp nào thì không có trong bài, tab của cô nêu tên các từ đó. Lần sai đầu tiên chỉ gửi 1 câu trả lời; từ quay lại cuối bài để em làm lại nhưng lần làm lại KHÔNG gửi.
- Câu trả lời đi chung hàng chờ với bài học (`src/lib/reviewQueue.ts`, `kind: 'sort'` → `POST /pos-sort-answers`): mất mạng vẫn giữ trên máy, gửi lại an toàn nhờ `answerId` riêng (trùng thì server trả kết quả lần đầu).
- Đổi hộp của lớp không chấm lại câu đã làm. Báo cáo chỉ tính học sinh ĐANG trong lớp.
- Nhóm từ: CHỈ em chủ nhóm (đang trong lớp) được ghi; cô chỉ xem (`canReadGroups`/`canWriteGroups`, `groupRules.ts`). Thêm từ dùng `$addToSet` và kiểm lại giới hạn ngay trong lệnh ghi. Xóa từ vựng thì `$pull` từ đó khỏi mọi nhóm. Tên nhóm kiểm ngay khi gõ bằng đúng hàm của server (`groupNameProblem`).
- Trang lớp của cô tải lại chi tiết lớp mỗi lần đổi tab (app tắt tải lại khi quay về cửa sổ) — không thì em vừa vào lớp không hiện ở ô chọn học sinh. "Đăng xuất" phải xóa bộ nhớ đệm React Query: trang cô và trang em dùng chung khóa `['class', id]`/danh sách lớp, máy dùng chung mà không xóa thì người đăng nhập sau thấy dữ liệu người trước, cô vào sau em thì trang vỡ (kịch bản `sorting` bước L1).

## Nghe, từ khó, ôn nhanh (đợt 8)
- Giọng đọc = Web Speech API của trình duyệt (`src/lib/speech.ts`, chọn giọng `pickVoice` ở `business/speech.ts`, có test): ưu tiên đúng giọng Mỹ/Anh theo ô "Phiên âm" của máy ("Cả hai" đọc giọng Mỹ), rồi giọng cài trên máy. Không ghi âm, không gửi gì của học sinh. Máy không có giọng tiếng Anh → không có câu nghe, không có nút "🎧 Nghe & gõ".
- Câu nghe (`listenChoose` nghe → chọn nghĩa, `listenType` nghe → gõ từ) là câu trả lời bình thường (`/reviews`, đổi hộp Leitner). Buổi thường xen ~30% câu nghe cho từ đã gặp (box ≥ 1); `?listen=1` = toàn câu nghe. Câu hỏi của 1 bước cố định khi đã hiện (WeakMap theo bước) — giọng tải muộn không đổi câu đang làm; chỉ "🔇 Em không nghe được lúc này" đổi câu đó sang kiểu thường và tắt câu nghe cho cả buổi. Khi tắt câu nghe, `buildQuestion` rút số ngẫu nhiên y như trước (test).
- Từ khó (`isDifficult`, `srsRules.ts`): sai ≥ 2 lần, sai ≥ 1/3 số lần trả lời, chưa thuộc. Trả lời đúng nhiều lần thì tự rời danh sách. `?mode=difficult`.
- Ôn nhanh 60 giây (`speedRules.ts` server, `business/speedRound.ts` máy, cùng `isSpeedAnswerRight`): chỉ từ em đã học (box ≥ 1) có nghĩa, đáp án sai lấy từ mọi từ của lớp; cần ≥ 4 từ. Cả lượt gửi 1 lần qua hàng chờ (`kind: 'speed'` → `POST /speed-rounds`), server CHẤM LẠI từng câu theo id từ (từ đã xóa/không thấy được thì bỏ qua), lưu `SpeedRound`. KHÔNG đổi hộp Leitner (vội mà sai không được kéo từ đã thuộc về hộp 1). Kịch bản trình duyệt dùng `page.clock` để tua giờ.
- Kịch bản trình duyệt: mọi trang gắn `speechStub` (`scripts/e2e/helpers.mjs`) — ghi lại từ app đọc vào `window.__spoken`; `answerCurrent` trả lời được cả câu nghe.

## Điểm ⭐, mục tiêu ngày, bảng thi đua (đợt 9)
- ⭐ do SERVER TÍNH LẠI từ câu trả lời đã lưu (`utils/pointsRules.ts`, có test; `pointsController.ts`) — máy không bao giờ gửi điểm. Học: 1 từ đúng lần đầu trong ngày 10, đúng lại 2; xếp loại 5/1; ôn nhanh 1/câu đúng, tối đa 100/ngày. Sai = 0, không trừ. Tổng KHÔNG BAO GIỜ về 0 (chủ app chọn 08/12); tuần (từ thứ Hai) hiện cạnh tổng. Đổi luật ở `pointsRules.ts` là mọi điểm cũ tính lại theo luật mới.
- Bảng thi đua (`GET /classes/:id/leaderboard`, `features/points/LeaderboardPage.tsx`): CẢ LỚP, chỉ đếm điểm trong lớp đó; bật sẵn (`Class.leaderboardOn`), giáo viên ẩn được — học sinh khi đó nhận `students: []`. Bục cho 3 bạn đầu (bạn 0 ⭐ không lên bục, đồng điểm cùng hạng — `podiumOf`), mọi bạn khác 1 ô BẰNG NHAU (không tô "cuối bảng"). Ảnh = linh vật hiếm nhất em đã mở (`avatarMascot`). `?tv=1` = chiếu TV toàn màn hình (chỉ giáo viên), lưới tự chia (`tvGrid`) để cả lớp vừa 1 màn hình, tự tải lại mỗi phút, Esc thoát. Tên trên TV/ô điện thoại = 2 chữ cuối (`shortName`), tên đầy đủ ở nhãn.
- Mục tiêu ngày (`User.dailyGoal`, `PUT /me/daily-goal`): 50/100/200 ⭐, đếm MỌI lớp (`GET /me/points`). Thẻ `DailyGoalCard` ở trang chủ + trang lớp; màn kết thúc (học, xếp loại, ôn nhanh) hiện ⭐ hôm nay SAU khi mọi câu đã lưu (`TodayStars`).
- Thiết kế: `PRODUCT.md`, hướng thiết kế bảng ở `.impeccable/surfaces/`, màu bảng ở `BOARD` (`constants/colors.ts`). Hiệu ứng mở bảng 1 lần (đếm số, bục mọc lên, nhãn tuần "dán" vào), tắt khi máy chọn giảm chuyển động. Kịch bản trình duyệt `scripts/e2e/points.mjs` (24 em, đối chiếu API, TV 1080p/720p).

## Hình cho từ (đợt 10)
- CHỈ giáo viên của lớp gắn hình (cả từ trong sổ riêng học sinh); học sinh không gắn được, kể cả từ của mình — server chặn (`PUT /vocab-words/:id {emoji}` → 403 với học sinh; `wordImageController.ts`). 2 nguồn: emoji (`VocabWord.emoji`, gợi ý bằng bảng `suggestEmoji` ~450 từ, bỏ "a/an/the", số nhiều) và ảnh tải TỪ MÁY. KHÔNG nhận link ảnh trên mạng (chủ app chọn 08/12 — dữ liệu trẻ em, không gửi ra ngoài). Có ảnh thì hiện ảnh, không thì emoji.
- Ảnh thu nhỏ TRÊN MÁY trước khi gửi (`lib/imageShrink.ts`: vừa 320px, WebP, Safari cũ → JPEG; ~20 KB), lưu NGAY TRONG MongoDB của app (`WordImage`, Buffer, tự có trong sao lưu). Server kiểm tra lại bằng byte đầu (`sniffImageType`: WebP/JPEG/PNG — không SVG), tối đa 60 KB, 1.500 ảnh/lớp. Quy tắc ở `server/src/utils/imageRules.ts` (dùng chung, có test). Ảnh không bao giờ sửa: thay ảnh = bản mới (bản cũ xóa), xóa từ = xóa ảnh.
- `<img>` không gửi được đăng nhập → địa chỉ ảnh có CHỮ KÝ (`utils/imageSign.ts`, HMAC theo `JWT_ACCESS_SECRET`; đổi secret = địa chỉ cũ hết hiệu lực, máy tải lại). Sai chữ ký = 404 như không có ảnh. `Cache-Control: private, immutable` — trình duyệt giữ ảnh cũ trong bộ nhớ đệm kể cả sau khi gỡ (kịch bản thử phải `cache: 'no-store'`).
- Hiện ở 3 chỗ: danh sách từ (ô 52px, cả nhóm từ), thẻ từ mới + phần đáp án, câu mới "👀 Nhìn hình chọn từ" (`pictureChoose`, `quiz.ts`, có test): ~35% số câu của từ có hình, LUÔN với từ có hình mà chưa có nghĩa (thay cho tự chấm); đáp án sai khác nghĩa VÀ khác emoji. Chỉ từ có hình mới rút thêm số ngẫu nhiên → buổi không hình y như trước. Nhãn đọc màn hình của hình trong câu hỏi trung tính ("Hình minh họa…"), không nói ra từ.
- Kịch bản trình duyệt `scripts/e2e/pictures.mjs` (ảnh 1600×1200 thật → 320×240 ~19 KB); `answerCurrent(p, right, words, pictures)` trả lời được câu hình (`pictures` = { emoji hoặc id ảnh: từ }).

## Bài tập & nhắc hạn (đợt 11)
- Giáo viên giao theo NGÀY HỌC, 6 loại (`server/src/utils/homeworkRules.ts`, dùng chung, có test): 4 loại app TỰ ghi nhận — học hết từ của buổi, nghe & gõ (chỉ câu `listenChoose`/`listenType`), xếp loại ≥ mục tiêu %, ôn nhanh 1 lượt ≥ N câu — và 2 loại em nộp, cô chấm 0–10 (lẻ 0,5): ảnh vở (tối đa 3 ảnh), viết câu trong app. KHÔNG ghi âm (chủ app chọn).
- "Xong" tính lúc đọc từ ReviewLog / PosSortLog / SpeedRound / Submission (`services/homeworkProgress.ts`). Xong là 1 SỰ KIỆN: cô thêm từ / sửa loại từ SAU khi em đã xong thì bài vẫn xong (`WordTimes` — từ thêm sau lúc em đạt không tính vào lần đạt đó; loại tự ghi nhận còn chốt mốc lần đầu vào `HomeworkCompletion`, có test). Trước 09/12 thêm 1 từ là "học hết từ / nghe & gõ / xếp loại" của cả lớp quay về chưa xong, mất +20⭐. Làm TRƯỚC khi cô giao vẫn tính (lượt ôn nhanh: chỉ từ ngày học trở đi). Muộn = xong/nộp lần ĐẦU sau hạn; nộp muộn vẫn được. Đúng hạn +20⭐ (`POINTS.homeworkOnTime`, cộng vào ngày max(lúc xong, lúc giao); bài nộp: tính lúc nộp, không chờ chấm).
- ⭐ không bao giờ bị trừ ⇒ server chặn mọi đường làm mất ⭐ đã có (có test): xóa bài đã có em nộp HOẶC (loại tự ghi nhận) đã có em làm xong (409 `HAS_WORK`); dời hạn về lúc ĐÃ QUA và sớm hơn hạn cũ (`dueChangeProblem`); nâng mục tiêu khi đã có em đạt (`goalChangeProblem`). Thêm cách sửa bài tập MỚI thì tự hỏi "có làm em nào mất ⭐ không".
- Ảnh vở thu nhỏ TRÊN MÁY (`lib/imageShrink.ts` + `PHOTO_SHRINK`: 1280px, nhắm ~150 KB, tối đa 300 KB), 1 ảnh/lần gửi (express.json 1mb), lưu trong MongoDB (`SubmissionPhoto`), địa chỉ có chữ ký (`photoUrlOf`), tối đa 1.000 ảnh/lớp. Ảnh là NHÁP cho tới khi bấm "Nộp bài"; sửa được tới khi cô chấm. Tự xóa 60 ngày sau khi CHẤM (`deleteOldPhotos`), điểm + nhận xét giữ. `imageProblem(bytes, maxBytes)` — đừng gọi thiếu giới hạn (mặc định 60 KB của hình từ, từng chặn nhầm ảnh vở).
- Nhắc: thẻ "📌 Còn N bài, hạn …" (trang chủ + trang lớp, màu theo `urgencyOf`) và Web Push (`web-push`, khóa VAPID trên Render — `docs/NHAC-BAI-TAP.md`; không có khóa = tắt). Vòng 5 phút trong server (`services/homeworkJobs.ts`): 1 ngày + 2 giờ trước hạn, chỉ em chưa xong, ghi `ReminderLog` TRƯỚC khi gửi (khóa duy nhất ⇒ không gửi đôi), gộp 1 thông báo/em, nội dung không tên không đề bài. `public/sw.js` CHỈ hiện thông báo — không cache, không fetch handler (không bao giờ giữ app bản cũ). iPhone: chỉ khi đã thêm vào màn hình chính (manifest + icon PNG trong `public/`). Đăng xuất gỡ đăng ký nhắc của máy đó (`forgetPushOnThisDevice`). `pushsubscriptions`/`reminderlogs` không vào sao lưu.
- Hộp mù cho bài tập (chủ app chọn 09/12, `homeworkDayEarnedAt`/`homeworkStreakDays` ở `homeworkRules.ts`, có test): xong ĐÚNG HẠN mọi bài của 1 buổi → 1 hộp thường (`hw:<lớp>:<ngày>`); 3 buổi CÓ GIAO BÀI liền nhau đều được hộp → 1 hộp hiếm (`hwstreak:`). Bài nộp tính lúc nộp, không chờ điểm. Muộn = không hộp; buổi không giao bài không tính, không làm đứt chuỗi; cô giao thêm sau khi em đã nhận thì KHÔNG lấy lại hộp. Phát ở `grantHomeworkBoxes` (lúc đọc hộp / bài tập của em / nộp bài — trả `earnedBoxes`), cửa sổ 60 ngày, khóa duy nhất nên không phát đôi.
- Báo cô cần nhắc ai (11/12, `homeworkFollowUps` ở `homeworkRules.ts`, có test; `GET /classes/:id/homework-followups`): bài ĐÃ HẾT HẠN trong 14 ngày mà em chưa làm, hoặc nộp muộn ≥ 2 lần. Bài còn hạn không tính. Hiện ở thẻ "🔔 Cần nhắc bài tập" (thẻ Bài tập) + huy hiệu trên thẻ lớp ở trang chủ cô. Cô KHÔNG có thông báo đẩy (chỉ học sinh đăng ký nhắc).
- Lớp ĐÃ ĐÓNG chỉ chặn em mới vào: em đang học vẫn thấy thẻ hạn, vẫn được nhắc.
- Em bị cô xóa khỏi lớp vẫn giữ MỌI ⭐: ⭐ của chính em (`/me/points`, `homeworkDays` không có `classId`) duyệt cả lớp em TỪNG làm bài (`classesWorkedIn`), không chỉ lớp đang học — trước 09/12 mất +20⭐ bài tập của lớp cũ. Bảng thi đua 1 lớp vẫn chỉ tính em đang học.
- Bảng kết quả theo ngày học: học sinh × bài (✅ đúng hạn / 🕒 muộn / ✍️ chờ chấm / ⬜ chưa), bấm ô bài nộp → chấm. 📺 Chiếu TV (`HomeworkTv`): CHỈ ✅/⬜ + tên gọi ngắn, không điểm, không "muộn", xếp theo tên (chủ app chọn: tránh so bì). Màn hiển thị ở `src/features/homework/`, lõi hiển thị `src/business/homeworkView.ts` (có test). Kịch bản trình duyệt `scripts/e2e/homework.mjs`.

## Phân quyền & kiểm tra toàn hệ thống (09/12)
- Phiên đăng nhập: refresh token dùng 1 lần NHƯNG có 60 giây ân hạn sau lần đổi đầu (`REFRESH_GRACE_MS`, `refreshTokenUsable` ở `accountRules.ts`, có test). Trước 11/12 mất câu trả lời của lần gia hạn (em chuyển trang khi app đang tải, sóng yếu) là bị ĐĂNG XUẤT — kịch bản `system` bắt được. Đăng xuất / cô đặt lại mật khẩu cắt ân hạn ngay (`$unset graceUntil`). Thêm chỗ thu hồi phiên MỚI thì cắt cả `graceUntil`.
- `server/src/roles.int.test.ts`: MỌI đường API × 6 vai trò (chưa đăng nhập · cô của lớp · cô lớp khác · em trong lớp · em lớp khác · em đã bị xóa khỏi lớp) + điều mỗi vai trò THẤY trong danh sách + các chức năng nối nhau (tắt bảng thi đua, đổi mã, vào lại lớp, đóng lớp, đặt lại mật khẩu). Thêm đường API MỚI thì thêm 1 dòng vào bảng `READS`/`WRITES`.
- `scripts/live/smoke.mjs`: CHỦ APP tự chạy trên app thật (hỏi mã mời giáo viên ở chế độ gõ ẩn — không bao giờ để mã trong code/chat); tạo tài khoản + lớp "[THỬ]" mật khẩu ngẫu nhiên, cuối lệnh đưa em ra khỏi lớp + đóng lớp. Hướng dẫn: `docs/KIEM-TRA-APP-THAT.md`. Kịch bản e2e `livecheck` chạy chính file này trên dữ liệu tạm (mã `GV-DEV`) — sửa API thì lệnh này phải còn đạt.
- `scripts/e2e/system.mjs`: cùng chuỗi đó trên trình duyệt với 6 người dùng thật. Trang không mở được (lớp không phải của mình, em đã rời lớp…) dùng `PageError` (`components/ui.tsx`): lời báo + việc cần làm + "← Về trang chính", không để ngõ cụt.

## Sao lưu & giữ server thức (miễn phí)
- Sao lưu: `.github/workflows/backup.yml` chạy `server/src/scripts/backupDb.ts` 02:00 VN, file giữ 90 ngày (artifact). Repo CÔNG KHAI → file luôn mã hóa (AES-256-GCM, `utils/backupCrypto.ts`), nhật ký chỉ in số lượng, không in tên. Dữ liệu ghi bằng Extended JSON (`utils/backupDump.ts`) để id/ngày còn đúng kiểu sau khi nạp lại. Bỏ `refreshtokens`, `pushsubscriptions`, `reminderlogs`. Khôi phục CHỈ vào MongoDB trên máy (`restoreBackup.ts`, `isLocalMongoUri`) và chỉ vào database trống. Test: `backup.int.test.ts` (chạy cả 2 script như workflow). Thêm collection mới thì tự có trong sao lưu (lấy theo danh sách collection).
- Giữ thức: `.github/workflows/keep-awake.yml` gọi `/api/health` 10 phút/lần 06:00–22:00 VN (~500/750 giờ miễn phí Render), không bao giờ báo lỗi (tránh 1 email mỗi 10 phút). Hướng dẫn cho admin: `docs/SAO-LUU.md`.

## Trước khi báo xong / push
`npm run verify` (lint + test + build cả 2 phía) và `npm run e2e` (kịch bản trình duyệt trên bản build) phải đạt. Lỗi thì dừng, không push.
- Lần lưu từ ĐẦU TIÊN của mỗi lượt chạy chờ server nạp từ điển (~37 MB): máy ít RAM có thể mất > 5 giây — chờ 15 giây.
- Kịch bản trình duyệt "hết thời gian chờ" ở bước đơn giản / server "tự chết" không log (mã 255, -1): kiểm tra RAM trống TRƯỚC khi nghi app (máy 8 GB, 02/12 còn 39 MB → Edge và node bị dừng). Thông báo "exit 255" của tác vụ nền chỉ là lớp bash bao ngoài; node bên trong có thể vẫn sống (Vite nghe IPv6 `localhost`, dò `127.0.0.1` báo nhầm là tắt).

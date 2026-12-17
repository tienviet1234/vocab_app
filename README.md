# Sổ Từ — app học từ vựng theo ngày học

Giáo viên đưa từ vựng của từng buổi học lên. Học sinh tự thêm từ vào sổ riêng, học và ôn theo lịch, bóc hộp mù sưu tầm linh vật. Giáo viên theo dõi tiến độ từng em.

App độc lập, không dùng chung tài khoản hay dữ liệu với LMS.

| Phần | Công nghệ |
|---|---|
| Giao diện (`/`) | React 19 + TypeScript + Vite + Tailwind v4 → Vercel |
| Máy chủ (`/server`) | Express + Mongoose + JWT → Render |
| Dữ liệu | MongoDB Atlas, database riêng |

## Chạy trên máy

```bash
npm install && (cd server && npm install)
cp server/.env.example server/.env      # rồi sửa các secret

cd server && npm run dev:db              # MongoDB chạy trong bộ nhớ (không cần Docker), cổng 27080
cd server && npm run dev                 # API, cổng 4100
npm run dev                              # giao diện, http://localhost:5174 (đã proxy /api)
```

Mã mời giáo viên lấy ở `TEACHER_INVITE_CODE` trong `server/.env`.

## Đưa lên mạng

Vercel (giao diện, chuyển tiếp /api) → Render (máy chủ) → MongoDB Atlas. Hướng dẫn từng bước: [docs/DUA-LEN-MANG.md](docs/DUA-LEN-MANG.md).
Cấu hình nằm sẵn trong repo: `render.yaml`, `vercel.json`.

## Kiểm tra trước khi push

```bash
npm run verify          # lint → test + build giao diện → test + build máy chủ
npm run e2e             # kịch bản trình duyệt (Edge) trên BẢN BUILD THẬT: tài khoản · từ vựng · học + ôn · hộp mù · theo dõi · bài tập · phiếu phụ huynh · toàn hệ thống (mọi vai trò)
```

`npm run e2e` tự bật MongoDB trong bộ nhớ + máy chủ (bản đã biên dịch) + giao diện ở cổng riêng
(27091 / 4191 / 5191), chạy hết kịch bản rồi tắt sạch và kiểm tra cổng đã đóng. Ảnh chụp ở `e2e-shots/`.
Chạy 1 kịch bản: `E2E_ONLY=boxes npm run e2e`. Máy cần còn ≥ 1 GB RAM trống — thiếu RAM thì Edge/node bị
dừng giữa chừng, trông như lỗi app (đã gặp 02/12).

## Tiến độ

| Đợt | Nội dung | Tình trạng |
|---|---|---|
| 1 | Khung app, tài khoản giáo viên (mã mời) / học sinh (tên đăng nhập), lớp + mã lớp | ✅ |
| 2 | Từ vựng theo ngày học: từ của lớp + sổ riêng học sinh (3 loại), gõ / dán Excel / tải file Excel | ✅ |
| 3 | Học + ôn theo lịch: thẻ lật, chọn từ/chọn nghĩa/gõ từ, hộp Leitner 1→3→7→14→30 ngày, lưu cả khi mất mạng | ✅ |
| 4 | Hộp mù: hộp thường khi trả lời đúng hết từ 1 buổi, hộp hiếm mỗi 3 ngày học liền; 17 linh vật, bộ sưu tập, tỉ lệ công khai — không bán bằng tiền | ✅ |
| 5 | Theo dõi cho giáo viên: học sinh × ngày học, cần nhắc (≥ 3 ngày chưa ôn), độ đúng, phút học, đã thuộc, đến hạn, sổ riêng, từ cả lớp hay sai; 7/14/30 ngày | ✅ |
| 6 | Phiên âm Anh-Mỹ + Anh-Anh và loại từ: app tự điền từ từ điển tích hợp (không gửi ra ngoài), giáo viên sửa; dán "(n)", "/ipa/" hay cột Excel "phiên âm / loại từ" đều nhận; mỗi máy chọn giọng hiển thị | ✅ |
| 7 | Bài "🧩 Xếp loại từ" (server chấm, cô chọn 2–4 hộp cho lớp, cô xem từng em xếp sai gì + từ cả lớp hay nhầm, em luyện lại từ xếp sai) + "📂 Nhóm từ của em" (em tự đặt nhóm, gom từ của nhiều buổi, học riêng nhóm; cô chỉ xem) | ✅ |
| 8 | "🎧 Nghe & gõ" (giọng đọc có sẵn trong trình duyệt, theo giọng Mỹ/Anh đã chọn; câu nghe cũng xen vào buổi học thường), "😣 Luyện từ khó" (app tự nhận ra từ em hay sai), "⚡ Ôn nhanh 60 giây" (server chấm lại, có kỷ lục, không làm mất từ đã thuộc) | ✅ |
| 9 | ⭐ điểm (server tính từ câu trả lời, không bao giờ về 0), mục tiêu mỗi ngày 🐣/🐰/🐯, "🏆 Bảng thi đua" cả lớp có bục top 3 + chế độ chiếu TV, giáo viên ẩn/hiện được | ✅ |
| 10 | Hình cho từ: giáo viên gắn emoji (app gợi ý sẵn) hoặc ảnh từ máy (thu nhỏ ngay trên máy, lưu trong app, không gửi ra ngoài); hình hiện ở danh sách từ, thẻ từ, đáp án và câu mới "👀 Nhìn hình chọn từ" | ✅ |
| 11 | Bài tập theo ngày học: 6 loại (4 loại app tự ghi nhận, ảnh vở + viết câu cô chấm điểm), nộp muộn vẫn được, đúng hạn +20⭐; thẻ nhắc hạn + nhắc qua thông báo điện thoại; bảng kết quả cả lớp + chiếu TV (chỉ ✅/⬜); hộp mù khi xong đúng hạn mọi bài của buổi, hộp hiếm khi 3 buổi liền; cô thấy em nào cần nhắc (bài hết hạn chưa làm, hay nộp muộn); bộ sưu tập 4 bộ linh vật → khung ảnh đại diện | ✅ |
| 12 | "Giỏ bài": giao nhiều bài 1 lần, nhiều bài ảnh vở / viết câu cùng buổi, mỗi bài có tên ngắn; "bài nhiều phần" (🎒 1 bài gồm nhiều phần, xong đủ mới tính xong, +20⭐ một lần, 1 điểm chung); phiếu tiến độ cho phụ huynh: cô chọn em + mục + lời nhắn, xem trước, gửi link riêng chỉ xem (7 ngày, thu hồi được, không xếp hạng) | ✅ |
| 13.1 | Lưu bằng chứng 180 ngày: mỗi câu trả lời giữ chữ của từ + em gõ gì + giờ thật, ôn nhanh giữ từng câu, mỗi lần nộp bài + mọi lần chấm lại, ảnh vở giữ bản nhỏ tới đủ 180 ngày, nhật ký thao tác của cô | ✅ |
| 13.2 | Hồ sơ học tập từng em: từng buổi tới từng câu trả lời, phút học mỗi ngày, em hay học lúc nào, mọi lần nộp + chấm lại, nhật ký; tải Excel, in; phiếu phụ huynh có "Nhật ký học" | ✅ |
| 13.3 | Bài kiểm tra hẹn giờ: cô đặt bài (buổi, số câu, số phút, giờ mở/đóng), máy chủ soạn đề riêng + tính giờ + chấm /10, mỗi em 1 lần, làm tiếp khi tải lại, hết giờ tự nộp, đáp án mở khi bài đóng; kết quả từng câu + Excel; có trong hồ sơ và phiếu phụ huynh | ✅ |
| 14a | Giao diện hướng A + 12 icon động tự vẽ (luật chuyển động có test) | ✅ |
| 14b | Phụ huynh quét QR lớp đăng ký cho con (tên + con vật, không bước đồng ý) · thẻ QR riêng + con vật bí mật · cô in/cấp lại thẻ | ✅ |
| 14c | Sân lớp: linh vật cả lớp đi lại, lời khen app tự viết (không chat, chỉ tin vui, tên 2 chữ), chiếu TV + trong app · dòng điều khoản dưới nút đăng ký | ✅ |
| 13.4 | Kiểm tra tự động mỗi tuần: sáng thứ Hai chụp số liệu tuần từng em, so với tuần trước, báo cô em nào "đang tụt" và vì sao (chỉ cô thấy); bản chụp giữ làm bằng chứng, có trong hồ sơ + Excel | ✅ |
| 13.5 | Em tự học: em tự đặt lời hứa (mỗi ngày ôn N từ / nghe & gõ hết 1 buổi), app tự đánh dấu từng ngày, huy hiệu "🔥 Giữ lời hứa N ngày"; em tự nộp bài cô không giao (ảnh / viết), cô xem, chấm nếu muốn; không cộng ⭐; có trong hồ sơ + Excel | ✅ |
| 14.1 | Kiểm tra tại lớp: cô chiếu mã đổi mỗi 30 giây, em quét → chọn tên → con vật bí mật → phòng chờ, cô bấm bắt đầu cho cả lớp | ✅ |
| 14.2 | Theo dõi trực tiếp khi em làm bài + khung "Nên hỏi lại" (đoán từ cách làm, kèm từ để cô hỏi miệng) | ✅ |
| sau | Ai cầm máy (phụ huynh/học sinh) | ⏸️ |

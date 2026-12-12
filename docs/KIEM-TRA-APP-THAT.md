# Kiểm tra toàn hệ thống trên app thật

Lệnh này thử MỌI chức năng chính trên app thật (https://so-tu-six.vercel.app): cô nhập từ, giao bài,
em học, nhận ⭐ và hộp mù, nộp bài, bảng thi đua, xóa em khỏi lớp, đổi mã lớp, đóng lớp — và kiểm tra
không ai xem được lớp không phải của mình.

## Cách chạy (trên máy của bạn)

```bash
cd vocab_app
node scripts/live/smoke.mjs
```

1. Lệnh hỏi "Gõ CO" — gõ `CO` rồi Enter (gõ khác là thôi, không tạo gì).
2. Lệnh hỏi **mã mời giáo viên** — gõ mã (chữ KHÔNG hiện ra màn hình). Mã chỉ được gửi tới chính app
   để tạo tài khoản cô thử; không in ra, không lưu. **Đừng dán mã này vào khung chat.**
3. Chờ khoảng 1–2 phút (server Render miễn phí có thể đang ngủ, lần đầu chậm).
4. Cuối cùng in "N/N đạt". Có dòng `FAIL` thì chụp màn hình phần chữ gửi lại.
   Dòng `1b` kiểm tra máy chủ đã có khóa nhắc bài tập (VAPID, xem `docs/NHAC-BAI-TAP.md`) — chỉ in độ dài
   và 4 ký tự đầu của khóa CÔNG KHAI.

## Lệnh để lại gì trên dữ liệu thật

- 2 tài khoản cô thử (`kiemtra.a.<mã>@example.com`, `kiemtra.b.<mã>@example.com`) và 3 tài khoản học sinh
  thử (`thu.<mã>.an`, `.binh`, `.chi`). Mật khẩu ngẫu nhiên, không lưu ở đâu → không ai đăng nhập lại được.
- 2 lớp tên "[THỬ] …" — đã ĐÓNG và không còn học sinh khi lệnh chạy xong (app không có nút xóa lớp).
- Vài từ, câu trả lời, ⭐, hộp mù, 3 bài tập (1 bài viết câu + 2 bài ảnh vở giao 1 lần) của các tài khoản thử.
- 1 phiếu tiến độ thử của em An thử — lệnh THU HỒI ngay sau khi kiểm tra, link không mở được nữa; bản ghi tự xóa sau khoảng 2 tháng.
- Không lớp/học sinh thật nào bị đọc hay đổi.

Lệnh này được chạy thử tự động trong mỗi lần `npm run e2e` (kịch bản `livecheck`, trên dữ liệu tạm trên máy).

# Bật nhắc bài tập trên điện thoại

Bài tập vẫn chạy đủ khi CHƯA làm bước này — chỉ thiếu phần nhắc qua thông báo điện thoại (thẻ "📌 Còn 2 bài…" trong app vẫn hiện). Làm 1 lần.

## 1. Tạo cặp khóa nhắc (trên máy của bạn)
Mở cửa sổ lệnh ở thư mục `vocab_app/server` rồi gõ:
```bash
npx web-push generate-vapid-keys
```
Lệnh in ra 2 dòng: **Public Key** và **Private Key**. Đừng dán 2 khóa này vào khung chat hay gửi cho ai.

## 2. Đưa khóa lên Render (tự gõ trên trang web)
Render → dịch vụ **so-tu-api** → **Environment** → **Add Environment Variable**, thêm 2 biến:
- `VAPID_PUBLIC_KEY` = Public Key ở bước 1
- `VAPID_PRIVATE_KEY` = Private Key ở bước 1

Bấm **Save Changes** — Render tự khởi động lại máy chủ (1–3 phút).

## 3. Kiểm tra
Chạy `node scripts/live/smoke.mjs` (xem `docs/KIEM-TRA-APP-THAT.md`) — dòng **`PASS 1b reminder keys (VAPID) are set on the server`** là máy chủ đã nhận khóa. `FAIL 1b … chưa có khóa` = Render chưa có đủ 2 biến (hoặc chưa khởi động lại xong); `… không giống khóa công khai` = ô `VAPID_PUBLIC_KEY` dán nhầm (VD dán Private Key, thừa dấu cách). Lệnh chỉ in độ dài + 4 ký tự đầu của khóa công khai, không bao giờ đụng tới Private Key.

Rồi thử trên máy: đăng nhập 1 tài khoản học sinh có bài chưa làm → trong thẻ "📌 Còn … bài" có nút **🔔 Nhắc em khi sắp hết hạn**. Bấm → máy hỏi → **Cho phép**.

## Cần biết
- Nhắc 2 lần: **1 ngày trước hạn** và **2 giờ trước hạn**, chỉ cho em chưa làm xong, mỗi lần 1 thông báo gộp mọi bài. Nội dung chỉ là "📌 Em còn N bài sắp hết hạn (tối nay 21:00)." — không có tên, không có đề bài.
- **iPhone / iPad**: chỉ nhận được khi Sổ Từ đã được **thêm vào màn hình chính** (Safari → nút Chia sẻ → "Thêm vào MH chính") và mở app từ biểu tượng đó (iOS 16.4 trở lên). App tự hướng dẫn khi mở trên Safari.
- Máy chủ miễn phí ngủ ban đêm (giữ thức 06:00–22:00). Nhắc cho hạn 21:00 vẫn đến đúng (lúc 19:00 và 21:00 hôm trước); hạn lúc nửa đêm–5 giờ sáng thì lần nhắc 2 giờ trước có thể đến muộn.
- Đăng xuất trên 1 máy = máy đó thôi nhận nhắc của em đó (máy dùng chung giữa anh chị em không nhận nhầm).
- Mất / lộ Private Key: tạo cặp mới (bước 1), thay trên Render; các em bấm bật nhắc lại 1 lần.

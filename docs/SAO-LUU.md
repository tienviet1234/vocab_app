# Sao lưu dữ liệu & giữ server thức (miễn phí)

## 1. Sao lưu hằng ngày (02:00 sáng)
GitHub tự chạy lệnh sao lưu mỗi đêm, giữ mỗi bản **90 ngày**. Repo đang **công khai** nên file được **khóa bằng mật khẩu sao lưu** — ai tải về cũng không đọc được nếu không có mật khẩu. Nhật ký chạy chỉ ghi số lượng bản ghi, không ghi tên học sinh.

### Việc bạn cần làm 1 lần (tự gõ trên trang web, KHÔNG dán vào khung chat)
1. **Atlas → Database Access → Add New Database User**
   - Tên: `backup-reader`, mật khẩu: bấm *Autogenerate*, chép lại.
   - *Built-in Role*: **Only read any database** (chỉ đọc — lệnh sao lưu không ghi được gì).
2. Lấy chuỗi kết nối như lúc làm Render (Connect → Drivers), thay tên/mật khẩu bằng `backup-reader`, giữ đúng tên database ở cuối (giống `MONGO_URI` trên Render).
3. **GitHub → repo vocab_app → Settings → Secrets and variables → Actions → New repository secret**, tạo 2 khóa:
   - `MONGO_URI_BACKUP` = chuỗi kết nối ở bước 2.
   - `BACKUP_PASSPHRASE` = mật khẩu sao lưu, **ít nhất 16 ký tự** (VD 4–5 từ ngẫu nhiên). **Ghi lại ở nơi an toàn** (sổ tay, trình quản lý mật khẩu): mất mật khẩu này là mọi bản sao lưu thành vô dụng.
4. **Actions → "Sao lưu dữ liệu" → Run workflow** để chạy thử ngay. Xanh = được; đỏ thì GitHub gửi email cho bạn.

### Lấy 1 bản sao lưu
Actions → "Sao lưu dữ liệu" → chọn lần chạy → mục *Artifacts* → tải `sotu-backup-…` (file .zip, bên trong là file `.bin` đã khóa).

### Mở / khôi phục (trên máy này, không đụng dữ liệu thật)
```bash
cd server
# Xem bản sao lưu có gì (chỉ số lượng):
BACKUP_PASSPHRASE='…' npx tsx src/scripts/restoreBackup.ts đường/dẫn/sotu-backup-….bin
# Nạp vào 1 MongoDB TRÊN MÁY NÀY (database trống) để xem chi tiết:
BACKUP_PASSPHRASE='…' MONGO_URI='mongodb://localhost:27999/sotu_restore?directConnection=true' \
  npx tsx src/scripts/restoreBackup.ts đường/dẫn/sotu-backup-….bin --restore
```
Lệnh từ chối nạp vào database không nằm trên máy này. Đưa dữ liệu trở lại app thật là việc riêng, làm có kế hoạch (chạy thử → diễn tập → mới ghi).

Không có trong bản sao lưu: phiên đăng nhập (mọi người chỉ cần đăng nhập lại).

## 2. Giữ server thức trong giờ học
Gói miễn phí của Render cho server ngủ sau ~15 phút không ai dùng; em đầu tiên mở app phải chờ 30–60 giây. GitHub ghé server **10 phút/lần từ 06:00 đến 22:00** (giờ VN) → giờ học không còn chờ; ban đêm vẫn ngủ.
- Dùng khoảng 500/750 giờ miễn phí mỗi tháng của Render. **Nếu tài khoản Render của bạn còn server miễn phí khác** (VD app khác cũng chạy gói free), 750 giờ là dùng CHUNG — báo mình để thu hẹp khung giờ.
- GitHub đôi khi chạy trễ vài phút; và tự tắt lịch nếu repo **60 ngày không có commit** (vào Actions bật lại).
- Không cần khóa bí mật nào.

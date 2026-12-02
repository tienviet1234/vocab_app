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

## Kiểm tra trước khi push

```bash
npm run verify                            # lint → test + build giao diện → test + build máy chủ
node scripts/e2e/accounts.mjs <thư mục ảnh>   # kịch bản trình duyệt (Edge): tài khoản + lớp
node scripts/e2e/vocab.mjs <thư mục ảnh>      # kịch bản trình duyệt: từ vựng theo ngày
node scripts/e2e/study.mjs <thư mục ảnh>      # kịch bản trình duyệt: học + ôn, mất mạng (cần 3 lệnh dev ở trên đang chạy)
```

## Tiến độ

| Đợt | Nội dung | Tình trạng |
|---|---|---|
| 1 | Khung app, tài khoản giáo viên (mã mời) / học sinh (tên đăng nhập), lớp + mã lớp | ✅ |
| 2 | Từ vựng theo ngày học: từ của lớp + sổ riêng học sinh (3 loại), gõ / dán Excel / tải file Excel | ✅ |
| 3 | Học + ôn theo lịch: thẻ lật, chọn từ/chọn nghĩa/gõ từ, hộp Leitner 1→3→7→14→30 ngày, lưu cả khi mất mạng | ✅ |
| 4 | Hộp mù: học đủ mới được hộp, linh vật, bộ sưu tập — không bán bằng tiền | ⏳ |
| 5 | Màn giám sát cho giáo viên | ⏳ |
| sau | Phát âm, ai cầm máy (phụ huynh/học sinh) | ⏸️ |

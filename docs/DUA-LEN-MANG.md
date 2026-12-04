# Đưa Sổ Từ lên mạng

Cách chạy khi lên mạng:

```
Trình duyệt ──► Vercel (giao diện, https://<tên>.vercel.app)
                  │  mọi đường dẫn /api/… được Vercel chuyển tiếp sang ▼
                  └──► Render (máy chủ, https://so-tu-api.onrender.com) ──► MongoDB Atlas (dữ liệu)
```

Người dùng chỉ thấy **một địa chỉ** (Vercel). Nhờ vậy iPhone/iPad (Safari) vẫn giữ đăng nhập — nếu giao diện và máy chủ ở 2 tên miền khác nhau, Safari chặn cookie đăng nhập và các em phải đăng nhập lại mỗi lần mở app.

Cả 3 dịch vụ đều có gói **miễn phí**. Làm theo đúng thứ tự: Atlas → Render → Vercel. Mất khoảng 30–40 phút.

> ⚠️ **Không dán mật khẩu, chuỗi kết nối, mã bí mật vào chat** — chỉ gõ thẳng vào trang của từng dịch vụ.

---

## Bước 1 — MongoDB Atlas (dữ liệu)

App từ vựng dùng **project riêng**, không dùng chung cụm (cluster) với LMS: gói miễn phí chỉ có 512 MB, dùng chung mà đầy thì mọi lần lưu của LMS hỏng theo.

1. Vào <https://cloud.mongodb.com>, đăng nhập (tài khoản đang dùng cho LMS cũng được).
2. Góc trên bên trái, ô chọn project → **New Project** → tên `so-tu` → **Create Project**.
3. **Create** (tạo cluster) → chọn **M0 (Free)** → Provider: AWS, Region: **Singapore (ap-southeast-1)** → tên `so-tu` → **Create Deployment**.
4. Hộp "Connect to so-tu" hiện ra:
   - **Username:** `sotu-app`
   - **Password:** bấm **Autogenerate Secure Password** (chỉ chữ và số — tránh ký tự đặc biệt làm hỏng chuỗi kết nối) → **Copy** → dán tạm vào Notepad trên máy bạn.
   - **Create Database User**.
5. Menu trái **Network Access** → **Add IP Address** → **Allow Access from Anywhere** (`0.0.0.0/0`) → **Confirm**.
   (Render gói miễn phí không có địa chỉ IP cố định nên phải mở như vậy; dữ liệu vẫn được bảo vệ bằng mật khẩu ở bước 4.)
6. Menu trái **Database** → nút **Connect** của cluster `so-tu` → **Drivers** → copy chuỗi dạng
   `mongodb+srv://sotu-app:<db_password>@so-tu.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=so-tu`
7. Trong Notepad, sửa chuỗi đó:
   - thay `<db_password>` bằng mật khẩu ở bước 4 (bỏ cả dấu `< >`);
   - chèn tên database **`vocab`** ngay sau `.mongodb.net/`:
   `mongodb+srv://sotu-app:MATKHAU@so-tu.xxxxx.mongodb.net/vocab?retryWrites=true&w=majority&appName=so-tu`

   Đây là **MONGO_URI** — dùng ở bước 2.

## Bước 2 — Render (máy chủ)

1. Vào <https://dashboard.render.com>, đăng nhập bằng GitHub (tài khoản `tienviet1234`).
2. **New +** → **Blueprint** → chọn repo **`vocab_app`** (lần đầu: bấm *Configure account* để cho Render đọc repo này) → **Connect**.
3. Render đọc file `render.yaml` trong repo và hiện dịch vụ **`so-tu-api`**. Nó hỏi 3 giá trị:

   | Biến | Điền gì |
   |---|---|
   | `MONGO_URI` | chuỗi ở bước 1.7 |
   | `TEACHER_INVITE_CODE` | mã mời giáo viên do bạn tự đặt, VD `SoTu-2026-Lan` — chỉ đưa cho giáo viên (bằng lời/tin nhắn riêng). Ai có mã này mới tạo được tài khoản giáo viên. |
   | `CLIENT_ORIGIN` | tạm điền `https://so-tu.vercel.app` (sửa lại ở bước 3.5 nếu Vercel đặt tên khác) |

   Hai mã bí mật đăng nhập (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) Render **tự sinh**, bạn không cần làm gì.
4. **Apply** → đợi 3–5 phút đến khi dịch vụ báo **Live**.
5. Mở dịch vụ `so-tu-api`, xem địa chỉ ở đầu trang, dạng `https://so-tu-api.onrender.com`.
   - **Đúng tên đó** → sang bước 3.
   - **Render thêm đuôi** (VD `https://so-tu-api-x7k2.onrender.com`, vì tên đã có người dùng) → nhắn địa chỉ đó cho mình (địa chỉ này không phải bí mật), mình sửa dòng `destination` trong `vercel.json` rồi đẩy lên. Hoặc tự sửa file đó trên GitHub.
6. Thử: mở `https://so-tu-api.onrender.com/api/health` → thấy `{"success":true,"data":{"status":"ok",...}}` là máy chủ đã chạy và kết nối được dữ liệu.

## Bước 3 — Vercel (giao diện)

1. Vào <https://vercel.com>, đăng nhập bằng GitHub.
2. **Add New…** → **Project** → chọn repo **`vocab_app`** → **Import**.
3. Màn cấu hình:
   - Nếu Vercel báo *"Multiple applications detected"* và Application Preset là **Services** (nó thấy cả máy chủ `so-tu-api` lẫn giao diện `app`): bấm **Import single project →** ở dòng **`app` (Vite)**. KHÔNG deploy kiểu "Services" — máy chủ đã chạy ở Render, chạy thêm 1 bản ở Vercel sẽ lỗi vì không có MONGO_URI.
   - **Project Name:** `so-tu` (tên đã có người dùng thì Vercel thêm đuôi, VD lần đầu ra `https://so-tu-six.vercel.app`)
   - **Framework Preset:** Vite (tự nhận) · Root Directory: `./` · Build/Output: để mặc định
   - **Environment Variables:** *không cần thêm gì* (giao diện gọi `/api` cùng địa chỉ, Vercel tự chuyển tiếp).
4. **Deploy** → đợi khoảng 1–2 phút.
5. Xem địa chỉ Vercel cấp. Nếu **khác** `https://so-tu.vercel.app`: vào Render → `so-tu-api` → **Environment** → sửa `CLIENT_ORIGIN` thành đúng địa chỉ đó → **Save Changes** (Render tự khởi động lại).

## Bước 4 — Kiểm tra sau khi lên mạng

1. Mở `https://so-tu.vercel.app/api/health` (qua Vercel, không phải Render). Phải thấy `"status":"ok"` và `"ip"`.
   **So `ip` với địa chỉ thật của bạn** (Google "what is my ip"): phải **giống nhau**. Nếu ra một địa chỉ lạ (VD `172.71…`, `104.22…`, `162.158…` — của Cloudflare) → giới hạn "đăng nhập sai quá nhiều lần" đang tính cả trường như 1 người: `TRUST_PROXY_HOPS` (trong `render.yaml`) đang thiếu.
   Xem cả chuỗi trung gian: `https://<địa chỉ vercel>/api/health?headers=1` (chỉ hiện địa chỉ của chính bạn + các máy trung gian). Đo thật 04/12/2026: Vercel → Cloudflare → Render → app = **4**.
   Sửa số này trong `render.yaml` rồi đẩy lên (Render tự áp), đừng chỉ sửa trên trang Render — lần cập nhật Blueprint sau sẽ ghi đè lại số trong file.
   Biết trước: ai cố tình tự khai địa chỉ (gửi kèm `X-Forwarded-For`) thì khoảng nửa số lần Vercel chuyển nguyên địa chỉ khai đó — không cách đếm nào chặn được. Vì vậy có thêm giới hạn **theo từng tài khoản**: 10 lần sai mật khẩu / 15 phút / tài khoản, dù đến từ bao nhiêu địa chỉ.
2. Mở `https://so-tu.vercel.app` → **Giáo viên đăng ký tài khoản** → nhập mã mời ở bước 2.3 → tạo lớp → thêm vài từ.
3. Trên **điện thoại** (tốt nhất có 1 iPhone): mở link vào lớp (tab "Học sinh & mã lớp" → **Chép link vào lớp**) → tạo tài khoản học sinh → học thử vài từ.
4. **Tắt hẳn trình duyệt điện thoại rồi mở lại** → vẫn còn đăng nhập là cookie qua Vercel đã chạy đúng.

## Bước 5 (không bắt buộc) — Đỡ phải chờ máy chủ "thức dậy"

Render gói miễn phí **ngủ sau 15 phút không ai dùng**; người mở app đầu tiên sau đó chờ khoảng **30–60 giây** (app báo "Máy chủ đang khởi động hoặc đang bận. Đợi khoảng 1 phút rồi thử lại nhé.").

Muốn tránh trong giờ học: dùng **UptimeRobot** (miễn phí) gọi app định kỳ, kiêm báo email khi app sập.

1. <https://uptimerobot.com> → đăng ký → **Add New Monitor**.
2. Type **HTTP(s)** · URL `https://so-tu.vercel.app/api/health` · Interval **10 minutes** → **Create Monitor**.

> **Giới hạn giờ chạy:** Render miễn phí cho **750 giờ/tháng, tính chung cho cả tài khoản**. Một app thức 24/24 tốn ~744 giờ. Nếu **LMS cũng chạy gói miễn phí trên cùng tài khoản Render** và được giữ thức, 2 app cộng lại sẽ vượt → Render tạm dừng dịch vụ tới đầu tháng sau. Khi đó: chỉ bật UptimeRobot trong giờ học (UptimeRobot có *Maintenance windows* để tắt ban đêm), hoặc nâng 1 trong 2 app lên gói trả phí.

---

## Cập nhật sau này

Mỗi lần đẩy code lên nhánh `main` (cổng kiểm tra `npm run verify` tự chạy trước), **Render và Vercel tự dựng bản mới**. Kiểm tra đã lên thật chưa:

- Vercel: trang dự án → **Deployments** → bản mới nhất **Ready**.
- Render: `so-tu-api` → **Events** → **Deploy live**.

Đẩy code lên GitHub thành công **chưa phải** là app đã đổi — phải thấy 2 dòng trên.

## Gặp lỗi

| Hiện tượng | Kiểm tra |
|---|---|
| Render báo lỗi lúc dựng | Render → `so-tu-api` → **Logs**, chép đoạn lỗi gửi mình (log không chứa mật khẩu). |
| `/api/health` qua Render chạy, qua Vercel báo 404/502 | Địa chỉ Render trong `vercel.json` (bước 2.5) chưa đúng. |
| Máy chủ báo `Missing required env var` | Thiếu biến ở bước 2.3 → Render → Environment. |
| Không kết nối được dữ liệu (log có `MongoServerSelectionError` / `bad auth`) | Network Access 0.0.0.0/0 (bước 1.5), sai mật khẩu, hoặc thiếu `/vocab` trong MONGO_URI. |
| Cả lớp cùng bị "Đăng nhập sai quá nhiều lần" dù mới vài em gõ sai | `/api/health` qua Vercel ra địa chỉ Cloudflare thay vì IP thật → xem bước 4.1. |
| Đăng ký giáo viên báo "Mã mời giáo viên không đúng" | Đúng `TEACHER_INVITE_CODE` đã đặt ở Render (phân biệt hoa/thường). |

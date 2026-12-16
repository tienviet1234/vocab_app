/**
 * "Điều khoản sử dụng" — the page linked under the parent sign-up button
 * ("Bấm Tạo thẻ cho con là phụ huynh đồng ý với Điều khoản sử dụng", owner 15/12: one
 * line, no extra step). DRAFT: the center should have it read by someone who knows the
 * law. Any change → new TERMS_DATE.
 */
export const TERMS_DATE = '15/12/2026'

export const TERMS: { title: string; lines: string[] }[] = [
  {
    title: 'App lưu gì về con',
    lines: [
      'Tên của con (do phụ huynh nhập) và lớp con học.',
      'Việc học trên app: từ đã học, câu trả lời đúng/sai, thời gian học, sao ⭐, hộp mù, bài tập, bài kiểm tra, điểm và lời nhận xét của cô.',
      'Ảnh trang vở và câu con tự viết khi cô giao bài loại đó. Ảnh tự xóa 60 ngày sau khi cô chấm.',
      'App KHÔNG hỏi và không lưu: ngày sinh, địa chỉ, số điện thoại, ảnh khuôn mặt, giọng nói của con.',
    ],
  },
  {
    title: 'Dùng để làm gì',
    lines: [
      'Giúp con học và ôn từ vựng; giúp cô theo dõi tiến độ và gửi phiếu tiến độ cho phụ huynh.',
      'Không bán, không quảng cáo, không đưa cho ai khác. Dữ liệu nằm trên máy chủ thuê của các dịch vụ lưu trữ (có thể đặt ở nước ngoài), chỉ để chạy app.',
    ],
  },
  {
    title: 'Ai xem được',
    lines: [
      'Cô giáo của lớp con.',
      'Bạn cùng lớp chỉ thấy tên ngắn của con (2 chữ cuối), linh vật, số sao trên Bảng thi đua, và những lời khen app tự viết trên Sân lớp (VD "Học 12 từ hôm nay"). Bạn bè không nhắn tin được cho nhau. Cô có thể tắt cả hai.',
      'Phụ huynh xem phiếu tiến độ do cô gửi.',
    ],
  },
  {
    title: 'Thẻ đăng nhập',
    lines: [
      'Thẻ QR của con như chìa khóa: giữ cẩn thận, đừng gửi cho người khác. Con vật bí mật không in trên thẻ.',
      'Mất thẻ thì báo cô cấp thẻ mới — thẻ cũ hết tác dụng ngay.',
    ],
  },
  {
    title: 'Quyền của phụ huynh',
    lines: ['Xem, sửa tên của con, hoặc xin xóa toàn bộ dữ liệu của con bất cứ lúc nào: báo cô giáo của lớp.'],
  },
]

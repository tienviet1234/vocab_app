/**
 * The Vietnamese message to show for a failed request. Pure, unit tested.
 * The server's own message always wins; otherwise the status decides — e.g. the
 * free Render plan answers 502/503 for ~30–50 s while the server wakes up, which
 * must not look like "something is wrong with what you typed".
 */
export interface Failure {
  status?: number
  /** axios error code, e.g. ERR_NETWORK, ECONNABORTED */
  code?: string
  serverMessage?: string
}

export const DEFAULT_ERROR = 'Có lỗi xảy ra, thử lại nhé.'

export function messageForFailure(f: Failure, fallback = DEFAULT_ERROR): string {
  if (f.serverMessage) return f.serverMessage
  if (f.code === 'ECONNABORTED') return 'Máy chủ trả lời quá lâu. Đợi một chút rồi thử lại nhé.'
  if (!f.status) {
    return f.code === 'ERR_NETWORK' ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' : fallback
  }
  if (f.status === 429) return 'Em thao tác nhanh quá, đợi vài phút rồi thử lại nhé.'
  if (f.status === 502 || f.status === 503 || f.status === 504) {
    return 'Máy chủ đang khởi động hoặc đang bận. Đợi khoảng 1 phút rồi thử lại nhé.'
  }
  if (f.status >= 500) return 'Máy chủ gặp lỗi. Thử lại sau ít phút nhé.'
  return fallback
}

// Same rules as the server — one source of truth, so the form never accepts
// something the server will refuse (or the other way round).
export {
  normalizeJoinCode, isJoinCodeShape, normalizeUsername, usernameProblem, passwordProblem, JOIN_CODE_LENGTH,
} from '../../server/src/utils/accountRules'

/** Suggest a username from a Vietnamese full name: "Nguyễn Bảo Anh" → "bao.anh". */
export function suggestUsername(fullName: string): string {
  const plain = fullName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!plain.length) return ''
  return plain.slice(-2).join('.').slice(0, 30)
}

// Shared by the browser scenarios.

/**
 * Stand-in for the browser's speech engine (headless Edge may or may not have voices):
 * every word the app reads aloud is recorded in window.__spoken with its language,
 * voice and speed. `voices: false` = a device with no English voice.
 */
export function speechStub({ voices = true } = {}) {
  const list = voices
    ? [{ name: 'Test US', lang: 'en-US', localService: true, default: true, voiceURI: 'us' }, { name: 'Test UK', lang: 'en-GB', localService: true, default: false, voiceURI: 'uk' }]
    : [{ name: 'Tiếng Việt', lang: 'vi-VN', localService: true, default: true, voiceURI: 'vi' }]
  window.__spoken = []
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null } }
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => list, cancel() {}, addEventListener() {}, removeEventListener() {},
      speak: (u) => window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice?.name ?? null }),
    },
  })
}
export const lastSpoken = (p) => p.evaluate(() => window.__spoken?.at(-1) ?? null)

/**
 * Answer whatever study question is on screen (flashcard first if shown).
 * `words` = { word: meaning } of the words in the session. Returns the question kind.
 * `pictures` = { emoji or picture id: word } for "👀 Nhìn hình chọn từ" questions.
 */
export async function answerCurrent(p, right, words, pictures = {}) {
  const meaningToWord = Object.fromEntries(Object.entries(words).map(([w, m]) => [m, w]))
  const card = p.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' })
  // Wait until EITHER the flashcard OR a question is on screen — deciding before the
  // page has rendered picks the wrong branch on a slow machine.
  const listen = p.getByRole('button', { name: 'Nghe lại' })
  const spokenBefore = await p.evaluate(() => window.__spoken?.length ?? 0)
  // Called with the listening question already up (and read): its reading is the last one.
  const alreadyUp = await listen.isVisible()
  const picture = p.getByText('👀 Nhìn hình, chọn từ đúng')
  await card.or(p.locator('.text-4xl')).or(listen).or(picture).first().waitFor({ timeout: 30_000 })
  if (await card.isVisible()) await card.click()
  await p.locator('.text-4xl').or(listen).or(picture).first().waitFor({ timeout: 30_000 })
  if (await picture.isVisible()) {
    // The picture is an emoji or an uploaded picture (its id is in the address).
    const pic = p.getByTestId('word-picture').first()
    const src = (await pic.locator('img').count()) ? await pic.locator('img').getAttribute('src') : ''
    const key = src ? Object.keys(pictures).find((k) => src.includes(k)) : (await pic.textContent()).trim()
    const correct = pictures[key]
    const options = p.locator('button:has(span.rounded-lg)')
    const texts = (await options.allTextContents()).map((t) => t.slice(1).trim())
    if (!correct || !texts.includes(correct)) throw new Error(`picture question: no answer for "${key}" among ${texts.join(', ')}`)
    const pick = right ? correct : texts.find((t) => t !== correct)
    await options.nth(texts.indexOf(pick)).click()
    return 'pictureChoose'
  }
  if (await listen.isVisible()) {
    // Listening question: the word is what the app just read aloud (see speechStub).
    // Wait for THIS question's reading (the app reads right after showing it).
    if (!alreadyUp) await p.waitForFunction((n) => window.__spoken.length > n, spokenBefore, { timeout: 10_000 })
    const heard = (await lastSpoken(p)).text
    if (await p.getByLabel('Gõ từ em nghe được').isVisible()) {
      await p.getByLabel('Gõ từ em nghe được').fill(right ? heard : 'zzz')
      await p.getByRole('button', { name: 'Kiểm tra' }).click()
      return 'listenType'
    }
    const options = p.locator('button:has(span.rounded-lg)')
    const texts = (await options.allTextContents()).map((t) => t.slice(1).trim())
    const pick = right ? words[heard] : texts.find((t) => t !== words[heard])
    await options.nth(texts.indexOf(pick)).click()
    return 'listenChoose'
  }
  const prompt = (await p.locator('.text-4xl').first().textContent()).trim()
  if (await p.getByLabel('Gõ từ tiếng Anh').isVisible()) {
    const word = meaningToWord[prompt] ?? prompt
    await p.getByLabel('Gõ từ tiếng Anh').fill(right ? `  ${word.toUpperCase()} ` : 'zzz')
    await p.getByRole('button', { name: 'Kiểm tra' }).click()
    return 'typing'
  }
  if (await p.getByRole('button', { name: '😊 Em nhớ' }).isVisible()) {
    await p.getByRole('button', { name: right ? '😊 Em nhớ' : '😕 Chưa nhớ' }).click()
    return 'selfGrade'
  }
  const label = (await p.locator('.font-extrabold', { hasText: /Từ nào có nghĩa là|Nghĩa của từ/ }).first().textContent()).trim()
  const options = p.locator('button:has(span.rounded-lg)')
  const texts = (await options.allTextContents()).map((t) => t.slice(1).trim())
  const correct = label.startsWith('Từ nào') ? meaningToWord[prompt] : words[prompt]
  const pick = right ? correct : texts.find((t) => t !== correct)
  await options.nth(texts.indexOf(pick)).click()
  return label.startsWith('Từ nào') ? 'meaningToWord' : 'wordToMeaning'
}

/**
 * A PARENT opens the child's account on the /join?code= page (15/12 — children no longer sign
 * up alone): child's name, secret animal, and a username/password so the
 * scenario can still log in by password later. Ends logged in as the child on /app.
 * Returns the address the child's login card holds.
 */
export async function parentSignsUp(p, { name, username, password = '123456', picture = 'Mèo Mướp' }) {
  await p.getByLabel('Họ tên của con').fill(name)
  await p.getByRole('radio', { name: picture, exact: true }).click()
  if (username) {
    await p.getByText('Con lớn, muốn thêm tên đăng nhập').click()
    await p.getByLabel('Tên đăng nhập của con').fill(username)
    await p.getByLabel('Mật khẩu của con').fill(password)
  }
  await p.getByRole('button', { name: 'Tạo thẻ cho con' }).click()
  const ready = p.getByTestId('card-ready')
  const sameName = p.getByRole('button', { name: /Đây là em khác trùng tên/ })
  await ready.or(sameName).first().waitFor({ timeout: 15_000 })
  if (await sameName.isVisible()) { await sameName.click(); await ready.waitFor({ timeout: 15_000 }) }
  const card = await p.getByTestId('card-qr').getAttribute('data-qr-value')
  await p.getByRole('button', { name: 'Cho con vào học ngay trên máy này' }).click()
  await p.waitForURL((u) => new URL(u).pathname === '/app', { timeout: 15_000 })
  return card
}

/** The same by API (username/password), then the child's password login: { accessToken, user }. */
export async function apiSignUp(base, { name, username, password = '123456', joinCode, picture = 'meo-muop' }) {
  const post = async (url, body) => {
    const r = await fetch(`${base}/api${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const json = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`POST ${url} → ${r.status} ${JSON.stringify(json)}`)
    return json.data
  }
  await post('/auth/family-signups', {
    joinCode, childName: name,
    picture, username, password, sameNameOk: true,
  })
  return post('/auth/sessions', { identifier: username, password })
}

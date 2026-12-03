// Shared by the browser scenarios.

/**
 * Answer whatever study question is on screen (flashcard first if shown).
 * `words` = { word: meaning } of the words in the session. Returns the question kind.
 */
export async function answerCurrent(p, right, words) {
  const meaningToWord = Object.fromEntries(Object.entries(words).map(([w, m]) => [m, w]))
  const card = p.getByRole('button', { name: 'Em nhớ rồi, kiểm tra thôi →' })
  // Wait until EITHER the flashcard OR a question is on screen — deciding before the
  // page has rendered picks the wrong branch on a slow machine.
  await card.or(p.locator('.text-4xl')).first().waitFor({ timeout: 30_000 })
  if (await card.isVisible()) await card.click()
  await p.locator('.text-4xl').first().waitFor({ timeout: 30_000 })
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

import { type Key, texts } from '.'

const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
const script = { hi: /[\u0900-\u097F]/, gu: /[\u0A80-\u0AFF]/ }

test.each(['hi', 'gu'] as const)('every text exists in %s with the same slots', (language) => {
  for (const [key, english] of Object.entries(texts.en) as [Key, string][]) {
    const text = texts[language][key]
    expect(text, key).toBeTruthy()
    expect(slots(text), key).toEqual(slots(english))
    // The brand name and the slots-only text have no letters to check.
    if (key !== 'entry.was' && key !== 'app') expect(text, key).toMatch(script[language])
  }
})

test('Hindi and Gujarati texts are not mixed up', () => {
  // The danda "।" belongs to both scripts, so it is left out.
  for (const text of Object.values(texts.gu)) expect(text).not.toMatch(/[\u0900-\u0963]/)
  for (const text of Object.values(texts.hi)) expect(text).not.toMatch(script.gu)
})

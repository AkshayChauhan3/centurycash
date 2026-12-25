import { texts } from '.'

test('all English texts are non-empty', () => {
  for (const [key, text] of Object.entries(texts.en)) {
    expect(text.trim(), key).toBeTruthy()
  }
})

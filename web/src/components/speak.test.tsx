import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nProvider, type Language } from '../i18n'
import { noteLanguage, sentences, type Spoken } from '../speech'
import { SpeakButton } from './SpeakButton'

class FakeLine {
  text: string
  lang = ''
  voice: { lang: string } | null = null
  onstart = () => {}
  onend = () => {}
  onerror = (_: { error: string }) => {}
  constructor(text: string) {
    this.text = text
  }
}

class FakeVoices extends EventTarget {
  voices: { lang: string }[] = ['en-IN', 'hi_IN', 'gu-IN'].map((lang) => ({ lang }))
  said: FakeLine[] = []
  getVoices = () => this.voices
  speak = (line: FakeLine) => {
    this.said.push(line)
    line.onstart()
  }
  cancel = () => this.said.at(-1)?.onerror({ error: 'canceled' })
}

let phone: FakeVoices
beforeEach(() => {
  phone = new FakeVoices()
  vi.stubGlobal('speechSynthesis', phone)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeLine)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tea: Spoken = { type: 'out', amount_paise: 50050, note: 'ચા નાસ્તો' }

function show(language: Language = 'hi', entries = [tea]) {
  render(
    <I18nProvider>
      {entries.map((entry, i) => (
        <SpeakButton key={i} entry={entry} language={language} />
      ))}
    </I18nProvider>,
  )
}
const play = () => screen.getAllByRole('button', { name: 'Read aloud' })
const finish = () => act(async () => phone.said.at(-1)!.onend())

test('a note is read in the language of its own letters', () => {
  expect(sentences(tea, 'hi')).toEqual([
    ['hi', 'नकद खर्च, 500 रुपये 50 पैसे.'],
    ['gu', 'ચા નાસ્તો'],
  ])
  expect(noteLanguage('मिठाई and tea मिठाई', 'gu')).toBe('hi')
  expect(noteLanguage('12/45', 'gu')).toBe('gu')
  expect(sentences({ ...tea, note: '' }, 'en')).toHaveLength(1)
})

test('the amount and then the note are read, each with a fitting voice', async () => {
  show()
  await userEvent.click(play()[0])
  expect(phone.said.map((line) => line.voice?.lang)).toEqual(['hi_IN'])
  await finish()
  expect(phone.said.map((line) => line.voice?.lang)).toEqual(['hi_IN', 'gu-IN'])
  expect(screen.getByRole('button', { name: 'Stop reading' })).toBeTruthy()
  await finish()
  expect(play()).toHaveLength(1)
})

test('a second tap stops, and the note is not started', async () => {
  show()
  await userEvent.click(play()[0])
  await userEvent.click(screen.getByRole('button', { name: 'Stop reading' }))
  expect(play()).toHaveLength(1)
  expect(phone.said).toHaveLength(1)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('another entry takes over', async () => {
  show('en', [tea, { type: 'in', amount_paise: 100, note: '' }])
  await userEvent.click(play()[0])
  await userEvent.click(play()[0]) // The first is now "Stop reading", so this is the second.
  expect(phone.said.map((line) => line.text)).toEqual([
    'Cash out, 500 rupees 50 paise.',
    'Cash in, 1 rupees.',
  ])
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Read aloud',
    'Stop reading',
  ])
})

test('a phone without the voice says so before it starts', async () => {
  phone.voices = [{ lang: 'en-US' }]
  show('gu')
  await userEvent.click(play()[0])
  expect((await screen.findByRole('alert')).textContent).toContain('no voice for this language')
  expect(phone.said).toHaveLength(0)
  expect(play()).toHaveLength(1)
})

test('voices that arrive late are used', async () => {
  const { voices } = phone
  phone.voices = []
  show('en')
  await userEvent.click(play()[0])
  expect(phone.said).toHaveLength(0)
  phone.voices = voices
  await act(async () => phone.dispatchEvent(new Event('voiceschanged')))
  expect(phone.said[0].voice?.lang).toBe('en-IN')
})

test('a voice that fails can be tried again', async () => {
  show('en')
  await userEvent.click(play()[0])
  await act(async () => phone.said[0].onerror({ error: 'synthesis-failed' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not available right now')
  await userEvent.click(play()[0])
  expect(screen.queryByRole('alert')).toBeNull()
  expect(phone.said).toHaveLength(2)
})

test('a phone that stays silent is not waited for', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  phone.speak = (line) => void phone.said.push(line)
  show('en')
  await userEvent.click(play()[0])
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect((await screen.findByRole('alert')).textContent).toContain('not available right now')
})

test('a browser without reading aloud says so', async () => {
  vi.stubGlobal('speechSynthesis', undefined)
  show('en')
  await userEvent.click(play()[0])
  expect((await screen.findByRole('alert')).textContent).toContain('not available right now')
})

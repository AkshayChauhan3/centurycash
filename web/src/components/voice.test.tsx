import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { api, ApiError } from '../api'
import { I18nProvider } from '../i18n'
import { SpeakButton } from './SpeakButton'
import { VoiceNote } from './VoiceNote'

class FakeSpeech {
  static last: FakeSpeech
  lang = ''
  onresult = (_: unknown) => {}
  onerror = (_: unknown) => {}
  onend = () => {}
  start = vi.fn()
  abort = vi.fn()
  stop = () => this.onend()
  constructor() {
    FakeSpeech.last = this
  }
  hear(...parts: string[]) {
    act(() => this.onresult({ results: parts.map((transcript) => [{ transcript }]) }))
  }
}

function Note({ start = '' }) {
  const [note, setNote] = useState(start)
  return (
    <I18nProvider>
      <VoiceNote value={note} onChange={setNote} startLanguage="gu" />
    </I18nProvider>
  )
}

beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeSpeech))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const box = () => screen.getByLabelText('Note') as HTMLTextAreaElement

test('spoken words are added to the note and can be corrected', async () => {
  render(<Note start="Tea:" />)
  await userEvent.click(screen.getByRole('button', { name: 'Speak note' }))
  expect(FakeSpeech.last.lang).toBe('gu-IN')
  FakeSpeech.last.hear('ચા')
  FakeSpeech.last.hear('ચા', 'નાસ્તો')
  expect(box().value).toBe('Tea: ચા નાસ્તો')
  await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
  await userEvent.type(box(), ' 2')
  expect(box().value).toBe('Tea: ચા નાસ્તો 2')
})

test('the speaking language can be changed for one note', async () => {
  render(<Note />)
  await userEvent.selectOptions(screen.getByLabelText('Speaking language'), 'hi')
  await userEvent.click(screen.getByRole('button', { name: 'Speak note' }))
  expect(FakeSpeech.last.lang).toBe('hi-IN')
})

test.each([
  ['not-allowed', /microphone is blocked/],
  ['no-speech', /Nothing was heard/],
  ['network', /did not work/],
])('%s is explained and typing still works', async (error, message) => {
  render(<Note />)
  await userEvent.click(screen.getByRole('button', { name: 'Speak note' }))
  act(() => {
    FakeSpeech.last.onerror({ error })
    FakeSpeech.last.onend()
  })
  expect(screen.getByText(message)).toBeTruthy()
  await userEvent.type(box(), 'typed')
  expect(box().value).toBe('typed')
})

test('a browser without speech says so', async () => {
  vi.unstubAllGlobals()
  render(<Note />)
  await userEvent.click(screen.getByRole('button', { name: 'Speak note' }))
  expect(screen.getByText(/not available in this browser/)).toBeTruthy()
})

test('a spoken note never passes 500 characters', async () => {
  render(<Note />)
  await userEvent.click(screen.getByRole('button', { name: 'Speak note' }))
  FakeSpeech.last.hear('x'.repeat(600))
  expect(box().value).toHaveLength(500)
})

test('read aloud explains a failure and can be tried again', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue()
  vi.spyOn(api, 'audio').mockRejectedValue(new ApiError('SPEECH_UNAVAILABLE'))
  render(
    <I18nProvider>
      <SpeakButton entryId="1" />
    </I18nProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Read aloud' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not available right now')
  expect(screen.getByRole('button', { name: 'Read aloud' })).toBeTruthy()
})

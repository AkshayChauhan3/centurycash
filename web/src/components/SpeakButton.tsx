import { LoaderCircle, Square, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useI18n } from '../i18n'

// iPhones only play sound that starts inside a tap. One shared player is started with
// silence during the tap, and may then play the real audio when it arrives.
const SILENCE =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
let player: HTMLAudioElement | null = null
let playing = 0

type State = 'idle' | 'loading' | 'playing'

export function SpeakButton({ entryId }: { entryId: string }) {
  const { t, explain } = useI18n()
  const [state, setState] = useState<State>('idle')
  const [error, setError] = useState<unknown>(null)
  const [turn, setTurn] = useState(0)

  useEffect(
    () => () => {
      if (turn && turn === playing) player?.pause()
    },
    [turn],
  )

  async function speak() {
    const mine = ++playing
    setTurn(mine)
    player ??= new Audio()
    const audio = player
    audio.pause() // Also tells another button that its turn is over.
    setError(null)

    if (state !== 'idle') return setState('idle')
    setState('loading')
    audio.src = SILENCE
    void audio.play()?.catch(() => {})
    try {
      const sound = await api.audio(`/entries/${entryId}/speech`)
      if (mine !== playing) return setState('idle')
      const url = URL.createObjectURL(sound)
      const finish = () => {
        URL.revokeObjectURL(url)
        setState('idle')
      }
      audio.src = url
      await audio.play()
      setState('playing')
      audio.addEventListener('pause', finish, { once: true })
      audio.addEventListener('ended', finish, { once: true })
    } catch (problem) {
      setState('idle')
      if (mine === playing) setError(problem)
    }
  }

  return (
    <>
      <button type="button" className="btn btn-icon shrink-0 text-accent-text" onClick={speak}>
        {state === 'loading' && (
          <LoaderCircle size={20} className="motion-safe:animate-spin" aria-hidden />
        )}
        {state === 'playing' && <Square size={18} aria-hidden />}
        {state === 'idle' && <Volume2 size={20} aria-hidden />}
        <span className="sr-only">{t(state === 'idle' ? 'speak.play' : 'speak.stop')}</span>
      </button>
      {error !== null && (
        <p role="alert" className="col-span-full px-4 pb-3 text-sm font-medium text-out">
          {explain(error)}
        </p>
      )}
    </>
  )
}

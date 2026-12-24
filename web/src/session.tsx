import { type FirebaseError, initializeApp } from 'firebase/app'
import {
  type Auth,
  connectAuthEmulator,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, ApiError, connectSession, type Me } from './api'
import { useI18n } from './i18n'

type Config = { projectId: string; apiKey: string; local: boolean }

let connecting: Promise<Auth> | null = null

async function connect(): Promise<Auth> {
  const { local, ...config } = await api.get<Config>('/config')
  const auth = getAuth(initializeApp(config))
  if (local) connectAuthEmulator(auth, window.location.origin, { disableWarnings: true })
  connectSession({
    getToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
    onLoggedOut: () => void signOut(auth),
  })
  return auth
}

function getFirebase(): Promise<Auth> {
  connecting ??= connect().catch((error) => {
    connecting = null // So that "Try again" really tries again.
    throw error
  })
  return connecting
}

export type LoginResult = 'ok' | 'wrong' | 'too_many'

async function check(attempt: () => Promise<unknown>): Promise<LoginResult> {
  try {
    await attempt()
    return 'ok'
  } catch (error) {
    const code = (error as FirebaseError).code
    if (code === 'auth/too-many-requests') return 'too_many'
    if (code === 'auth/network-request-failed') throw new ApiError('NETWORK')
    return 'wrong'
  }
}

type Session = {
  me: Me | null
  state: 'loading' | 'ready' | 'failed'
  retry: () => void
  login: (username: string, secret: string) => Promise<LoginResult>
  /** Asks for the password again before something that cannot be undone. */
  confirmPassword: (secret: string) => Promise<LoginResult>
  logout: () => Promise<void>
  change: (settings: Partial<Pick<Me, 'screen_lang' | 'voice_lang'>>) => Promise<void>
}

const Context = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const { setLanguage } = useI18n()
  const [me, setMe] = useState<Me | null>(null)
  const [state, setState] = useState<Session['state']>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stop: (() => void) | undefined
    let ended = false
    getFirebase()
      .then((auth) => {
        if (ended) return
        stop = onAuthStateChanged(auth, async (user) => {
          try {
            const next = user ? await api.get<Me>('/me') : null
            if (ended) return
            if (next) setLanguage(next.screen_lang)
            setMe(next)
            setState('ready')
          } catch (error) {
            // A refused login signs out, which brings us back here with no user.
            if (!(error instanceof ApiError && error.code === 'LOGIN_REQUIRED')) setState('failed')
          }
        })
      })
      .catch(() => !ended && setState('failed'))
    return () => {
      ended = true
      stop?.()
    }
  }, [attempt, setLanguage])

  const retry = useCallback(() => {
    setState('loading')
    setAttempt((count) => count + 1)
  }, [])

  const login = useCallback(async (username: string, secret: string): Promise<LoginResult> => {
    const auth = await getFirebase()
    const email = `${username.trim().toLowerCase()}@hisab.invalid`
    return check(() => signInWithEmailAndPassword(auth, email, secret))
  }, [])

  const confirmPassword = useCallback(async (secret: string): Promise<LoginResult> => {
    const { currentUser } = await getFirebase()
    if (!currentUser?.email) throw new ApiError('LOGIN_REQUIRED')
    const credential = EmailAuthProvider.credential(currentUser.email, secret)
    return check(() => reauthenticateWithCredential(currentUser, credential))
  }, [])

  const logout = useCallback(async () => signOut(await getFirebase()), [])

  const change = useCallback<Session['change']>(async (settings) => {
    setMe(await api.patch<Me>('/me', settings))
  }, [])

  const value = useMemo(
    () => ({ me, state, retry, login, confirmPassword, logout, change }),
    [me, state, retry, login, confirmPassword, logout, change],
  )
  return <Context value={value}>{children}</Context>
}

export function useSession(): Session {
  const value = useContext(Context)
  if (!value) throw new Error('useSession needs SessionProvider')
  return value
}

/** The logged-in person, for pages that only exist after login. */
export function useMe(): Me {
  const { me } = useSession()
  if (!me) throw new Error('useMe needs a logged-in user')
  return me
}

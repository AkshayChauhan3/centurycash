import { useEffect, useState } from 'react'

type Status = 'checking' | 'connected' | 'failed'

const messages: Record<Status, string> = {
  checking: 'Connecting…',
  connected: 'API connected',
  failed: 'API not connected. Start the API, then reload this page.',
}

export default function App() {
  const [status, setStatus] = useState<Status>('checking')

  useEffect(() => {
    fetch('/api/health')
      .then((response) => setStatus(response.ok ? 'connected' : 'failed'))
      .catch(() => setStatus('failed'))
  }, [])

  return (
    <main className="grid min-h-dvh place-content-center gap-2 p-4 text-center">
      <h1 className="text-3xl font-semibold">Hisab</h1>
      <p role="status">{messages[status]}</p>
    </main>
  )
}

/** Which Firebase a command works on: the local one, or with "--live PROJECT" the real one. */

import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { isLocal, projectId, allowOwnGoogleLogin } from '../server/firebase.ts'

/** Returns the other words of the command. Stops unless a live project is confirmed. */
export async function chooseTarget(action: string): Promise<string[]> {
  const { values, positionals } = parseArgs({
    options: { live: { type: 'string' } },
    allowPositionals: true,
  })
  if (!values.live) {
    if (!isLocal()) throw new Error('This is not the local Firebase. Add: --live PROJECT')
    return positionals
  }

  delete process.env.FIRESTORE_EMULATOR_HOST
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST
  process.env.GOOGLE_CLOUD_PROJECT = values.live
  allowOwnGoogleLogin()

  console.log(`${action} on the LIVE project "${projectId()}".`)
  const ask = createInterface({ input: process.stdin, output: process.stdout })
  const ended = new Promise<string>((done) => ask.once('close', () => done('')))
  const typed = await Promise.race([ask.question('Type the project name to go on: '), ended])
  ask.close()
  if (typed.trim() !== values.live) throw new Error('The name does not match. Nothing was changed.')
  return positionals
}

/** Run a command and show a failure as one plain line. */
export async function run(command: () => Promise<void>) {
  try {
    await command()
    process.exit(0)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

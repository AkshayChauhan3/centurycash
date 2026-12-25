/** Daily branch Hisab sheet — digital version of the paper settlement sheet. */

import { Hono } from 'hono'
import { z } from 'zod'
import { adminOnly, type Env, loggedIn } from './auth.ts'
import { body, day, MAX_PAISE } from './fields.ts'
import { record } from './firebase.ts'

const RowItem = z.strictObject({
  label: z.string().trim().max(80),
  amount_paise: z.int().min(0).max(MAX_PAISE),
})

const StaffRow = z.strictObject({
  name: z.string().trim().max(60),
  remark: z.string().trim().max(80).default(''),
})

const HisabBody = z.strictObject({
  branch: z.string().trim().min(1).max(60),
  receipts: z.array(RowItem).max(100),
  payables: z.array(RowItem).max(100),
  staff_absent: z.array(StaffRow).max(50),
  online_in: z.array(RowItem).max(50),
  expenses: z.array(RowItem).max(100),
  settlement: z.array(RowItem).max(50),
})

export type HisabSheetData = z.infer<typeof HisabBody>

const defaultRows = (labels: string[]) => labels.map((label) => ({ label, amount_paise: 0 }))

/** Default template matching the Raopura branch paper Hisab sheet. */
export function defaultHisabSheet(): HisabSheetData {
  return {
    branch: 'RAOPURA',
    receipts: defaultRows([
      'Opening Balance',
      'Cash Booking',
      "Yesterday's Credit",
      'Krupal Booking',
    ]),
    payables: defaultRows(['']),
    staff_absent: [],
    online_in: defaultRows(['']),
    expenses: defaultRows([
      'Mail - Raopura Delivery',
      'Mail - Dandia Bazar Delivery',
      'GVT Delivery',
      'Mail - Nagarwada Delivery',
      'Mail - Rajmahel Road',
      'Mehul Raopura Delivery',
      'Parcel - Raopura',
      'Parcel - Siyapura',
      'Parcel - Rajmahel Road',
      'Parcel - Dandia Bazar',
      'Dhanvantari Pickup',
      'Raopura Pickup',
      'Karelibaug Pickup',
      'RO Load',
      'Mehul Petrol',
      'Aayush Bank',
    ]),
    settlement: defaultRows([
      'Pending to Receive',
      'Given to Harsukhbhai',
      'Online',
      'Staff Advance',
      'Tirupati Crossing',
      'Balance Forward',
      'Online Payment',
    ]),
  }
}

export const hisab = new Hono<Env>()
  .use(loggedIn, adminOnly)
  .get('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const doc = await record('hisab_sheets', date).get()
    if (!doc.exists) {
      return c.json({ date, saved: false, ...defaultHisabSheet() })
    }
    const data = doc.data() as HisabSheetData & { updated_at?: { toDate: () => Date } }
    return c.json({
      date,
      saved: true,
      branch: data.branch,
      receipts: data.receipts ?? [],
      payables: data.payables ?? [],
      staff_absent: data.staff_absent ?? [],
      online_in: data.online_in ?? [],
      expenses: data.expenses ?? [],
      settlement: data.settlement ?? [],
      ...(data.updated_at && { updated_at: data.updated_at.toDate() }),
    })
  })
  .put('/:date', async (c) => {
    const date = day.parse(c.req.param('date'))
    const payload = await body(c, HisabBody)
    const now = new Date()
    await record('hisab_sheets', date).set({
      ...payload,
      date,
      updated_by: c.get('user').id,
      updated_at: now,
    })
    return c.json({ date, saved: true, ...payload, updated_at: now })
  })

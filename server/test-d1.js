// Local D1 + R2 (Miniflare, no network) with every migration applied, for the tests.
import { readdir, readFile } from 'node:fs/promises'
import { Miniflare } from 'miniflare'

const folder = new URL('./migrations/', import.meta.url)
const schema = (
  await Promise.all(
    (await readdir(folder))
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .map((name) => readFile(new URL(name, folder), 'utf8')),
  )
).join('\n')

const instances = []

// Starting Miniflare takes most of a second, so one instance offers several empty databases and
// buckets. Each call to `miniflare()` takes the next pair; none is used twice.
const SLOTS = Array.from({ length: 16 }, (_, index) => index)
let free = []

// Miniflare's own D1 proxy makes a blocking call for each `prepare` and `bind` (about 30 ms on
// Windows). Here the statement is built inside the local Worker, on the same D1, in one request.
const SCRIPT = `export default {
  async fetch(request, env) {
    const { slot, method, statements } = await request.json()
    const db = env['DB' + slot]
    try {
      const [first, ...rest] = statements.map(({ sql, params }) => {
        const statement = db.prepare(sql)
        return params.length ? statement.bind(...params) : statement
      })
      const value = method === 'batch' ? await db.batch([first, ...rest]) : await first[method]()
      return Response.json({ value })
    } catch (error) {
      return Response.json({ error: error.message })
    }
  },
}`

function directD1(mf, slot) {
  const send = async (method, statements) => {
    const response = await mf.dispatchFetch('http://d1.test', {
      method: 'POST',
      body: JSON.stringify({ slot, method, statements }),
    })
    const { value, error } = await response.json()
    if (error !== undefined) throw new Error(error)
    return value
  }
  const statement = (sql, params = []) => ({
    sql,
    params,
    bind(...values) {
      // JSON would turn `undefined` into null and hide the error the real D1 gives.
      for (const value of values)
        if (value !== null && !['string', 'number', 'boolean'].includes(typeof value))
          throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported`)
      return statement(sql, values)
    },
    first: () => send('first', [{ sql, params }]),
    all: () => send('all', [{ sql, params }]),
    run: () => send('run', [{ sql, params }]),
  })
  return {
    prepare: (sql) => statement(sql),
    batch: (list) => send('batch', list),
  }
}

export async function miniflare() {
  if (!free.length) {
    const mf = new Miniflare({
      modules: true,
      script: SCRIPT,
      d1Databases: SLOTS.map((slot) => `DB${slot}`),
      r2Buckets: SLOTS.map((slot) => `BLOBS${slot}`),
    })
    instances.push(mf)
    free = SLOTS.map((slot) => ({ mf, slot }))
  }
  const { mf, slot } = free.shift()
  const db = await mf.getD1Database(`DB${slot}`)
  // exec runs one statement per line; CRLF checkouts leave `\r` on `--` comments.
  await db.exec(
    schema
      .replace(/--.*\r?\n/g, '')
      .split(';')
      .map((statement) => statement.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(';\n'),
  )
  return { db: directD1(mf, slot), bucket: await mf.getR2Bucket(`BLOBS${slot}`) }
}

miniflare.dispose = () => {
  free = []
  return Promise.all(instances.splice(0).map((mf) => mf.dispose()))
}

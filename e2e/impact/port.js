import { connect } from 'node:net'

const answers = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port })
    const end = (value) => {
      socket.destroy()
      resolve(value)
    }
    socket.once('connect', () => end(true)).once('error', () => end(false))
    socket.setTimeout(500, () => end(false))
  })

// The first free port, so another project or another run on 5199 does not get in the way.
// Workers load this file again after the server is up: they inherit the choice from here.
export async function freePort() {
  for (let port = 5199; port < 5299; port++) {
    const used = await Promise.all(['127.0.0.1', '::1'].map((host) => answers(host, port)))
    if (!used.includes(true)) return port
  }
  throw new Error('Nenhuma porta livre entre 5199 e 5298 para os testes E2E.')
}

import { createServer } from 'node:net'

export async function localPort() {
  const server = createServer()
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

import 'dotenv/config'
import { loadConfig } from './config'
import { Store } from './store'
import { buildHttp } from './http'

const config = loadConfig(process.env)
const store = new Store(config.dbPath)

const app = await buildHttp({
  config,
  onClient: () => {},
})
await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`Sidecar server on http://localhost:${config.port}`)
void store

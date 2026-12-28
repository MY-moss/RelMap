// The Node ABI used by vitest differs from the pinned Electron ABI.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const npm = process.env.npm_execpath
if (!npm) throw Error('Start this script with npm run native:electron')
const result = spawnSync(process.execPath, [npm, 'rebuild', 'better-sqlite3'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    npm_config_runtime: 'electron',
    npm_config_target: require('electron/package.json').version,
    npm_config_disturl: 'https://electronjs.org/headers',
  },
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1

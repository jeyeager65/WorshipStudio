import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  verifyE2eBinaryIdentifier,
  resetAppDataDir,
  startDevServer,
  stopDevServer,
  tauriServiceEntry,
  tauriCapabilities,
} from './helpers/harness.js'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

// Same harness as wdio.conf.js (see that file and helpers/harness.js), but a different spec:
// one tutorial's video/topics/<topic>/record.js, which drives the app and records it instead of
// asserting anything. Run through video/record.mjs, which sets VIDEO_TOPIC and handles the
// narration and mux phases either side — see notes/help-system-plan.md.

const topic = process.env.VIDEO_TOPIC
if (!topic) throw new Error('VIDEO_TOPIC is not set — run "node video/record.mjs <topic>" instead.')

let viteDevServer

export const config = {
  runner: 'local',
  specs: [`./video/topics/${topic}/record.js`],
  maxInstances: 1,
  maxInstancesPerCapability: 1,

  onPrepare: async function () {
    verifyE2eBinaryIdentifier()
    resetAppDataDir()
    viteDevServer = await startDevServer()
  },

  services: [tauriServiceEntry()],

  capabilities: [tauriCapabilities],

  logLevel: 'info',
  bail: 0,
  waitforTimeout: 10000,
  connectionRetryTimeout: 90000,
  connectionRetryCount: 3,

  framework: 'mocha',
  mochaOpts: {
    ui: 'bdd',
    // A recording holds for every narration line, so it runs minutes, not the test suite's
    // 60s — generous enough for the longest tutorial plus seeding.
    timeout: 900000,
  },
  reporters: ['spec'],

  afterTest: async function (test, context, { passed }) {
    if (!passed) {
      const dir = path.resolve(__dirname, 'screenshots')
      await import('node:fs').then((fs) => fs.mkdirSync(dir, { recursive: true }))
      const file = path.join(dir, `${test.parent} - ${test.title}`.replace(/[^a-z0-9-_ ]/gi, '_') + '.png')
      await browser.saveScreenshot(file)
      console.log(`Screenshot saved: ${file}`)
    }
  },

  onComplete: function () {
    stopDevServer(viteDevServer)
  },
}

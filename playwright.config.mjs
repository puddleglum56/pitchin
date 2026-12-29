import {defineConfig} from '@playwright/test'

const port=Number(process.env.TEST_PORT||4189)
export default defineConfig({
  testDir:'./test/browser',
  reporter:'line',
  workers:2,
  timeout:25_000,
  use:{
    baseURL:'http://127.0.0.1:'+port+'/pitchin/',
    actionTimeout:5000,
    reducedMotion:'reduce',
    serviceWorkers:'block',
    trace:'retain-on-failure',
    launchOptions:{executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']}
  },
  webServer:{
    command:'node scripts/serve.mjs',
    env:{PORT:String(port)},
    url:'http://127.0.0.1:'+port+'/pitchin/',
    reuseExistingServer:false
  }
})

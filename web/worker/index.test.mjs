import { describe, expect, it } from 'vitest'
import worker from './index.js'

const assets = { fetch: async () => new Response('app') }
const env = { ASSETS: assets, REDIRECT_TO_IM: 'on' }

describe('web worker', () => {
  it('forwards old live.mcreatik.com links to the same page on im.mcreatik.com', async () => {
    const res = await worker.fetch(new Request('https://live.mcreatik.com/e/arun-priya-7k3d?x=1'), env)
    expect(res.status).toBe(301)
    expect(res.headers.get('Location')).toBe('https://im.mcreatik.com/e/arun-priya-7k3d?x=1')
  })

  it('serves the old address directly while the redirect is off (im.mcreatik.com not attached yet)', async () => {
    const res = await worker.fetch(new Request('https://live.mcreatik.com/e/arun'), { ASSETS: assets })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('app')
  })

  it('serves the app on im.mcreatik.com', async () => {
    const res = await worker.fetch(new Request('https://im.mcreatik.com/admin'), env)
    expect(await res.text()).toBe('app')
  })
})

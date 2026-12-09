import { describe, expect, it } from 'vitest'
import worker from './index.js'

const env = { ASSETS: { fetch: async () => new Response('app') } }

describe('web worker', () => {
  it('forwards old live.mcreatik.com links to the same page on im.mcreatik.com', async () => {
    const res = await worker.fetch(new Request('https://live.mcreatik.com/e/arun-priya-7k3d?x=1'), env)
    expect(res.status).toBe(301)
    expect(res.headers.get('Location')).toBe('https://im.mcreatik.com/e/arun-priya-7k3d?x=1')
  })

  it('serves the app on im.mcreatik.com', async () => {
    const res = await worker.fetch(new Request('https://im.mcreatik.com/admin'), env)
    expect(await res.text()).toBe('app')
  })
})

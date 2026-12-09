// Serves the web app's static files. The old address live.mcreatik.com (printed on QR cards and shared links before
// the move to im.mcreatik.com) forwards for good, keeping the path and query, so every old link keeps working.
const OLD_HOSTS = { 'live.mcreatik.com': 'im.mcreatik.com', 'www.live.mcreatik.com': 'im.mcreatik.com' }

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const target = OLD_HOSTS[url.hostname]
    if (target) {
      url.hostname = target
      url.protocol = 'https:'
      return Response.redirect(url.toString(), 301)
    }
    return env.ASSETS.fetch(request)
  },
}

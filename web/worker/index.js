// Serves the web app's static files. The old address live.mcreatik.com (printed on QR cards and shared links before
// the move to im.mcreatik.com) forwards to the same page there, path and query kept, but ONLY while the Worker
// variable REDIRECT_TO_IM is "on". Turn it on only after im.mcreatik.com is attached to this Worker and opens,
// otherwise every old link would land on an address that does not exist.
const OLD_HOSTS = { 'live.mcreatik.com': 'im.mcreatik.com', 'www.live.mcreatik.com': 'im.mcreatik.com' }

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const target = env.REDIRECT_TO_IM === 'on' ? OLD_HOSTS[url.hostname] : undefined
    if (target) {
      url.hostname = target
      url.protocol = 'https:'
      return Response.redirect(url.toString(), 301)
    }
    return env.ASSETS.fetch(request)
  },
}

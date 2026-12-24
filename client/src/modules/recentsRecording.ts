export function recordingState(settings: {post: boolean; search: boolean}, paused: boolean) {
  const post = !paused && settings.post
  const search = !paused && settings.search
  const status = paused ? 'paused' : post && search ? 'on' : post ? 'no-search' : search ? 'no-post' : 'off'
  const message = {
    on: '',
    paused: 'Private session pauses saving in this tab',
    off: 'Saving is off on this device',
    'no-search': 'Searches aren’t saved on this device',
    'no-post': 'Viewed posts aren’t saved on this device'
  }[status]
  const after = !paused || (settings.post && settings.search) ? ''
    : settings.post ? 'Searches stay off afterwards.'
    : settings.search ? 'Viewed posts stay off afterwards.'
    : 'Saving stays off afterwards.'
  return { post, search, status, message, after } as const
}

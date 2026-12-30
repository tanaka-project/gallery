// Permissions for a Danbooru API key used with Tanaka, grouped by what they
// enable. Reads are sent with the key too, so a Member or Gold account keeps
// its higher rate limit and tag limit. Keep docs/technical/boards.md in sync.
export const danbooruPermissions = [
  { purpose: 'Check the account', permissions: ['users:profile'] },
  {
    purpose: 'Browse and search',
    permissions: ['posts:index', 'posts:show', 'posts:random', 'counts:posts', 'autocomplete:index', 'tags:index', 'related_tags:show', 'explore/posts:popular', 'iqdb_queries:create']
  },
  {
    purpose: 'Post details',
    permissions: ['notes:index', 'comments:index', 'artist_commentaries:index', 'pools:index', 'pools:show', 'wiki_pages:index', 'wiki_pages:show', 'artists:index', 'artists:show']
  },
  { purpose: 'Favorites', permissions: ['favorites:index', 'favorites:create', 'favorites:destroy'] },
  { purpose: 'Votes', permissions: ['post_votes:index', 'post_votes:create', 'post_votes:destroy'] },
  { purpose: 'Comments', permissions: ['comments:create', 'comments:update', 'comments:destroy', 'comment_votes:create', 'comment_votes:destroy'] },
  { purpose: 'Pins (saved searches)', permissions: ['saved_searches:index', 'saved_searches:create', 'saved_searches:update', 'saved_searches:destroy'] },
  {
    purpose: 'Albums (favorite groups)',
    permissions: ['favorite_groups:index', 'favorite_groups:show', 'favorite_groups:create', 'favorite_groups:update', 'favorite_groups:destroy', 'favorite_groups:add_post', 'favorite_groups:remove_post']
  }
] as const

# Changelog

All notable changes to Tanaka are documented here.

## [0.11.0] - 2027-01-02

> A Feed full of pins?! Tanaka is hungry, but not THAT hungry!

### Added
- Feed brings your pinned searches together in one gallery, newest posts first, without duplicates.
- Open Feed from Pins or press G then 0 when signed in.
- Choose which pins to include in Feed, or filter the whole Feed by rating.
- Only searches sorted by newest first are included by default.

### Improved
- Drag your pins to rearrange them, with thumbnail previews for the first four.
- Pins show their saved ratings and filters.
- Pin the same search again with different ratings to update the existing pin.
- On desktop, switch between Pins and Search in the same side panel.
- Gallery remembers whether you last browsed Posts or Feed.

### Changed
- The main gallery hides posts without an image by default, with an option to show them in Search & filters.
- Favorites, albums and pools still show posts without an image.

## [0.10.2] - 2027-01-01

> Tanaka caught a thumbnail trying to escape through the edge of the screen!

### Improved
- The Post viewer editor makes it easier to edit and rearrange sections.
- Gallery thumbnails group their icons together and distinguish animations from videos.
- Image search results color-code match percentages by similarity.
- Enlarged thumbnails stay within the visible area when you hover over them.

### Fixed
- Opening a new page starts at the top even if you scrolled down on the previous one.
- You can click anywhere on a two-way switch to toggle it.
- Fixed a gap at the bottom of the post viewer's side panel.
- Previously viewed images are less likely to fail when copying them or displaying ambient glow.

## [0.10.1] - 2027-01-01

> The icons have been practicing their formation for weeks!

### Improved
- Buttons and menus across Tanaka now use more consistent icon styles and sizes.

## [0.10.0] - 2027-01-01

> Tanaka knows where that picture came from! Now, where did Tanaka come from?

### Added
- Search by image by pasting a picture or an image URL, dropping a file onto the page, or using the image button in the search bar.
- Tanaka checks your boards for exact matches before looking for visually similar images.
- Connect your Danbooru account to use IQDB or save your own SauceNAO API key in the Vault.
- Browse matches in the gallery, reveal weaker matches and follow links to other sources.
- Use Find similar on a post to search with its image.
- Choose which search engines to use and whether to open clear matches automatically in Preferences.

### Improved
- Click a selected search tag to edit it in place.
- Press Shift+Enter to exclude a tag.
- Small sets of search results leave more room around tall thumbnails.

## [0.9.0] - 2026-12-27

> Tanaka was told to mark the important parts. She may have drawn in the margins a little.

### Added
- Drag the Timeline on the right edge of Posts, Favorites and pools to jump through dates or positions.
- Pull left while dragging to zoom in on a date, or keep pulling to cancel.
- The Timeline remembers where you jumped from so you can easily return.
- Click or long-press the left margin to bookmark your place in a search, Favorites or a pool.
- Bookmarks sync across devices when signed in, stay on the device for guests and are temporary in Private sessions.
- Margin notes highlight dates, favorites and high-scoring posts, with optional hand-drawn reactions to what you're browsing.
- Use the gallery's layout menu to customize Margin notes or turn off the Timeline.
- Resume a Series directly in the post viewer where you left off, even on another device when signed in.
- Private sessions and disabled post recording pause reading progress.

## [0.8.1] - 2026-12-25

> Okay, fine. You can peek at tomorrow's page.

### Fixed
- Starting with the next update, you can read the new release notes before reloading Tanaka.
- Tanaka no longer asks you to reload when you're already running the latest version.

## [0.8.0] - 2026-12-25

> Tanaka put up curtains! Now she can peek through them responsibly.

### Improved
- Mobile search keeps rating filters within reach while you browse tags.
- The Filters button on mobile shows how many other filters are active.
- Typing in mobile search takes you back to tag suggestions.

### Changed
- Drag the curtain over the ratings you want to blur, from Explicit alone to all four ratings.
- You can now adjust thumbnail blur in Preferences as well as in the gallery.

## [0.7.0] - 2026-12-25

> Tanaka started a diary! You can read it, but no peeking at tomorrow's page.

### Added
- You can now browse Tanaka's release history on the Changelog page.

## [0.6.1] - 2026-12-25

> Tanaka can tell a mouse from a pad! Most of the time.

### Improved
- You can now pan your avatar while cropping it with a trackpad.
- The post viewer and avatar editor recognize slower mouse wheel movements when zooming.
- Panning and zooming gestures are now distinguished a little better.

### Fixed
- Quick drags in the avatar editor are less likely to trigger a double tap.
- Post information no longer fades at the edges when displayed below the image.

## [0.6.0] - 2026-12-24

> Tanaka got a new mask for Christmas! It even sparkles a little.

### Added
- The Recents icon and timeline now indicate if some browsing activity isn't being recorded.

### Improved
- Private session masks follow the shape of your avatar's face more closely and adapt their colors to the image.
- Mobile Home keeps your avatar and account controls steady as you scroll.
- Opening and dismissing Home on mobile follows your swipe more closely, including when you let go mid-gesture.
- Mobile search uses the full screen and lets you interrupt the opening animation to scroll through tags.
- The active navigation icon animates when you open mobile Home.

### Fixed
- The mobile navigation bar behaves better as Safari's toolbar changes size.
- The mobile search panel handle stays clear of the status bar in the installed app.
- The keyboard skip link stays visible above open panels when focused.

## [0.5.0] - 2026-12-23

> Some boards are a little shy. Tanaka can knock on the door for you, if you ask!

### Added
- Board settings now show whether Tanaka can reach a board and whether your browser can read it directly.
- You can allow Tanaka to send authenticated read requests on your behalf for boards your browser cannot access directly.

### Changed
- Authenticated reads go directly to the board whenever possible.
- Sending board credentials through Tanaka is off by default and requires your permission for each board.

### Fixed
- Opening a board before your session finishes loading no longer sends the first request as a guest.
- Board errors now include more useful explanations when available.
- The post viewer keeps loading more posts even when the gallery behind it is inactive.

## [0.4.0] - 2026-12-22

> Every magical girl needs a secret identity. Tanaka brought a mask!

### Added
- Data saver reduces image downloads and pauses offline copies of favorites across all tabs.
- You can choose how many neighboring posts to preload while browsing.
- Signed-in users can start a Private session that pauses Recents recording, favorite downloads and new image cache entries in the current tab.
- Your avatar wears a fitted mask during a Private session.
- Data saver, Private session and individual Preferences sections are available in the Command Palette and keyboard shortcut settings.

### Improved
- Account menus on desktop and mobile now share the same browsing controls.
- The navigation bar shows when Data saver or Private session is active.
- The Command Palette shows the order of keys in multi-step shortcuts.

### Changed
- Zooming with Data saver enabled keeps using the sample image instead of downloading the original.

## [0.3.0] - 2026-12-21

> Tanaka packed your albums for the trip! Did anyone remember to pack the internet?

### Added
- Shared post links can show image and video previews for General, Sensitive and Safe posts.
- Guests can open shared albums from more boards, including boards their browser cannot reach directly.
- You can remove posts from an album through the post menu when you have permission to do so.

### Improved
- Albums and favorites show locally saved content immediately while checking for updates.
- Recents and Pools explain when they are unavailable offline.
- Brief sync operations no longer flash a status indicator.
- Discord notifications now use Tanaka's name and avatar.

### Fixed
- Safari handles touch and trackpad swipes between posts more reliably in landscape and wide layouts.
- Failed image loads no longer cause Chromium to crash.
- Temporary network failures when opening a post are retried automatically.
- Shared albums distinguish loading failures from deleted posts.
- Passkey sign-in works with providers that could previously fail.

## [0.2.0] - 2026-12-20

> Tanaka wrote a guide to finding your way around. Now, could someone please find Tanaka in all this snow?

### Added
- A new Help page explains browsing, search, ratings and account features with interactive examples.
- Try different rating blur settings on a sample post in Help.
- Start a guided tour from Help or the Command Palette to learn your way around Tanaka.
- A familiar face awaits you buried in the snow.

### Improved
- Tooltips open closer to their controls and stay in place as their text wraps.
- Tags, titles and body text remain selectable without accidentally selecting nearby controls.

## [0.1.0] - 2026-12-20

> Tanaka is Tanaka! Is it still a grand opening if the gallery has no doors?

### Added
- Tanaka is now in public beta and you can browse supported boards like Danbooru and Safebooru without an account.
- Search one board or several at once and type tags with spaces instead of underscores.
- Choose which ratings to blur in the gallery.
- Read translations, comments and tag wiki entries without leaving the post.
- Collect posts from different boards in one album, share it by link or invite friends to add to it.
- Connect your board accounts to sync favorites in both directions.
- Install Tanaka on your phone or desktop and revisit previously loaded posts offline.

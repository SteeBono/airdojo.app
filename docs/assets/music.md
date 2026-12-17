# Music

The soundtrack is configured in `src/audio/MusicPlaylist.ts`. `MusicManager.ts` and `GlobalMusic.tsx` handle playback; `NowPlayingToast.tsx` displays artist credits and original listening links.

## Add a track

Place a properly licensed recording in `assets-src/audio/music/` locally, then add a unique playlist entry:

```ts
{
  id: 'my-track',
  title: 'Track title',
  artist: 'Artist name',
  src: '/audio/music/my-track.mp3',
  originalUrl: 'https://example.com/track',
}
```

Use the actual original listening URL in a contribution. `artworkUrl` is optional; only use artwork that can be displayed under its license. Keep attribution even if not strictly required by the license. Check playback, next-track behaviour and the now-playing link.

MP3 files are ignored by default to prevent accidental commits. Add an exception to `.gitignore` only for recordings explicitly cleared for source distribution.

The existing playlist contains four tracks. The source archive retains their metadata but not the recordings pending permission to redistribute standalone files. Do not assume a music license for use in a game also allows republishing the MP3 in a public repository.

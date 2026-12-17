export interface MusicTrack {
  id: string
  title: string
  artist?: string
  originalUrl?: string
  artworkUrl?: string
  src: string
}

// Add only tracks licensed for distribution as part of AirDojo.
export const MUSIC_PLAYLIST: readonly MusicTrack[] = [
  {
    id: 'track-01',
    title: 'Adrenaline Lover',
    src: '/audio/music/bodleasons-adrenaline-lover.mp3',
    artist: 'BoDleasons',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-adrenaline-lover-143586',
  },
  {
    id: 'track-02',
    title: 'Liquid Beats',
    src: '/audio/music/rhythmrider-liquid-beats.mp3',
    artist: 'RhythmRider',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-liquid-beats-295556/',
  },
  {
    id: 'track-03',
    title: 'Rain',
    src: '/audio/music/sixicane-rain.mp3',
    artist: 'Sixicane',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-rain-344718/',
  },
  {
    id: 'track-05',
    title: 'EDM – Rally DESERT 6',
    src: '/audio/music/otomotive-music-content-edm-rally-desert-6.mp3',
    artist: 'Otomotive Music Content',
    originalUrl: 'https://pixabay.com/music/edm-edm-rally-desert-6-466933/',
  },
]

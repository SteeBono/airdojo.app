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
    src: '/audio/music/bodleasons-adrenaline-lover-143586.mp3',
    artist: 'BoDleasons',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-adrenaline-lover-143586',
    artworkUrl: 'https://cdn.pixabay.com/audio/2023/03/22/23-01-47-470_200x200.jpg',
  },
  {
    id: 'track-02',
    title: 'Liquid Beats',
    src: '/audio/music/rhythmrider-liquid-beats-295556.mp3',
    artist: 'RhythmRider',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-liquid-beats-295556/',
    artworkUrl: 'https://cdn.pixabay.com/audio/2025/02/01/13-06-41-657_200x200.png',
  },
  {
    id: 'track-03',
    title: 'Rain',
    src: '/audio/music/sixicane-rain-344718.mp3',
    artist: 'Sixicane',
    originalUrl: 'https://pixabay.com/music/drum-n-bass-rain-344718/',
    artworkUrl: 'https://cdn.pixabay.com/audio/2025/05/21/15-43-29-237_200x200.jpg',
  },
  {
    id: 'track-05',
    title: 'EDM – Rally DESERT 6',
    src: '/audio/music/otomotive-music-content-edm-rally-desert-6-466933.mp3',
    artist: 'Otomotive Music Content',
    originalUrl: 'https://pixabay.com/music/edm-edm-rally-desert-6-466933/',
    artworkUrl: 'https://cdn.pixabay.com/audio/2026/01/15/18-38-53-256_200x200.jpeg',
  },
]

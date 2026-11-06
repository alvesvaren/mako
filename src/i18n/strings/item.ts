import { defineStrings } from '../define';

/** The details page of a movie, series or episode. */
export const item = defineStrings({
  en: {
    play: 'Play',
    /** `episode` is a label such as "S1:E3". */
    playEpisode: (episode: string) => `Play ${episode}`,
    /** `position` is a clock time such as "12:34". */
    resume: (position: string) => `Resume from ${position}`,
    fromStart: 'Start over',
    markPlayed: 'Mark as watched',
    markUnplayed: 'Mark as unwatched',
    episodes: 'Episodes',
    season: (number: number) => `Season ${number}`,
    untitled: 'Untitled',
    partOf: (collection: string) => `Part of ${collection}`,
    noOverview: 'No description.',
    runtime: (hours: number, minutes: number) => (hours ? `${hours} h ${minutes} min` : `${minutes} min`),
    noSeasonsTitle: 'No seasons yet',
    noSeasonsMessage: 'The server has no episodes of this series.',
    noEpisodesTitle: 'No episodes in this season',
    addFavorite: 'Add to favorites',
    removeFavorite: 'Remove from favorites',
    /** `day` is from `formatAirDay`, such as "tomorrow" or "Fri 14 Nov". */
    nextAiring: (day: string) => `New episode ${day}`,
    /** An episode with no title yet. */
    episode: (number: number) => `Episode ${number}`,
    /** `day` is from `formatAirDay`, such as "tomorrow" or "Fri 14 Nov". */
    airs: (day: string) => `Out ${day}`,
    /** `date` is a short date such as "3 Nov". */
    aired: (date: string) => `Out since ${date}`,
    willDownload: 'Will download',
    missing: 'Missing',
  },
  sv: {
    play: 'Spela',
    playEpisode: (episode: string) => `Spela ${episode}`,
    resume: (position: string) => `Fortsätt från ${position}`,
    fromStart: 'Från början',
    markPlayed: 'Markera som sedd',
    markUnplayed: 'Markera som osedd',
    episodes: 'Avsnitt',
    season: (number: number) => `Säsong ${number}`,
    untitled: 'Namnlös',
    partOf: (collection: string) => `Del av ${collection}`,
    noOverview: 'Ingen beskrivning.',
    runtime: (hours: number, minutes: number) => (hours ? `${hours} h ${minutes} min` : `${minutes} min`),
    noSeasonsTitle: 'Inga säsonger ännu',
    noSeasonsMessage: 'Servern har inga avsnitt av den här serien.',
    noEpisodesTitle: 'Inga avsnitt i den här säsongen',
    addFavorite: 'Lägg till i favoriter',
    removeFavorite: 'Ta bort från favoriter',
    nextAiring: (day: string) => `Nytt avsnitt ${day}`,
    episode: (number: number) => `Avsnitt ${number}`,
    airs: (day: string) => `Släpps ${day}`,
    aired: (date: string) => `Släpptes ${date}`,
    willDownload: 'Kommer hämtas',
    missing: 'Saknas',
  },
});

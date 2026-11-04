import { defineStrings } from '../define';

/** The Seerr request screen, and the labels for request and season status shown wherever Seerr titles appear. */
export const request = defineStrings({
  en: {
    statusPending: 'Requested',
    statusProcessing: 'On its way',
    statusPartial: 'Partly',
    statusAvailable: 'Available',
    statusBlocklisted: 'Blocked',
    /** `S2E5 14 Nov`: the next episode and its air date. */
    nextEpisode: (season: number, episode: number, date: string) => `S${season}E${episode} ${date}`,
    premiere: (date: string) => `Premieres ${date}`,

    request: 'Request',
    requesting: 'Requesting…',
    requested: 'Requested',
    requestAll: 'Request all seasons',
    requestMissing: (count: number) => (count === 1 ? 'Request the missing season' : `Request ${count} missing seasons`),
    requestPicked: (seasons: number[]) => (seasons.length === 1 ? `Request season ${seasons[0]}` : `Request ${seasons.length} seasons`),
    requestMore: 'Request more seasons',
    withdraw: 'Withdraw',
    withdrawConfirm: 'Press again to withdraw',
    withdrawing: 'Withdrawing…',

    seasons: 'Seasons',
    pickHint: 'Press OK on a season to pick it',
    season: (number: number) => (number === 0 ? 'Specials' : `Season ${number}`),
    episodes: (count: number) => (count === 1 ? '1 episode' : `${count} episodes`),
    noEpisodesYet: 'No episodes yet',

    notConfiguredTitle: 'Seerr not found',
    notConfiguredMessage: 'Install the Streamyfin plugin on the server, or enter Seerr’s address in Settings.',
    openSettings: 'Open Settings',
    requestFailed: 'Couldn’t send the request',
    withdrawFailed: 'Couldn’t withdraw the request',
    notAllowed: 'Your Seerr account isn’t allowed to do this.',
  },
  sv: {
    statusPending: 'Begärd',
    statusProcessing: 'På väg',
    statusPartial: 'Delvis',
    statusAvailable: 'Finns',
    statusBlocklisted: 'Spärrad',
    nextEpisode: (season: number, episode: number, date: string) => `S${season}E${episode} ${date}`,
    premiere: (date: string) => `Premiär ${date}`,

    request: 'Begär',
    requesting: 'Begär…',
    requested: 'Begärd',
    requestAll: 'Begär alla säsonger',
    requestMissing: (count: number) => (count === 1 ? 'Begär den saknade säsongen' : `Begär ${count} saknade säsonger`),
    requestPicked: (seasons: number[]) => (seasons.length === 1 ? `Begär säsong ${seasons[0]}` : `Begär ${seasons.length} säsonger`),
    requestMore: 'Begär fler säsonger',
    withdraw: 'Dra tillbaka',
    withdrawConfirm: 'Tryck igen för att dra tillbaka',
    withdrawing: 'Drar tillbaka…',

    seasons: 'Säsonger',
    pickHint: 'Tryck OK på en säsong för att välja den',
    season: (number: number) => (number === 0 ? 'Specialavsnitt' : `Säsong ${number}`),
    episodes: (count: number) => (count === 1 ? '1 avsnitt' : `${count} avsnitt`),
    noEpisodesYet: 'Inga avsnitt än',

    notConfiguredTitle: 'Seerr hittades inte',
    notConfiguredMessage: 'Installera Streamyfin-pluginet på servern eller ange Seerrs adress i inställningarna.',
    openSettings: 'Öppna inställningar',
    requestFailed: 'Kunde inte skicka begäran',
    withdrawFailed: 'Kunde inte dra tillbaka begäran',
    notAllowed: 'Ditt Seerr-konto får inte göra det här.',
  },
});

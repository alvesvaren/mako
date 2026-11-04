import { defineStrings } from '../define';

/** Empty, error and offline states shared by every screen. */
export const states = defineStrings({
  en: {
    offlineTitle: 'No network connection',
    offlineMessage: 'Check that the TV is connected. Mako picks up again on its own once it is back.',
    offlineBadge: 'Offline',
    unreachableTitle: 'Can’t reach the server',
    unreachableMessage: (host?: string) => `${host ?? 'The server'} isn’t answering. It may be down or restarting.`,
    signedOutTitle: 'Signed out',
    signedOutMessage: 'The server no longer accepts this session. Sign in again.',
    notFoundTitle: 'Not found',
    notFoundMessage: 'It may have been removed from the server.',
    genericTitle: 'Something went wrong',
  },
  sv: {
    offlineTitle: 'Ingen nätverksanslutning',
    offlineMessage: 'Kontrollera att tv:n är ansluten. Mako fortsätter av sig själv när nätet är tillbaka.',
    offlineBadge: 'Offline',
    unreachableTitle: 'Når inte servern',
    unreachableMessage: (host?: string) => `${host ?? 'Servern'} svarar inte. Den kan vara nere eller starta om.`,
    signedOutTitle: 'Utloggad',
    signedOutMessage: 'Servern godtar inte längre den här sessionen. Logga in igen.',
    notFoundTitle: 'Hittades inte',
    notFoundMessage: 'Den kan ha tagits bort från servern.',
    genericTitle: 'Något gick fel',
  },
});

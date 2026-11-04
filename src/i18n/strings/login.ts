import { defineStrings } from '../define';

export const login = defineStrings({
  en: {
    intro: 'Enter the address of your Jellyfin server.',
    continue: 'Continue',
    connecting: 'Connecting…',
    quickConnectSteps: (server: string) =>
      `Open Jellyfin on your phone → Settings → Quick Connect and enter the code. Connecting to ${server}.`,
    waiting: 'Waiting for approval…',
    reconnecting: 'Lost contact, trying again…',
    newCode: 'New code',
    changeServer: 'Change server',
    serverNotFound: 'Found no Jellyfin server at that address.',
    quickConnectDisabled: 'Quick Connect is turned off on the server.',
  },
  sv: {
    intro: 'Ange adressen till din Jellyfin-server.',
    continue: 'Fortsätt',
    connecting: 'Ansluter…',
    quickConnectSteps: (server: string) =>
      `Öppna Jellyfin på telefonen → Inställningar → Quick Connect och ange koden. Ansluter till ${server}.`,
    waiting: 'Väntar på godkännande…',
    reconnecting: 'Tappade kontakten, försöker igen…',
    newCode: 'Ny kod',
    changeServer: 'Byt server',
    serverNotFound: 'Hittade ingen Jellyfin-server på den adressen.',
    quickConnectDisabled: 'Quick Connect är avstängt på servern.',
  },
});

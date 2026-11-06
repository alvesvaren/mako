import { defineStrings } from '../define';

export const login = defineStrings({
  en: {
    intro: 'Enter the address of your Jellyfin server.',
    continue: 'Continue',
    connecting: 'Connecting…',
    quickConnectSteps: (server: string) =>
      `Scan the QR code with your phone, or open Jellyfin → Settings → Quick Connect and enter the code. Connecting to ${server}.`,
    scanHint: 'Scan to approve on your phone',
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
      `Skanna QR-koden med telefonen, eller öppna Jellyfin → Inställningar → Quick Connect och ange koden. Ansluter till ${server}.`,
    scanHint: 'Skanna för att godkänna på telefonen',
    waiting: 'Väntar på godkännande…',
    reconnecting: 'Tappade kontakten, försöker igen…',
    newCode: 'Ny kod',
    changeServer: 'Byt server',
    serverNotFound: 'Hittade ingen Jellyfin-server på den adressen.',
    quickConnectDisabled: 'Quick Connect är avstängt på servern.',
  },
});

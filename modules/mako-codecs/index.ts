import { requireOptionalNativeModule } from 'expo';

/** What the TV can decode, pass through over HDMI and show, as `CodecsModule.kt` reads it. */
export type Capabilities = {
  /** Video decoders, by Jellyfin codec name. Only hardware ones for the codecs too heavy for software. */
  video: { codec: string; maxWidth: number; maxHeight: number; tenBit: boolean }[];
  /** Audio the TV decodes itself, by Jellyfin codec name. */
  audio: string[];
  /** Audio the connected HDMI sink (TV, receiver, soundbar) takes as a bitstream. */
  passthrough: string[];
  /** Most channels any output takes, 2 when unknown. */
  maxChannels: number;
  /** HDR formats the display shows: `DOVI`, `HDR10`, `HLG`, `HDR10Plus`. */
  hdr: string[];
  /** Whether a Dolby Vision decoder exists. */
  dolbyVision: boolean;
};

const native = requireOptionalNativeModule<{ getCapabilities(): Capabilities }>('MakoCodecs');

/** The device's capabilities, or null without the native module (tests, Expo Go, other platforms). */
export function getCapabilities(): Capabilities | null {
  try {
    return native?.getCapabilities() ?? null;
  } catch {
    return null;
  }
}

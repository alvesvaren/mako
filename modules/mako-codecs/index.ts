import { requireOptionalNativeModule } from 'expo';

/** A video decoder, as `CodecsModule.kt` reads it through Media3. */
export type VideoDecoder = {
  /** Jellyfin codec name. */
  codec: string;
  /** The decoder Media3 picks first. */
  decoder: string;
  hardware: boolean;
  maxWidth: number;
  maxHeight: number;
  tenBit: boolean;
  /** Highest level as Jellyfin reports it (H.264: 51 for 5.1, HEVC: 153 for 5.1); 0 when unknown. */
  maxLevel: number;
  /** Highest frame rate at 1080p and 2160p; 0 when the size isn't supported. */
  fps1080: number;
  fps2160: number;
};

/** What the TV can decode, pass through and show, as Media3 and the display report it. */
export type Capabilities = {
  /** Video decoders. Only hardware ones for the codecs too heavy for software. */
  video: VideoDecoder[];
  /** Dolby Vision profiles a decoder takes (4, 5, 7, 8, 9, 10). */
  dolbyVision: number[];
  /** HDR formats the display shows: `DOVI`, `HDR10`, `HLG`, `HDR10Plus`. */
  hdr: string[];
  /** Audio with a decoder, by Jellyfin codec name. */
  audio: string[];
  /** Audio the current output (HDMI sink or TV speakers) takes as a bitstream. */
  passthrough: string[];
  /** Most channels the output takes, at least 2. */
  maxChannels: number;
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

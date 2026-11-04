import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { localeTag, t } from '@/i18n';
import { formatBytes } from '@/lib/format';
import { sessionQueries, type MediaStream, type Stream, type TranscodingInfo } from '@/lib/jellyfin/playback';
import {
  codecName,
  liveDeliveryOf,
  rangeName,
  resolutionName,
  streamAt,
  subtitleRenderingOf,
  transcodeReasonsOf,
  transcodeTargetOf,
  videoStreamOf,
  type SubtitleRendering,
} from '@/lib/playback-info';
import { colors, radius, space } from '@/theme';

import { bitrateText, channelsText, languageText, line, METHOD_DETAILS, METHOD_NAMES, reasonText } from './describe';
import type { Tracks } from './hooks';
import { PanelHeading, SidePanel } from './side-panel';

/** How often the server's encoder is asked what it is doing, while the panel is open. */
const LIVE_REFRESH_MS = 5000;

const RENDERING: Record<SubtitleRendering, string> = {
  burnedIn: t.player.burnedIn,
  player: t.player.shownByPlayer,
  overlay: t.player.drawnAsText,
};

type SectionProps = { heading: string; title: string | null | undefined; detail?: string; notes?: string[]; first?: boolean; onPress: () => void };

/**
 * One block of the panel. Focusable only so the remote can scroll a long panel and keep its keys
 * here; selecting it closes the panel.
 */
function Section({ heading, title, detail, notes, first, onPress }: SectionProps) {
  const [focused, setFocused] = useState(false);
  if (!title) return null;
  return (
    <Pressable
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hasTVPreferredFocus={first}
      style={[styles.section, focused && styles.sectionFocused]}
    >
      <PanelHeading>{heading}</PanelHeading>
      <Text style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      {notes?.map((note) => (
        <Text key={note} style={styles.note}>
          {`– ${note}`}
        </Text>
      ))}
    </Pressable>
  );
}

const fps = (rate: number | null | undefined) => (rate ? `${Number(rate.toFixed(3))} fps` : undefined);
const size = (width: number | null | undefined, height: number | null | undefined) => (width && height ? `${width}×${height}` : undefined);

function videoLine(video: MediaStream) {
  return {
    title: line(video.Codec && codecName(video.Codec), resolutionName(video.Width, video.Height)),
    detail: line(
      size(video.Width, video.Height),
      video.Profile,
      rangeName(video.VideoRangeType),
      (video.BitDepth ?? 0) > 8 && `${video.BitDepth}-bit`,
      fps(video.AverageFrameRate),
      bitrateText(video.BitRate),
    ),
  };
}

/** What the server sends: live from its encoder when it says, else what the stream URL asks for. */
function deliveredLine(stream: Stream, live: TranscodingInfo | null | undefined) {
  if (live) {
    return {
      title: line(live.VideoCodec && codecName(live.VideoCodec), resolutionName(live.Width, live.Height)),
      detail: line(
        live.IsVideoDirect ? t.player.videoCopied : t.player.videoConverted,
        live.IsAudioDirect ? t.player.audioCopied : t.player.audioConverted,
        live.AudioCodec && codecName(live.AudioCodec),
        channelsText(undefined, live.AudioChannels),
        bitrateText(live.Bitrate),
        live.HardwareAccelerationType && live.HardwareAccelerationType !== 'none' && t.player.hardware(live.HardwareAccelerationType),
      ),
    };
  }
  const target = transcodeTargetOf(stream.source.TranscodingUrl);
  // A remux keeps the source's codec; otherwise the server encodes to its first choice.
  const video = stream.delivery === 'DirectStream' ? videoStreamOf(stream.source)?.Codec : target.videoCodecs[0];
  const bitrate = target.videoBitrate && target.videoBitrate + (target.audioBitrate ?? 0);
  return {
    title: video && codecName(video),
    detail: line(target.audioCodecs[0] && codecName(target.audioCodecs[0]), bitrateText(bitrate)),
  };
}

type Props = { stream: Stream; selection: Tracks['selection']; onClose: () => void };

/** What is playing and how it gets here: the method, why the server transcodes, and the streams. */
export function PlaybackInfo({ stream, selection, onClose }: Props) {
  const { source } = stream;
  const transcoding = stream.contentType === 'hls';
  const { data: live } = useQuery({ ...sessionQueries.transcoding(stream), enabled: transcoding, refetchInterval: LIVE_REFRESH_MS });
  const delivery = liveDeliveryOf(stream.delivery, live);
  const reasons = live?.TranscodeReasons?.length ? live.TranscodeReasons : transcodeReasonsOf(source.TranscodingUrl);

  const video = videoStreamOf(source);
  const audio = streamAt(source, selection?.audio ?? source.DefaultAudioStreamIndex);
  const { burnedSubtitle } = transcodeTargetOf(source.TranscodingUrl);
  const subtitle = streamAt(source, burnedSubtitle ?? selection?.subtitle);
  const delivered = transcoding ? deliveredLine(stream, live) : undefined;

  return (
    <SidePanel width={400}>
      <TVFocusGuideView style={styles.fill} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <Section
            first
            heading={t.player.playback}
            title={METHOD_NAMES[delivery]}
            detail={METHOD_DETAILS[delivery]}
            notes={delivery === 'DirectPlay' ? undefined : reasons.map(reasonText)}
            onPress={onClose}
          />
          <Section
            heading={t.player.source}
            title={source.Container?.toUpperCase()}
            detail={line(source.Size && formatBytes(source.Size, localeTag), bitrateText(source.Bitrate))}
            onPress={onClose}
          />
          {video ? <Section heading={t.player.video} {...videoLine(video)} onPress={onClose} /> : null}
          {audio ? (
            <Section
              heading={t.player.audio}
              title={languageText(audio.Language, audio.DisplayTitle ?? undefined) ?? audio.Codec ?? undefined}
              detail={line(audio.Codec && codecName(audio.Codec), channelsText(audio.ChannelLayout, audio.Channels), bitrateText(audio.BitRate))}
              onPress={onClose}
            />
          ) : null}
          <Section
            heading={t.player.subtitles}
            title={subtitle ? (languageText(subtitle.Language, subtitle.DisplayTitle ?? undefined) ?? subtitle.Codec ?? '') : t.player.off}
            detail={subtitle ? line(subtitle.Codec && codecName(subtitle.Codec), subtitle.IsForced && t.player.forced, RENDERING[subtitleRenderingOf(subtitle, burnedSubtitle)]) : undefined}
            onPress={onClose}
          />
          {delivered ? <Section heading={t.player.delivered} {...delivered} onPress={onClose} /> : null}
        </ScrollView>
      </TVFocusGuideView>
    </SidePanel>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.xl },
  section: { paddingVertical: space.sm, borderRadius: radius.md },
  sectionFocused: { backgroundColor: 'rgba(255,255,255,0.07)' },
  title: { color: colors.text, fontSize: 14, fontWeight: '600', paddingHorizontal: space.md },
  detail: { color: colors.textDim, fontSize: 11, marginTop: 2, paddingHorizontal: space.md },
  note: { color: colors.textDim, fontSize: 12, marginTop: space.xs, paddingHorizontal: space.md },
});

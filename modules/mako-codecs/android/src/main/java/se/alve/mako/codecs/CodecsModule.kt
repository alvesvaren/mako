package se.alve.mako.codecs

import android.content.Context
import android.hardware.display.DisplayManager
import android.media.MediaCodecInfo.CodecProfileLevel as Level
import android.os.Build
import android.view.Display
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.AudioCapabilities
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * A video codec as Jellyfin names it. [hardwareOnly] codecs are too heavy for software decoding at the
 * sizes they come in. [levels] maps MediaCodec level constants to Jellyfin's `VideoLevel` numbers.
 */
private class VideoCodec(
  val mime: String,
  val name: String,
  val tenBitProfiles: Set<Int> = emptySet(),
  val levels: Map<Int, Int> = emptyMap(),
  val hardwareOnly: Boolean = false,
)

/** H.264 levels as ffprobe reports them: level × 10. */
private val AVC_LEVELS = mapOf(
  Level.AVCLevel1 to 10, Level.AVCLevel11 to 11, Level.AVCLevel12 to 12, Level.AVCLevel13 to 13,
  Level.AVCLevel2 to 20, Level.AVCLevel21 to 21, Level.AVCLevel22 to 22,
  Level.AVCLevel3 to 30, Level.AVCLevel31 to 31, Level.AVCLevel32 to 32,
  Level.AVCLevel4 to 40, Level.AVCLevel41 to 41, Level.AVCLevel42 to 42,
  Level.AVCLevel5 to 50, Level.AVCLevel51 to 51, Level.AVCLevel52 to 52,
  Level.AVCLevel6 to 60, Level.AVCLevel61 to 61, Level.AVCLevel62 to 62,
)

/** HEVC levels as ffprobe reports them: level × 30, either tier. */
private val HEVC_LEVELS = listOf(
  Level.HEVCMainTierLevel1 to 30, Level.HEVCHighTierLevel1 to 30,
  Level.HEVCMainTierLevel2 to 60, Level.HEVCHighTierLevel2 to 60,
  Level.HEVCMainTierLevel21 to 63, Level.HEVCHighTierLevel21 to 63,
  Level.HEVCMainTierLevel3 to 90, Level.HEVCHighTierLevel3 to 90,
  Level.HEVCMainTierLevel31 to 93, Level.HEVCHighTierLevel31 to 93,
  Level.HEVCMainTierLevel4 to 120, Level.HEVCHighTierLevel4 to 120,
  Level.HEVCMainTierLevel41 to 123, Level.HEVCHighTierLevel41 to 123,
  Level.HEVCMainTierLevel5 to 150, Level.HEVCHighTierLevel5 to 150,
  Level.HEVCMainTierLevel51 to 153, Level.HEVCHighTierLevel51 to 153,
  Level.HEVCMainTierLevel52 to 156, Level.HEVCHighTierLevel52 to 156,
  Level.HEVCMainTierLevel6 to 180, Level.HEVCHighTierLevel6 to 180,
  Level.HEVCMainTierLevel61 to 183, Level.HEVCHighTierLevel61 to 183,
  Level.HEVCMainTierLevel62 to 186, Level.HEVCHighTierLevel62 to 186,
).toMap()

private val VIDEO = listOf(
  VideoCodec(MimeTypes.VIDEO_H264, "h264", setOf(Level.AVCProfileHigh10), AVC_LEVELS),
  VideoCodec(
    MimeTypes.VIDEO_H265, "hevc",
    setOf(Level.HEVCProfileMain10, Level.HEVCProfileMain10HDR10, Level.HEVCProfileMain10HDR10Plus),
    HEVC_LEVELS, hardwareOnly = true,
  ),
  VideoCodec(
    MimeTypes.VIDEO_VP9, "vp9",
    setOf(Level.VP9Profile2, Level.VP9Profile3, Level.VP9Profile2HDR, Level.VP9Profile3HDR, Level.VP9Profile2HDR10Plus, Level.VP9Profile3HDR10Plus),
    hardwareOnly = true,
  ),
  VideoCodec(
    MimeTypes.VIDEO_AV1, "av1",
    setOf(Level.AV1ProfileMain10, Level.AV1ProfileMain10HDR10, Level.AV1ProfileMain10HDR10Plus),
    hardwareOnly = true,
  ),
  VideoCodec(MimeTypes.VIDEO_MP4V, "mpeg4"),
  VideoCodec(MimeTypes.VIDEO_MPEG2, "mpeg2video"),
)

/** Dolby Vision decoder profiles by their profile number. */
private val DOLBY_VISION_PROFILES = mapOf(
  Level.DolbyVisionProfileDvheDtr to 4,
  Level.DolbyVisionProfileDvheStn to 5,
  Level.DolbyVisionProfileDvheDtb to 7,
  Level.DolbyVisionProfileDvheSt to 8,
  Level.DolbyVisionProfileDvavSe to 9,
  Level.DolbyVisionProfileDvav110 to 10,
)

private val AUDIO = mapOf(
  MimeTypes.AUDIO_AAC to "aac",
  MimeTypes.AUDIO_MPEG to "mp3",
  MimeTypes.AUDIO_AC3 to "ac3",
  MimeTypes.AUDIO_E_AC3 to "eac3",
  MimeTypes.AUDIO_DTS to "dts",
  MimeTypes.AUDIO_TRUEHD to "truehd",
  MimeTypes.AUDIO_FLAC to "flac",
  MimeTypes.AUDIO_OPUS to "opus",
  MimeTypes.AUDIO_VORBIS to "vorbis",
  MimeTypes.AUDIO_ALAC to "alac",
)

/** Bitstreams the audio output may take untouched, with a channel count typical for each. */
private val PASSTHROUGH = listOf(
  Triple(MimeTypes.AUDIO_AC3, "ac3", 6),
  Triple(MimeTypes.AUDIO_E_AC3, "eac3", 6),
  Triple(MimeTypes.AUDIO_E_AC3_JOC, "eac3", 6),
  Triple(MimeTypes.AUDIO_DTS, "dts", 6),
  Triple(MimeTypes.AUDIO_TRUEHD, "truehd", 8),
)

private val HDR_TYPES = mapOf(
  Display.HdrCapabilities.HDR_TYPE_DOLBY_VISION to "DOVI",
  Display.HdrCapabilities.HDR_TYPE_HDR10 to "HDR10",
  Display.HdrCapabilities.HDR_TYPE_HLG to "HLG",
  Display.HdrCapabilities.HDR_TYPE_HDR10_PLUS to "HDR10Plus",
)

@OptIn(UnstableApi::class)
private fun decoders(mime: String): List<MediaCodecInfo> =
  runCatching { MediaCodecUtil.getDecoderInfos(mime, false, false) }.getOrDefault(emptyList())

/** Frame rates video comes in; a decoder's estimate is rounded up to the next one. */
private val STANDARD_RATES = listOf(24, 25, 30, 50, 60, 120, 240)

/**
 * Highest frame rate at that size across the decoders, 0 when none takes the size. The platform's
 * figure is an estimate (28 fps for a decoder that plays 1080i30), so it's rounded up to a standard rate.
 */
@OptIn(UnstableApi::class)
private fun maxFrameRate(infos: List<MediaCodecInfo>, width: Int, height: Int): Int {
  // Media3's size check leans permissive for some decoders, so the platform's has to agree too.
  val rate = infos.maxOfOrNull { info ->
    val sizeSupported = info.capabilities?.videoCapabilities?.isSizeSupported(width, height) == true
    if (!sizeSupported || !info.isVideoSizeAndRateSupportedV21(width, height, 1.0)) 0f else info.getMaxSupportedFrameRate(width, height)
  } ?: 0f
  if (rate <= 0f || !rate.isFinite()) return 0
  return STANDARD_RATES.firstOrNull { it >= rate - 0.5f } ?: Math.round(rate)
}

class CodecsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  @OptIn(UnstableApi::class)
  private fun video() = VIDEO.mapNotNull { codec ->
    // Media3's own decoder list (minus known-broken ones); on Android 9 and older it tells software
    // decoders apart by name, since the platform flag only exists from Android 10.
    val infos = decoders(codec.mime).filter { !(codec.hardwareOnly && it.softwareOnly) && it.capabilities?.videoCapabilities != null }
    if (infos.isEmpty()) return@mapNotNull null
    val sizes = infos.map { it.capabilities!!.videoCapabilities!! }
    val profileLevels = infos.flatMap { it.profileLevels.toList() }
    mapOf(
      "codec" to codec.name,
      "decoder" to infos.first().name,
      "hardware" to infos.any { !it.softwareOnly },
      "maxWidth" to sizes.maxOf { it.supportedWidths.upper },
      "maxHeight" to sizes.maxOf { it.supportedHeights.upper },
      "tenBit" to profileLevels.any { it.profile in codec.tenBitProfiles },
      "maxLevel" to (profileLevels.mapNotNull { codec.levels[it.level] }.maxOrNull() ?: 0),
      "fps1080" to maxFrameRate(infos, 1920, 1080),
      "fps2160" to maxFrameRate(infos, 3840, 2160),
    )
  }

  @OptIn(UnstableApi::class)
  private fun dolbyVisionProfiles() = decoders(MimeTypes.VIDEO_DOLBY_VISION)
    .flatMap { info -> info.profileLevels.mapNotNull { DOLBY_VISION_PROFILES[it.profile] } }
    .distinct()
    .sorted()

  @OptIn(UnstableApi::class)
  private fun audio(): Map<String, Any> {
    val decoded = AUDIO.filterKeys { decoders(it).isNotEmpty() }.values.distinct().sorted()
    // What Media3's audio sink would send as a bitstream on the current route: HDMI sinks, TV speakers
    // with a DSP, and the surround settings of Fire TV and Xiaomi devices.
    val attributes = AudioAttributes.DEFAULT
    val capabilities = AudioCapabilities.getCapabilities(context, attributes, null)
    val passthrough = PASSTHROUGH.filter { (mime, _, channels) ->
      val format = Format.Builder().setSampleMimeType(mime).setChannelCount(channels).setSampleRate(48_000).build()
      capabilities.isPassthroughPlaybackSupported(format, attributes)
    }.map { it.second }.distinct().sorted()
    return mapOf("audio" to decoded, "passthrough" to passthrough, "maxChannels" to maxOf(2, capabilities.maxChannelCount))
  }

  /**
   * HDR formats the display (or, from a box, the TV behind it) shows. From Android 14 they are per
   * display mode; the system switches modes to match content, so any mode counts.
   */
  @Suppress("DEPRECATION")
  private fun hdr(): List<String> {
    val display = (context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY) ?: return emptyList()
    val perMode = if (Build.VERSION.SDK_INT >= 34) display.supportedModes.flatMap { it.supportedHdrTypes.toList() } else emptyList()
    val types = perMode.ifEmpty { display.hdrCapabilities?.supportedHdrTypes?.toList().orEmpty() }
    return types.mapNotNull { HDR_TYPES[it] }.distinct()
  }

  override fun definition() = ModuleDefinition {
    Name("MakoCodecs")

    Function("getCapabilities") {
      mapOf("video" to video(), "dolbyVision" to dolbyVisionProfiles(), "hdr" to hdr()) + audio()
    }
  }
}

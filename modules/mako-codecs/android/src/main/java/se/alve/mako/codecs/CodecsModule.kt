package se.alve.mako.codecs

import android.content.Context
import android.hardware.display.DisplayManager
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.MediaCodecInfo.CodecProfileLevel
import android.media.MediaCodecList
import android.os.Build
import android.view.Display
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Android MIME types by Jellyfin codec name. */
private val VIDEO = mapOf(
  "video/avc" to "h264",
  "video/hevc" to "hevc",
  "video/x-vnd.on2.vp9" to "vp9",
  "video/av01" to "av1",
  "video/mp4v-es" to "mpeg4",
  "video/mpeg2" to "mpeg2video",
)

/** Too heavy to decode in software at the sizes they come in; only hardware decoders count. */
private val HARDWARE_ONLY = setOf("hevc", "vp9", "av1")

private val AUDIO = mapOf(
  "audio/mp4a-latm" to "aac",
  "audio/mpeg" to "mp3",
  "audio/ac3" to "ac3",
  "audio/eac3" to "eac3",
  "audio/eac3-joc" to "eac3",
  "audio/vnd.dts" to "dts",
  "audio/vnd.dts.hd" to "dts",
  "audio/true-hd" to "truehd",
  "audio/flac" to "flac",
  "audio/opus" to "opus",
  "audio/vorbis" to "vorbis",
  "audio/alac" to "alac",
)

private val TEN_BIT = setOf(
  "video/hevc" to CodecProfileLevel.HEVCProfileMain10,
  "video/hevc" to CodecProfileLevel.HEVCProfileMain10HDR10,
  "video/x-vnd.on2.vp9" to CodecProfileLevel.VP9Profile2,
  "video/x-vnd.on2.vp9" to CodecProfileLevel.VP9Profile2HDR,
  "video/av01" to 0x2, // AV1ProfileMain10, API 29
)

private val HDMI = setOf(
  AudioDeviceInfo.TYPE_HDMI,
  AudioDeviceInfo.TYPE_HDMI_ARC,
  29, // TYPE_HDMI_EARC, API 31
)

private val ENCODINGS = mapOf(
  AudioFormat.ENCODING_AC3 to "ac3",
  AudioFormat.ENCODING_E_AC3 to "eac3",
  18 to "eac3", // ENCODING_E_AC3_JOC
  AudioFormat.ENCODING_DTS to "dts",
  AudioFormat.ENCODING_DTS_HD to "dts",
  14 to "truehd", // ENCODING_DOLBY_TRUEHD
)

class CodecsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("MakoCodecs")

    Function("getCapabilities") {
      val video = mutableMapOf<String, MutableMap<String, Any>>()
      val audio = sortedSetOf<String>()
      var dolbyVision = false

      for (info in MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos) {
        if (info.isEncoder) continue
        val hardware = Build.VERSION.SDK_INT < 29 || info.isHardwareAccelerated
        for (mime in info.supportedTypes) {
          val type = mime.lowercase()
          if (type == "video/dolby-vision") dolbyVision = true
          AUDIO[type]?.let { audio.add(it) }
          val codec = VIDEO[type] ?: continue
          if (codec in HARDWARE_ONLY && !hardware) continue
          val caps = runCatching { info.getCapabilitiesForType(mime) }.getOrNull() ?: continue
          val sizes = caps.videoCapabilities ?: continue
          val tenBit = caps.profileLevels.any { (type to it.profile) in TEN_BIT }
          val entry = video.getOrPut(codec) { mutableMapOf("codec" to codec, "maxWidth" to 0, "maxHeight" to 0, "tenBit" to false) }
          entry["maxWidth"] = maxOf(entry["maxWidth"] as Int, sizes.supportedWidths.upper)
          entry["maxHeight"] = maxOf(entry["maxHeight"] as Int, sizes.supportedHeights.upper)
          entry["tenBit"] = (entry["tenBit"] as Boolean) || tenBit
        }
      }

      val passthrough = sortedSetOf<String>()
      var maxChannels = 2
      val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      for (device in audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
        device.channelCounts.maxOrNull()?.let { maxChannels = maxOf(maxChannels, it) }
        if (device.type !in HDMI) continue
        device.encodings.forEach { encoding -> ENCODINGS[encoding]?.let { passthrough.add(it) } }
      }

      val display = (context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY)
      @Suppress("DEPRECATION")
      val hdr = display?.hdrCapabilities?.supportedHdrTypes?.toList()?.mapNotNull {
        when (it) {
          Display.HdrCapabilities.HDR_TYPE_DOLBY_VISION -> "DOVI"
          Display.HdrCapabilities.HDR_TYPE_HDR10 -> "HDR10"
          Display.HdrCapabilities.HDR_TYPE_HLG -> "HLG"
          Display.HdrCapabilities.HDR_TYPE_HDR10_PLUS -> "HDR10Plus"
          else -> null
        }
      }.orEmpty()

      mapOf(
        "video" to video.values.toList(),
        "audio" to audio.toList(),
        "passthrough" to passthrough.toList(),
        "maxChannels" to maxChannels,
        "hdr" to hdr.distinct(),
        "dolbyVision" to dolbyVision,
      )
    }
  }
}

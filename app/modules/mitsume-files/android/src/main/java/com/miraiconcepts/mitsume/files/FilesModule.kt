package com.miraiconcepts.mitsume.files

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Log
import androidx.core.content.IntentCompat
import androidx.core.net.toFile
import androidx.core.net.toUri
import androidx.exifinterface.media.ExifInterface
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

/** Every tag that says where a photo was taken. */
private val LOCATION = listOf(
  ExifInterface.TAG_GPS_VERSION_ID,
  ExifInterface.TAG_GPS_LATITUDE,
  ExifInterface.TAG_GPS_LATITUDE_REF,
  ExifInterface.TAG_GPS_LONGITUDE,
  ExifInterface.TAG_GPS_LONGITUDE_REF,
  ExifInterface.TAG_GPS_ALTITUDE,
  ExifInterface.TAG_GPS_ALTITUDE_REF,
  ExifInterface.TAG_GPS_TIMESTAMP,
  ExifInterface.TAG_GPS_DATESTAMP,
  ExifInterface.TAG_GPS_SATELLITES,
  ExifInterface.TAG_GPS_STATUS,
  ExifInterface.TAG_GPS_MEASURE_MODE,
  ExifInterface.TAG_GPS_DOP,
  ExifInterface.TAG_GPS_SPEED,
  ExifInterface.TAG_GPS_SPEED_REF,
  ExifInterface.TAG_GPS_TRACK,
  ExifInterface.TAG_GPS_TRACK_REF,
  ExifInterface.TAG_GPS_IMG_DIRECTION,
  ExifInterface.TAG_GPS_IMG_DIRECTION_REF,
  ExifInterface.TAG_GPS_MAP_DATUM,
  ExifInterface.TAG_GPS_DEST_LATITUDE,
  ExifInterface.TAG_GPS_DEST_LATITUDE_REF,
  ExifInterface.TAG_GPS_DEST_LONGITUDE,
  ExifInterface.TAG_GPS_DEST_LONGITUDE_REF,
  ExifInterface.TAG_GPS_DEST_BEARING,
  ExifInterface.TAG_GPS_DEST_BEARING_REF,
  ExifInterface.TAG_GPS_DEST_DISTANCE,
  ExifInterface.TAG_GPS_DEST_DISTANCE_REF,
  ExifInterface.TAG_GPS_PROCESSING_METHOD,
  ExifInterface.TAG_GPS_AREA_INFORMATION,
  ExifInterface.TAG_GPS_DIFFERENTIAL,
  ExifInterface.TAG_GPS_H_POSITIONING_ERROR,
)

/**
 * Files between mitsume and other apps, as files: what the Expo libraries
 * only do by way of a bitmap, or not at all.
 */
class FilesModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** What another app shared, until it is asked for. */
  private var shared: Intent? = null

  override fun definition() = ModuleDefinition {
    Name("MitsumeFiles")

    Events("onShared")

    OnCreate {
      // Opened by sharing to it. Not when it comes back from the recent apps.
      val intent = appContext.currentActivity?.intent ?: return@OnCreate
      if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) take(intent)
    }

    OnNewIntent { intent -> if (take(intent)) sendEvent("onShared") }

    /** Copies what was shared into the app, as it goes with the other app's leave. */
    AsyncFunction("takeShared") {
      val intent = shared ?: appContext.currentActivity?.intent?.takeIf {
        it.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0 && take(it)
      }
      shared = null
      val uris = intent?.let(::sharedUris) ?: emptyList()
      // Once: the activity keeps the intent it was opened with.
      intent?.action = Intent.ACTION_MAIN
      val files = uris.mapIndexedNotNull { i, uri -> copyIn(uri, i) }
      mapOf("files" to files, "unreadable" to uris.size - files.size)
    }

    AsyncFunction("copyFile") { uri: String, mimeType: String, name: String ->
      val clip = ClipData(ClipDescription(name, arrayOf(mimeType)), ClipData.Item(uri.toUri()))
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      clipboard.setPrimaryClip(clip)
    }

    AsyncFunction("shareFile") { uri: String, mimeType: String, name: String ->
      val send = Intent(Intent.ACTION_SEND).apply {
        type = mimeType
        putExtra(Intent.EXTRA_STREAM, uri.toUri())
        // The picture above the list of apps, and leave to read it.
        clipData = ClipData.newRawUri(name, uri.toUri())
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      activity.startActivity(Intent.createChooser(send, null))
    }

    /** Takes out of this file where it was taken; the picture stays as it is. */
    AsyncFunction("removeLocation") { uri: String ->
      val exif = ExifInterface(uri.toUri().toFile())
      val xmp = exif.getAttribute(ExifInterface.TAG_XMP)
      val inXmp = xmp?.contains("GPS") == true
      if (LOCATION.none { exif.hasAttribute(it) } && !inXmp) return@AsyncFunction
      LOCATION.forEach { exif.setAttribute(it, null) }
      if (inXmp) exif.setAttribute(ExifInterface.TAG_XMP, null)
      exif.saveAttributes()
    }

    /** Puts a photo in the phone's gallery. */
    AsyncFunction("saveToGallery") { uri: String, mimeType: String, name: String ->
      val resolver = context.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name)
        put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/mitsume")
          put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
      }
      val into = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
        ?: throw IOException("the gallery takes no new photo")
      try {
        val out = resolver.openOutputStream(into) ?: throw IOException("can't write to the gallery")
        out.use { uri.toUri().toFile().inputStream().use { from -> from.copyTo(it) } }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          resolver.update(into, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        }
      } catch (error: Exception) {
        resolver.delete(into, null, null)
        throw error
      }
    }
  }

  private fun take(intent: Intent): Boolean {
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return false
    shared = intent
    return true
  }

  private fun sharedUris(intent: Intent): List<Uri> =
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java) ?: emptyList()
    } else {
      listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
    }

  private fun copyIn(uri: Uri, index: Int): Map<String, Any?>? {
    // Another app could otherwise name a file of mitsume's own.
    if (uri.scheme != "content") return null
    val resolver = context.contentResolver
    return try {
      val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
      val folder = File(context.cacheDir, "shared-in").apply { mkdirs() }
      val file = File(folder, "${System.currentTimeMillis()}-$index")
      val from = resolver.openInputStream(uri) ?: return null
      from.use { file.outputStream().use { out -> it.copyTo(out) } }
      mapOf(
        "uri" to file.toUri().toString(),
        "name" to (name ?: "File"),
        "mimeType" to resolver.getType(uri),
      )
    } catch (error: Exception) {
      Log.w("MitsumeFiles", "can't read what was shared", error)
      null
    }
  }
}

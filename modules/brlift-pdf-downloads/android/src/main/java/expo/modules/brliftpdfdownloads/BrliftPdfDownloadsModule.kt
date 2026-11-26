package expo.modules.brliftpdfdownloads

import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

class BrliftPdfDownloadsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BrliftPdfDownloads")

    Function("isAvailable") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    }

    AsyncFunction("savePdfAsync") { sourceUri: String, fileName: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        throw UnsupportedOperationException("O download direto requer Android 10 ou mais recente.")
      }
      val context = checkNotNull(appContext.reactContext)
      val uri = Uri.parse(sourceUri)
      require(uri.scheme == "file")
      val source = File(requireNotNull(uri.path)).canonicalFile
      val documentRoot = File(appContext.persistentFilesDirectory, "brlift-documents").canonicalFile
      require(source.startsWith(documentRoot) && source.isFile && source.length() > 0)
      require(fileName.endsWith(".pdf", ignoreCase = true) && fileName.length <= 200)
      require(fileName.none { it == '/' || it == '\\' || it.isISOControl() })

      val resolver = context.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
        put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }
      val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
      val target = resolver.insert(collection, values)
        ?: throw IOException("Não foi possível criar o PDF em Downloads.")

      try {
        val stream = resolver.openOutputStream(target, "w")
          ?: throw IOException("Não foi possível abrir o arquivo em Downloads.")
        stream.use { destination -> source.inputStream().use { it.copyTo(destination) } }
        val ready = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
        if (resolver.update(target, ready, null, null) != 1) {
          throw IOException("Não foi possível concluir o download.")
        }
      } catch (error: Exception) {
        // Do not leave an incomplete document visible or pending in Downloads.
        runCatching { resolver.delete(target, null, null) }
        throw error
      }
      Unit
    }
  }
}

package expo.modules.brliftapkupdate

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class UpdateFileProvider : FileProvider()

private class InvalidUpdate : CodedException("Este arquivo não é uma atualização válida do BR LIFT.")
private class InstallerUnavailable : CodedException("O instalador do Android não está disponível.")

@Suppress("DEPRECATION")
class BrliftApkUpdateModule : Module() {
  @Volatile private var verifiedMinimumBuild: Int? = null

  override fun definition() = ModuleDefinition {
    Name("BrliftApkUpdate")

    AsyncFunction("validateApkAsync") { minimumBuild: Int ->
      verifiedMinimumBuild = null
      val context = checkNotNull(appContext.reactContext)
      val apk = updateFile(context, minimumBuild)
      val pm = context.packageManager
      val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
        PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
      val archive = if (apk.isFile && apk.length() > 0) pm.getPackageArchiveInfo(apk.path, flags) else null
      val installed = pm.getPackageInfo(context.packageName, flags)
      val currentSigners = signers(installed)
      if (archive == null || archive.packageName != installed.packageName ||
        !canInstallApkBuild(
          archiveBuild = PackageInfoCompat.getLongVersionCode(archive),
          installedBuild = PackageInfoCompat.getLongVersionCode(installed),
          minimumBuild = minimumBuild,
        ) ||
        currentSigners.isEmpty() || signers(archive) != currentSigners) {
        throw InvalidUpdate()
      }
      verifiedMinimumBuild = minimumBuild
    }

    AsyncFunction("openInstallerAsync") { minimumBuild: Int ->
      val activity = appContext.throwingActivity
      val pm = activity.packageManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
        return@AsyncFunction "permission"
      }
      val apk = updateFile(activity, minimumBuild)
      if (verifiedMinimumBuild != minimumBuild || !apk.isFile) throw InvalidUpdate()
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.brlift.apkupdate", apk)
      // Use the OS install action, not a generic file viewer or chooser.
      val intent = Intent(Intent.ACTION_INSTALL_PACKAGE, uri).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        clipData = ClipData.newRawUri("BR LIFT", uri)
      }
      val installer = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY or PackageManager.MATCH_SYSTEM_ONLY)
        .firstOrNull { it.activityInfo.exported }?.activityInfo ?: throw InstallerUnavailable()
      activity.startActivity(intent.setClassName(installer.packageName, installer.name))
      "opened"
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openInstallSettingsAsync") {
      val activity = appContext.throwingActivity
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", activity.packageName, null)))
      }
      Unit
    }.runOnQueue(Queues.MAIN)
  }

  private fun updateFile(context: Context, build: Int): File {
    if (build !in 1..MAX_APK_BUILD) throw InvalidUpdate()
    // The cache filename is keyed by the requested floor, not the APK's version.
    return File(context.cacheDir, "brlift-apk-update/build-$build.apk")
  }

  private fun signers(info: PackageInfo): Set<Signature> {
    return (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
      info.signingInfo?.apkContentsSigners else info.signatures)?.toSet().orEmpty()
  }
}

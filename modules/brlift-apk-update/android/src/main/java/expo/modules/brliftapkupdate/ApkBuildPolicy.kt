package expo.modules.brliftapkupdate

internal const val MAX_APK_BUILD = 2_100_000_000

internal fun canInstallApkBuild(archiveBuild: Long, installedBuild: Long, minimumBuild: Int): Boolean =
  minimumBuild in 1..MAX_APK_BUILD &&
    archiveBuild in minimumBuild.toLong()..MAX_APK_BUILD.toLong() &&
    archiveBuild > installedBuild

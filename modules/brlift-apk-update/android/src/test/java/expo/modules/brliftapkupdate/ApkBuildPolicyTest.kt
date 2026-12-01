package expo.modules.brliftapkupdate

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ApkBuildPolicyTest {
  @Test fun acceptsTheRequestedBuildOrANewerOne() {
    assertTrue(canInstallApkBuild(archiveBuild = 8, installedBuild = 7, minimumBuild = 8))
    assertTrue(canInstallApkBuild(archiveBuild = 9, installedBuild = 7, minimumBuild = 8))
  }

  @Test fun rejectsAnArchiveBelowTheRequestedBuildEvenIfNewerThanInstalled() {
    assertFalse(canInstallApkBuild(archiveBuild = 8, installedBuild = 7, minimumBuild = 9))
  }

  @Test fun rejectsReinstallingOrDowngradingTheInstalledBuild() {
    assertFalse(canInstallApkBuild(archiveBuild = 9, installedBuild = 9, minimumBuild = 8))
    assertFalse(canInstallApkBuild(archiveBuild = 8, installedBuild = 9, minimumBuild = 8))
  }

  @Test fun rejectsBuildsOutsideTheSupportedRange() {
    assertFalse(canInstallApkBuild(archiveBuild = 8, installedBuild = 7, minimumBuild = 0))
    assertFalse(canInstallApkBuild(archiveBuild = MAX_APK_BUILD.toLong() + 1, installedBuild = 7, minimumBuild = 8))
  }
}

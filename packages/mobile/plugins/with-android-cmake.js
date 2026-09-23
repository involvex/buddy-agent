const {withDangerousMod, createRunOncePlugin} = require('@expo/config-plugins')
const fs = require('fs')
const path = require('path')

const HOOK = '// buddy-cmake-subprojects'

/**
 * Force a modern CMake (ships Ninja ≥ 1.12) on all Android subprojects so
 * Windows long-path native builds don't loop on "build.ninja still dirty".
 *
 * Uses pluginManager.withPlugin so we never call afterEvaluate on a project
 * that Gradle has already evaluated (which fails on Gradle 9+).
 */
function withAndroidCmake(config, {cmakeVersion = '3.31.6'} = {}) {
	return withDangerousMod(config, [
		'android',
		async cfg => {
			const rootGradle = path.join(
				cfg.modRequest.platformProjectRoot,
				'build.gradle',
			)
			if (!fs.existsSync(rootGradle)) return cfg

			let contents = fs.readFileSync(rootGradle, 'utf8')
			const blockStart = contents.indexOf(HOOK)
			if (blockStart !== -1) {
				contents = contents.slice(0, blockStart).trimEnd() + '\n'
			}

			contents += `
${HOOK}
subprojects { sub ->
  def applyCmakeVersion = {
    def androidExt = sub.extensions.findByName("android")
    if (androidExt == null) return
    try {
      androidExt.externalNativeBuild.cmake.version = "${cmakeVersion}"
    } catch (Throwable ignored) {
      // Module has no cmake block — fine.
    }
  }
  sub.pluginManager.withPlugin("com.android.library") { applyCmakeVersion() }
  sub.pluginManager.withPlugin("com.android.application") { applyCmakeVersion() }
}
`
			fs.writeFileSync(rootGradle, contents)
			return cfg
		},
	])
}

module.exports = createRunOncePlugin(
	withAndroidCmake,
	'with-android-cmake',
	'1.1.0',
)

/**
 * Keep optional native modules out of default Android/iOS linking.
 * llama.rn is huge and blows Windows CMake path limits in this monorepo.
 * Install + remove the block below when you want a native on-device build.
 */
module.exports = {
	dependencies: {
		'llama.rn': {
			platforms: {
				android: null,
				ios: null,
			},
		},
	},
}

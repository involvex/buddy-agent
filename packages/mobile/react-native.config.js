/**
 * llama.rn is linked for on-device GGUF inference.
 * On Windows, if CMake path limits fail, temporarily exclude it again:
 *
 *   dependencies: { 'llama.rn': { platforms: { android: null, ios: null } } }
 */
module.exports = {
	dependencies: {},
}

module.exports = function (api) {
	api.cache(true)
	return {
		// resolve() so Babel (loaded from Bun's nested .bun tree) finds the preset
		presets: [require.resolve('babel-preset-expo')],
	}
}

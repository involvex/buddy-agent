import {saveTheme} from '../../theme-config.js'
import {getAvailableThemeNames, type ThemeName} from '../../themes.js'
import type {CliCommand, CliCommandContext} from '../types.js'

function formatThemeList(currentTheme: ThemeName): string {
	const themes = getAvailableThemeNames()
	const current = currentTheme
	return themes.map(t => (t === current ? `● ${t}` : `○ ${t}`)).join('\n')
}

export const themeCommand: CliCommand = {
	name: 'theme',
	aliases: ['t'],
	description: 'Change or view CLI theme',
	usage: '/theme [name]',
	scope: 'local',
	execute: (context: CliCommandContext) => {
		const args = context.args.trim().toLowerCase()
		const currentTheme = context.themeName
		const available = getAvailableThemeNames()

		if (!args) {
			return {
				type: 'send',
				text: `Current theme: ${currentTheme}\n\nAvailable themes:\n${formatThemeList(currentTheme)}\n\nUsage: /theme <name> (e.g., /theme monokai)`,
			}
		}

		const matchedTheme = available.find(
			t => t.toLowerCase() === args || t.toLowerCase().startsWith(args),
		)

		if (!matchedTheme) {
			return {
				type: 'send',
				text: `Unknown theme: ${args}\n\nAvailable themes: ${available.join(', ')}`,
			}
		}

		saveTheme(matchedTheme)
		context.setTheme(matchedTheme)

		return {
			type: 'send',
			text: `Theme changed to: ${matchedTheme}`,
		}
	},
}

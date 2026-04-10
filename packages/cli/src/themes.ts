export interface Theme {
	name: string
	background: string
	foreground: string
	border: string
	accent: string
	userText: string
	buddyText: string
	statusConnected: string
	statusConnecting: string
	statusError: string
	hudBackground: string
	hudBorder: string
	hudText: string
	hudGood: string
	hudWarning: string
	hudDanger: string
}

export const themes: Record<string, Theme> = {
	dark: {
		name: 'dark',
		background: '',
		foreground: '',
		border: 'cyan',
		accent: 'cyan',
		userText: 'blue',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'yellow',
		statusError: 'red',
		hudBackground: '',
		hudBorder: 'gray',
		hudText: 'white',
		hudGood: 'green',
		hudWarning: 'yellow',
		hudDanger: 'red',
	},
	light: {
		name: 'light',
		background: 'white',
		foreground: 'black',
		border: 'white',
		accent: 'blue',
		userText: 'blue',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'yellow',
		statusError: 'red',
		hudBackground: 'white',
		hudBorder: 'white',
		hudText: 'black',
		hudGood: 'green',
		hudWarning: 'yellow',
		hudDanger: 'red',
	},
	solarized: {
		name: 'solarized',
		background: '',
		foreground: '',
		border: 'yellow',
		accent: 'yellow',
		userText: 'blue',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'yellow',
		statusError: 'red',
		hudBackground: '',
		hudBorder: 'yellow',
		hudText: 'white',
		hudGood: 'green',
		hudWarning: 'yellow',
		hudDanger: 'red',
	},
	monokai: {
		name: 'monokai',
		background: '',
		foreground: '',
		border: 'magenta',
		accent: 'magenta',
		userText: 'cyan',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'yellow',
		statusError: 'red',
		hudBackground: '',
		hudBorder: 'magenta',
		hudText: 'white',
		hudGood: 'green',
		hudWarning: 'yellow',
		hudDanger: 'red',
	},
	github: {
		name: 'github',
		background: '',
		foreground: '',
		border: 'white',
		accent: 'white',
		userText: 'blue',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'yellow',
		statusError: 'red',
		hudBackground: '',
		hudBorder: 'white',
		hudText: 'white',
		hudGood: 'green',
		hudWarning: 'yellow',
		hudDanger: 'red',
	},
	hacker: {
		name: 'hacker',
		background: '',
		foreground: 'green',
		border: 'green',
		accent: 'green',
		userText: 'green',
		buddyText: 'green',
		statusConnected: 'green',
		statusConnecting: 'green',
		statusError: 'green',
		hudBackground: '',
		hudBorder: 'green',
		hudText: 'green',
		hudGood: 'green',
		hudWarning: 'green',
		hudDanger: 'green',
	},
}

export type ThemeName = keyof typeof themes

export function getTheme(name: ThemeName): Theme {
	const theme = themes[name]
	return theme ?? (themes.dark!)
}

export function getAvailableThemeNames(): ThemeName[] {
	return Object.keys(themes)
}

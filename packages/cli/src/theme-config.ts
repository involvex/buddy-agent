import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'fs'
import {homedir} from 'os'
import {join} from 'path'
import type {ThemeName} from './themes.js'

const CONFIG_DIR = join(homedir(), '.buddy-agent')
const THEME_FILE = join(CONFIG_DIR, 'theme.json')

interface ThemeConfig {
	theme: ThemeName
}

function ensureConfigDir(): void {
	if (!existsSync(CONFIG_DIR)) {
		mkdirSync(CONFIG_DIR, {recursive: true})
	}
}

export function loadTheme(): ThemeName {
	try {
		ensureConfigDir()
		if (!existsSync(THEME_FILE)) {
			return 'dark'
		}
		const content = readFileSync(THEME_FILE, 'utf-8')
		const parsed: unknown = JSON.parse(content)
		if (
			parsed !== null &&
			typeof parsed === 'object' &&
			'theme' in parsed &&
			typeof (parsed as Record<string, unknown>).theme === 'string'
		) {
			return (parsed as Record<string, unknown>).theme as ThemeName
		}
		return 'dark'
	} catch {
		return 'dark'
	}
}

export function saveTheme(theme: ThemeName): void {
	try {
		ensureConfigDir()
		const config: ThemeConfig = {theme}
		writeFileSync(THEME_FILE, JSON.stringify(config, null, 2), 'utf-8')
	} catch {
		// Silently fail - non-critical
	}
}

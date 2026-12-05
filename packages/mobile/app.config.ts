import type {ConfigContext, ExpoConfig} from 'expo/config'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'

const DEFAULT_WORKER_URL = 'https://buddy-agent.involvex.workers.dev'

function parseDotEnv(content: string): Record<string, string> {
	const result: Record<string, string> = {}
	for (const line of content.split('\n')) {
		const trimmed = line.trim()
		if (!trimmed || trimmed.startsWith('#')) continue
		const eqIdx = trimmed.indexOf('=')
		if (eqIdx === -1) continue
		const key = trimmed.slice(0, eqIdx).trim()
		let value = trimmed.slice(eqIdx + 1).trim()
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1)
		}
		result[key] = value
	}
	return result
}

function loadRepoEnv(): Record<string, string> {
	const cwd = process.cwd()
	const candidates = [
		join(cwd, '.env'),
		join(cwd, '../../.env'),
		join(cwd, '../.env'),
	]
	for (const envPath of candidates) {
		if (!existsSync(envPath)) continue
		return parseDotEnv(readFileSync(envPath, 'utf8'))
	}
	return {}
}

export default ({config}: ConfigContext): ExpoConfig => {
	const fileEnv = loadRepoEnv()
	const buddyAgentUrl =
		process.env.EXPO_PUBLIC_BUDDY_AGENT_URL ??
		process.env.BUDDY_AGENT_URL ??
		fileEnv.EXPO_PUBLIC_BUDDY_AGENT_URL ??
		fileEnv.BUDDY_AGENT_URL ??
		DEFAULT_WORKER_URL
	const cliSecret =
		process.env.EXPO_PUBLIC_CLI_SECRET ??
		process.env.CLI_SECRET ??
		fileEnv.EXPO_PUBLIC_CLI_SECRET ??
		fileEnv.CLI_SECRET ??
		''

	return {
		...config,
		name: 'Buddy Mobile',
		slug: 'buddy-mobile',
		version: '1.0.0',
		orientation: 'portrait',
		userInterfaceStyle: 'dark',
		scheme: 'buddy-mobile',
		platforms: ['android'],
		icon: './assets/icon.png',
		android: {
			package: 'com.involvex.buddymobile',
			adaptiveIcon: {
				foregroundImage: './assets/adaptive-icon.png',
				backgroundColor: '#0F1419',
			},
			usesCleartextTraffic: true,
			permissions: [
				'RECORD_AUDIO',
				'MODIFY_AUDIO_SETTINGS',
				'POST_NOTIFICATIONS',
				'VIBRATE',
			],
		},
		plugins: [
			'expo-status-bar',
			'expo-document-picker',
			[
				'expo-speech-recognition',
				{
					microphonePermission:
						'Allow Buddy Mobile to use the microphone for voice input.',
					speechRecognitionPermission:
						'Allow Buddy Mobile to recognize speech for voice input.',
					androidSpeechServicePackages: [
						'com.google.android.googlequicksearchbox',
					],
				},
			],
			[
				'expo-notifications',
				{
					icon: './assets/icon.png',
					color: '#7CFFB2',
					defaultChannel: 'buddy-alerts',
				},
			],
			[
				'expo-image-picker',
				{
					photosPermission:
						'Allow Buddy Mobile to attach photos to chat messages.',
					cameraPermission:
						'Allow Buddy Mobile to take photos for chat messages.',
				},
			],
			[
				'expo-sharing',
				{
					android: {
						enabled: true,
						singleShareMimeTypes: ['text/*', 'image/*', 'text/plain'],
						multipleShareMimeTypes: ['image/*'],
					},
				},
			],
			[
				'llama.rn',
				{
					enableOpenCLAndHexagon: false,
				},
			],
			[
				'expo-build-properties',
				{
					android: {
						buildArchs: ['arm64-v8a'],
					},
				},
			],
			['./plugins/with-android-cmake', {cmakeVersion: '3.31.6'}],
		],
		extra: {
			buddyAgentUrl: buddyAgentUrl.replace(/\/$/, ''),
			cliSecret,
		},
	}
}

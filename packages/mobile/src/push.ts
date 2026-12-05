import * as Notifications from 'expo-notifications'
import {Platform} from 'react-native'

import type {createApiClient} from './api'

Notifications.setNotificationHandler({
	handleNotification: async () => ({
		shouldShowBanner: true,
		shouldShowList: true,
		shouldPlaySound: true,
		shouldSetBadge: true,
	}),
})

export async function ensureAndroidChannel(): Promise<void> {
	if (Platform.OS !== 'android') return
	await Notifications.setNotificationChannelAsync('buddy-alerts', {
		name: 'Buddy alerts',
		importance: Notifications.AndroidImportance.HIGH,
		vibrationPattern: [0, 250, 250, 250],
		lightColor: '#7CFFB2',
	})
}

/**
 * Request notification permission and return an Expo push token, or null.
 */
export async function registerForPushAsync(): Promise<string | null> {
	await ensureAndroidChannel()

	const current = await Notifications.getPermissionsAsync()
	let status = current.status
	if (status !== 'granted') {
		const asked = await Notifications.requestPermissionsAsync()
		status = asked.status
	}
	if (status !== 'granted') return null

	const tokenResult = await Notifications.getExpoPushTokenAsync()
	return tokenResult.data || null
}

export async function syncPushTokenToWorker(
	api: ReturnType<typeof createApiClient> | null,
	userId: string,
): Promise<{ok: boolean; detail: string}> {
	if (!api) return {ok: false, detail: 'API not configured'}
	try {
		const token = await registerForPushAsync()
		if (!token) {
			return {ok: false, detail: 'Notification permission denied'}
		}
		await api.registerPushToken(userId, token)
		return {ok: true, detail: 'Push registered'}
	} catch (err) {
		return {ok: false, detail: String(err)}
	}
}

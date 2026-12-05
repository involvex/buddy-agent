import * as Notifications from 'expo-notifications'
import {Platform} from 'react-native'

import type {createApiClient} from './api'
import {publishPushOpen, pushOpenFromResponse} from './push-open'

Notifications.setNotificationHandler({
	handleNotification: async () => ({
		shouldShowBanner: true,
		shouldShowList: true,
		shouldPlaySound: true,
		shouldSetBadge: true,
	}),
})

/**
 * Listen for notification taps (cold start + background). Calls `onOpen` after
 * publishing the payload for ChatScreen to render.
 */
export function subscribeNotificationOpens(
	onOpen: () => void,
): () => void {
	let alive = true
	const seen = new Set<string>()

	const handle = (
		response: Notifications.NotificationResponse | null,
	): void => {
		if (!alive || !response) return
		const key = response.notification.request.identifier
		if (seen.has(key)) return
		seen.add(key)
		const payload = pushOpenFromResponse(response)
		if (!payload) return
		publishPushOpen(payload)
		onOpen()
		void Notifications.clearLastNotificationResponseAsync()
	}

	void Notifications.getLastNotificationResponseAsync().then(handle)

	const sub = Notifications.addNotificationResponseReceivedListener(handle)
	return () => {
		alive = false
		sub.remove()
	}
}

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

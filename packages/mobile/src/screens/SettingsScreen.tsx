import React, {useEffect, useState} from 'react'
import {Alert, ScrollView, Text, View} from 'react-native'

import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {syncPushTokenToWorker} from '../push'
import {bodyStyle, colors, panelStyle, screenStyle, spacing} from '../theme'
import {readBuddyExtra, testWorkerConnection} from '../worker-wire'

export function SettingsScreen(): React.JSX.Element {
	const {
		settings,
		updateSettings,
		effectiveUserId,
		refreshSettings,
		rewireWorker,
		wire,
		api,
	} = useApp()
	const [workerUrl, setWorkerUrl] = useState(settings.workerUrl)
	const [cliSecret, setCliSecret] = useState(settings.cliSecret)
	const [userId, setUserId] = useState(settings.userId)
	const [hfToken, setHfToken] = useState(settings.hfToken ?? '')
	const [probing, setProbing] = useState(false)
	const baked = readBuddyExtra()

	useEffect(() => {
		setWorkerUrl(settings.workerUrl)
		setCliSecret(settings.cliSecret)
		setUserId(settings.userId)
		setHfToken(settings.hfToken ?? '')
	}, [settings])

	const save = async () => {
		const next = {
			workerUrl: workerUrl.trim().replace(/\/$/, ''),
			cliSecret: cliSecret.trim(),
			userId: userId.trim() || 'default',
			hfToken: hfToken.trim(),
		}
		await updateSettings(next)
		const result = await rewireWorker({...settings, ...next})
		Alert.alert(
			'Saved',
			result.apiOk
				? 'Settings saved — API OK'
				: `Settings saved.\n${result.detail}`,
		)
	}

	const probe = async () => {
		setProbing(true)
		try {
			const patched = {
				...settings,
				workerUrl: workerUrl.trim().replace(/\/$/, ''),
				cliSecret: cliSecret.trim(),
			}
			await updateSettings({
				workerUrl: patched.workerUrl,
				cliSecret: patched.cliSecret,
			})
			const result = await rewireWorker(patched)
			setWorkerUrl(result.workerUrl)
			Alert.alert(
				result.apiOk ? 'Connected' : result.healthy ? 'Partial' : 'Offline',
				`${result.detail}\n\n${result.workerUrl}\nsource: ${result.source}`,
			)
		} finally {
			setProbing(false)
		}
	}

	const testApi = async () => {
		setProbing(true)
		try {
			const result = await testWorkerConnection(
				workerUrl.trim().replace(/\/$/, ''),
				cliSecret.trim(),
			)
			Alert.alert(result.ok ? 'API OK' : 'API failed', result.message)
		} finally {
			setProbing(false)
		}
	}

	const statusColor = wire?.apiOk
		? colors.success
		: wire?.healthy
			? colors.yellow
			: colors.red

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel>Worker connection</DiamondLabel>
			<View
				style={[
					panelStyle,
					{
						marginTop: spacing.sm,
						borderColor: statusColor,
						backgroundColor: wire?.apiOk ? colors.activeFill : colors.dimFill,
						gap: 4,
					},
				]}
			>
				<Text
					style={[
						bodyStyle,
						{
							color: statusColor,
							fontSize: 13,
							fontWeight: '700',
						},
					]}
				>
					{wire?.apiOk
						? 'Connected'
						: wire?.healthy
							? 'Reachable (API not OK)'
							: 'Not connected'}
				</Text>
				<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
					{settings.workerUrl || '(no url)'}
				</Text>
				<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}>
					{wire?.detail || 'Probe pending…'}
				</Text>
				<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}>
					Secret:{' '}
					{settings.cliSecret
						? `set (${settings.cliSecret.length} chars)`
						: baked.cliSecret
							? 'available from build env — Save / Probe to apply'
							: 'missing — paste CLI_SECRET below'}
				</Text>
			</View>

			<Text
				style={[
					bodyStyle,
					{color: colors.textMuted, marginTop: spacing.sm, fontSize: 13},
				]}
			>
				Defaults come from repo `.env` at prebuild (`BUDDY_AGENT_URL` /
				`CLI_SECRET`). Emulator also probes `10.0.2.2:8787`.
			</Text>
			<Text style={[bodyStyle, {color: colors.cyan, marginTop: spacing.md}]}>
				Effective userId: {effectiveUserId}
			</Text>

			<View style={{marginTop: spacing.lg, gap: spacing.sm}}>
				<Text style={[bodyStyle, {color: colors.textMuted, fontWeight: '700'}]}>
					Worker URL
				</Text>
				<TerminalInput
					value={workerUrl}
					onChangeText={setWorkerUrl}
					autoCapitalize="none"
					placeholder="https://buddy-agent.involvex.workers.dev"
				/>
				<Text style={[bodyStyle, {color: colors.textMuted, fontWeight: '700'}]}>
					CLI secret
				</Text>
				<TerminalInput
					value={cliSecret}
					onChangeText={setCliSecret}
					autoCapitalize="none"
					secureTextEntry
					placeholder="matches worker CLI_SECRET"
				/>
				<Text style={[bodyStyle, {color: colors.textMuted, fontWeight: '700'}]}>
					User ID (agent id)
				</Text>
				<TerminalInput
					value={userId}
					onChangeText={setUserId}
					autoCapitalize="none"
					placeholder="default"
				/>
				<Text style={[bodyStyle, {color: colors.textMuted, fontWeight: '700'}]}>
					Hugging Face token (optional)
				</Text>
				<TerminalInput
					value={hfToken}
					onChangeText={setHfToken}
					autoCapitalize="none"
					secureTextEntry
					placeholder="hf_… for gated / private GGUFs"
				/>
				<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}>
					Used by Agents → Models → HF browser. Create a read token at
					huggingface.co/settings/tokens.
				</Text>
				<TerminalButton
					label="Save"
					variant="active"
					onPress={() => void save()}
				/>
				<TerminalButton
					label={probing ? 'Testing…' : 'Auto-wire / probe'}
					disabled={probing}
					onPress={() => void probe()}
				/>
				<TerminalButton
					label="Test API (/api/models)"
					variant="muted"
					disabled={probing}
					onPress={() => void testApi()}
				/>
				<TerminalButton
					label="Reload from storage"
					variant="muted"
					onPress={() => void refreshSettings()}
				/>
				<TerminalButton
					label="Enable push notifications"
					variant="primary"
					onPress={() => {
						void (async () => {
							const result = await syncPushTokenToWorker(api, effectiveUserId)
							Alert.alert(
								result.ok ? 'Push enabled' : 'Push failed',
								result.detail,
							)
						})()
					}}
				/>
				<TerminalButton
					label="Disable push notifications"
					variant="muted"
					onPress={() => {
						void (async () => {
							if (!api) {
								Alert.alert('Push failed', 'API not configured')
								return
							}
							try {
								await api.unregisterPushToken(effectiveUserId)
								Alert.alert('Push disabled', 'Token removed from worker')
							} catch (err) {
								Alert.alert('Push failed', String(err))
							}
						})()
					}}
				/>
			</View>
		</ScrollView>
	)
}

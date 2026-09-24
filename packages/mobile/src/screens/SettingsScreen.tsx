import React, {useEffect, useState} from 'react'
import {Alert, ScrollView, Text, View} from 'react-native'

import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {bodyStyle, colors, screenStyle, spacing} from '../theme'
import {readBuddyExtra} from '../worker-wire'

export function SettingsScreen(): React.JSX.Element {
	const {
		settings,
		updateSettings,
		effectiveUserId,
		refreshSettings,
		rewireWorker,
		wire,
	} = useApp()
	const [workerUrl, setWorkerUrl] = useState(settings.workerUrl)
	const [cliSecret, setCliSecret] = useState(settings.cliSecret)
	const [userId, setUserId] = useState(settings.userId)
	const [probing, setProbing] = useState(false)
	const baked = readBuddyExtra()

	useEffect(() => {
		setWorkerUrl(settings.workerUrl)
		setCliSecret(settings.cliSecret)
		setUserId(settings.userId)
	}, [settings])

	const save = async () => {
		await updateSettings({
			workerUrl: workerUrl.trim().replace(/\/$/, ''),
			cliSecret: cliSecret.trim(),
			userId: userId.trim() || 'default',
		})
		Alert.alert('Saved', 'Settings stored in AsyncStorage')
	}

	const probe = async () => {
		setProbing(true)
		try {
			const patched = {
				...settings,
				workerUrl: workerUrl.trim().replace(/\/$/, ''),
				cliSecret: cliSecret.trim(),
			}
			const result = await rewireWorker(patched)
			setWorkerUrl(result.workerUrl)
			Alert.alert(
				result.healthy ? 'Worker online' : 'No healthy worker',
				`${result.workerUrl}\nsource: ${result.source}`,
			)
		} finally {
			setProbing(false)
		}
	}

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel>Worker connection</DiamondLabel>
			<View
				style={{
					marginTop: spacing.sm,
					borderWidth: 1,
					borderColor: wire?.healthy ? colors.primary : colors.border,
					backgroundColor: wire?.healthy ? colors.activeFill : colors.dimFill,
					padding: spacing.sm,
					gap: 4,
				}}
			>
				<Text
					style={[
						bodyStyle,
						{
							color: wire?.healthy ? colors.primary : colors.yellow,
							fontSize: 11,
							fontWeight: '700',
						},
					]}
				>
					{wire?.healthy ? '◆ AUTO-WIRED / HEALTHY' : '◆ AUTO-WIRE PENDING'}
				</Text>
				<Text style={[bodyStyle, {color: colors.cyan, fontSize: 11}]}>
					{settings.workerUrl || '(no url)'}
				</Text>
				<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 10}]}>
					secret:{' '}
					{settings.cliSecret
						? `set (${settings.cliSecret.length} chars)`
						: baked.cliSecret
							? 'will load from build env'
							: 'missing — set CLI_SECRET in repo .env'}
				</Text>
			</View>

			<Text
				style={[bodyStyle, {color: colors.textMuted, marginTop: spacing.sm}]}
			>
				Defaults match CLI (`BUDDY_AGENT_URL` / `CLI_SECRET` from repo `.env`).
				Emulator also probes `10.0.2.2:8787`.
			</Text>
			<Text style={[bodyStyle, {color: colors.cyan, marginTop: spacing.md}]}>
				effective userId: {effectiveUserId}
			</Text>

			<View style={{marginTop: spacing.lg, gap: spacing.sm}}>
				<Text style={[bodyStyle, {color: colors.yellow, fontWeight: '700'}]}>
					WORKER_URL
				</Text>
				<TerminalInput
					value={workerUrl}
					onChangeText={setWorkerUrl}
					autoCapitalize="none"
					placeholder="https://buddy-agent.involvex.workers.dev"
				/>
				<Text style={[bodyStyle, {color: colors.yellow, fontWeight: '700'}]}>
					CLI_SECRET
				</Text>
				<TerminalInput
					value={cliSecret}
					onChangeText={setCliSecret}
					autoCapitalize="none"
					secureTextEntry
					placeholder="matches worker CLI_SECRET"
				/>
				<Text style={[bodyStyle, {color: colors.yellow, fontWeight: '700'}]}>
					USER_ID (agent id)
				</Text>
				<TerminalInput
					value={userId}
					onChangeText={setUserId}
					autoCapitalize="none"
					placeholder="default"
				/>
				<TerminalButton
					label="SAVE"
					variant="active"
					onPress={() => void save()}
				/>
				<TerminalButton
					label={probing ? 'PROBING…' : 'AUTO-WIRE / PROBE'}
					disabled={probing}
					onPress={() => void probe()}
				/>
				<TerminalButton
					label="RELOAD"
					variant="muted"
					onPress={() => void refreshSettings()}
				/>
			</View>
		</ScrollView>
	)
}

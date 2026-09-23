import React, {useEffect, useState} from 'react'
import {Alert, ScrollView, Text, TextInput, View} from 'react-native'

import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {useApp} from '../context/AppContext'
import {bodyStyle, colors, screenStyle, spacing} from '../theme'

export function SettingsScreen(): React.JSX.Element {
	const {settings, updateSettings, effectiveUserId, refreshSettings} = useApp()
	const [workerUrl, setWorkerUrl] = useState(settings.workerUrl)
	const [cliSecret, setCliSecret] = useState(settings.cliSecret)
	const [userId, setUserId] = useState(settings.userId)

	useEffect(() => {
		setWorkerUrl(settings.workerUrl)
		setCliSecret(settings.cliSecret)
		setUserId(settings.userId)
	}, [settings])

	const save = async () => {
		await updateSettings({
			workerUrl: workerUrl.trim(),
			cliSecret: cliSecret.trim(),
			userId: userId.trim() || 'default',
		})
		Alert.alert('Saved', 'Settings stored in AsyncStorage')
	}

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel>Worker connection</DiamondLabel>
			<Text
				style={[bodyStyle, {color: colors.textMuted, marginTop: spacing.sm}]}
			>
				WebSocket: ws(s)://host/agents/BuddyAgent/cli:&#123;id&#125;?secret=…
			</Text>
			<Text style={[bodyStyle, {color: colors.cyan, marginTop: spacing.md}]}>
				effective userId: {effectiveUserId}
			</Text>

			<View style={{marginTop: spacing.lg, gap: spacing.sm}}>
				<Text style={[bodyStyle, {color: colors.yellow}]}>WORKER_URL</Text>
				<TextInput
					value={workerUrl}
					onChangeText={setWorkerUrl}
					autoCapitalize="none"
					placeholder="https://your-worker.workers.dev"
					placeholderTextColor={colors.textMuted}
					style={[
						bodyStyle,
						{
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.sm,
							color: colors.primary,
						},
					]}
				/>
				<Text style={[bodyStyle, {color: colors.yellow}]}>CLI_SECRET</Text>
				<TextInput
					value={cliSecret}
					onChangeText={setCliSecret}
					autoCapitalize="none"
					secureTextEntry
					placeholder="matches worker CLI_SECRET"
					placeholderTextColor={colors.textMuted}
					style={[
						bodyStyle,
						{
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.sm,
							color: colors.primary,
						},
					]}
				/>
				<Text style={[bodyStyle, {color: colors.yellow}]}>
					USER_ID (agent id)
				</Text>
				<TextInput
					value={userId}
					onChangeText={setUserId}
					autoCapitalize="none"
					placeholder="default"
					placeholderTextColor={colors.textMuted}
					style={[
						bodyStyle,
						{
							borderWidth: 1,
							borderColor: colors.border,
							padding: spacing.sm,
							color: colors.primary,
						},
					]}
				/>
				<TerminalButton
					label="SAVE"
					onPress={() => void save()}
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

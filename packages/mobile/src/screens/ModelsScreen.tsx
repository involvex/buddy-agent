import React, {useCallback, useEffect, useState} from 'react'
import {Alert, ScrollView, Text, TextInput, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {useApp} from '../context/AppContext'
import {
	downloadGgufModel,
	getGgufDestPath,
	isLocalLlmAvailable,
	isLocalModelDownloaded,
	loadLocalModel,
	type DownloadProgress,
} from '../local-llm'
import {bodyStyle, colors, screenStyle, spacing} from '../theme'
import type {DiscoveredModels, ProviderId} from '../types'

const PROVIDERS: ProviderId[] = [
	'gemini',
	'kilo',
	'copilot',
	'opencode',
	'nvidia',
]

export function ModelsScreen(): React.JSX.Element {
	const {api, settings, updateSettings} = useApp()
	const [providers, setProviders] = useState<DiscoveredModels[]>([])
	const [error, setError] = useState<string | null>(null)
	const [downloading, setDownloading] = useState(false)
	const [progress, setProgress] = useState<DownloadProgress | null>(null)
	const [modelOnDisk, setModelOnDisk] = useState(false)
	const [ggufUrl, setGgufUrl] = useState(settings.ggufUrl)

	useEffect(() => {
		setGgufUrl(settings.ggufUrl)
	}, [settings.ggufUrl])

	const refreshDisk = useCallback(async () => {
		setModelOnDisk(await isLocalModelDownloaded())
	}, [])

	useEffect(() => {
		void refreshDisk()
	}, [refreshDisk])

	const loadModels = useCallback(async () => {
		if (!api) {
			setError('Configure worker URL + secret')
			return
		}
		setError(null)
		try {
			const res = await api.getModels()
			setProviders(res.providers)
		} catch (err) {
			setError(err instanceof ApiError ? err.message : String(err))
		}
	}, [api])

	useEffect(() => {
		void loadModels()
	}, [loadModels])

	const selectCloud = async (provider: ProviderId, model: string) => {
		await updateSettings({
			modelMode: 'cloud',
			selectedProvider: provider,
			selectedModel: model,
		})
	}

	const selectLocal = async () => {
		await updateSettings({
			modelMode: 'local',
			selectedProvider: 'local',
			selectedModel: 'local-gguf',
		})
	}

	const runDownload = async () => {
		const url = ggufUrl.trim()
		if (!url) {
			Alert.alert('Enter a GGUF URL')
			return
		}
		setDownloading(true)
		setProgress(null)
		try {
			await updateSettings({ggufUrl: url})
			await downloadGgufModel(url, p => setProgress(p))
			await refreshDisk()
			if (isLocalLlmAvailable()) {
				await loadLocalModel()
			}
			Alert.alert('Download complete', getGgufDestPath())
		} catch (err) {
			Alert.alert('Download failed', String(err))
		} finally {
			setDownloading(false)
		}
	}

	const localAvailable = isLocalLlmAvailable()

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel accent="yellow">Cloud models (worker)</DiamondLabel>
			<TerminalButton
				label="REFRESH MODELS"
				onPress={() => void loadModels()}
				style={{marginVertical: spacing.sm}}
			/>
			{error ? (
				<Text style={[bodyStyle, {color: colors.red}]}>{error}</Text>
			) : null}

			<TerminalButton
				label={
					settings.modelMode === 'local'
						? '◆ LOCAL (selected)'
						: 'SELECT LOCAL (on-device)'
				}
				onPress={() => void selectLocal()}
				style={{marginBottom: spacing.md}}
			/>
			<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}>
				llama.rn:{' '}
				{localAvailable ? 'native module detected' : 'not linked (stub mode)'}
			</Text>

			{PROVIDERS.map(pid => {
				const block = providers.find(p => p.provider === pid)
				const models = block?.models ?? []
				return (
					<View
						key={pid}
						style={{marginTop: spacing.md}}
					>
						<Text style={[bodyStyle, {color: colors.cyan}]}>{pid}</Text>
						{models.length === 0 ? (
							<Text style={[bodyStyle, {color: colors.textMuted}]}>—</Text>
						) : (
							models.map(item => {
								const selected =
									settings.modelMode === 'cloud' &&
									settings.selectedProvider === pid &&
									settings.selectedModel === item
								return (
									<TerminalButton
										key={`${pid}:${item}`}
										label={selected ? `◆ ${item}` : item}
										variant={selected ? 'primary' : 'muted'}
										style={{marginTop: spacing.xs}}
										onPress={() => void selectCloud(pid, item)}
									/>
								)
							})
						)}
					</View>
				)
			})}

			<View
				style={{
					marginTop: spacing.xl,
					borderTopWidth: 1,
					borderColor: colors.border,
					paddingTop: spacing.md,
					gap: spacing.sm,
				}}
			>
				<DiamondLabel accent="yellow">Local GGUF download</DiamondLabel>
				<Text style={[bodyStyle, {fontSize: 11, color: colors.textMuted}]}>
					on disk: {modelOnDisk ? 'yes' : 'no'} → {getGgufDestPath()}
				</Text>
				<TextInput
					value={ggufUrl}
					onChangeText={setGgufUrl}
					placeholder="https://...gguf"
					placeholderTextColor={colors.textMuted}
					autoCapitalize="none"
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
				{progress ? (
					<Text style={[bodyStyle, {color: colors.cyan}]}>
						{progress.percent}% ({progress.writtenBytes} bytes)
					</Text>
				) : null}
				<TerminalButton
					label={downloading ? 'DOWNLOADING…' : 'DOWNLOAD GGUF'}
					disabled={downloading}
					onPress={() => void runDownload()}
				/>
			</View>
		</ScrollView>
	)
}

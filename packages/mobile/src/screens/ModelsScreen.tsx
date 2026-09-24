import React, {useCallback, useEffect, useState} from 'react'
import {Alert, ScrollView, Text, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {
	downloadGgufModel,
	formatBytes,
	getLocalModelInfo,
	isLocalLlmAvailable,
	isModelLoaded,
	loadLocalModel,
	pickAndImportGguf,
	unloadLocalModel,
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
	const [importing, setImporting] = useState(false)
	const [loadingModel, setLoadingModel] = useState(false)
	const [progress, setProgress] = useState<DownloadProgress | null>(null)
	const [importStatus, setImportStatus] = useState<string | null>(null)
	const [modelOnDisk, setModelOnDisk] = useState(false)
	const [modelSize, setModelSize] = useState<number | null>(null)
	const [modelLoaded, setModelLoaded] = useState(false)
	const [ggufUrl, setGgufUrl] = useState(settings.ggufUrl)

	useEffect(() => {
		setGgufUrl(settings.ggufUrl)
	}, [settings.ggufUrl])

	const refreshDisk = useCallback(async () => {
		const info = await getLocalModelInfo(settings.localModelUri || undefined)
		setModelOnDisk(info.exists)
		setModelSize(info.sizeBytes)
		setModelLoaded(isModelLoaded())
	}, [settings.localModelUri])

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
			selectedModel: settings.localModelName || 'local-gguf',
		})
	}

	const runPickImport = async () => {
		setImporting(true)
		setImportStatus(null)
		try {
			const imported = await pickAndImportGguf({
				onStatus: msg => setImportStatus(msg),
			})
			if (!imported) {
				setImportStatus(null)
				return
			}
			await updateSettings({
				localModelUri: imported.uri,
				localModelName: imported.name,
				modelMode: 'local',
				selectedProvider: 'local',
				selectedModel: imported.name,
			})
			await refreshDisk()
			if (isLocalLlmAvailable()) {
				setLoadingModel(true)
				const ok = await loadLocalModel(imported.uri)
				setModelLoaded(ok)
				Alert.alert(
					ok ? 'Model ready' : 'Imported (load failed)',
					ok
						? `${imported.name} (${formatBytes(imported.sizeBytes)})`
						: `${imported.name} was copied. Native load failed — check device RAM / GGUF format.`,
				)
			} else {
				Alert.alert(
					'Imported',
					`${imported.name} saved.\nRebuild the app with llama.rn linked to run locally.`,
				)
			}
		} catch (err) {
			Alert.alert('Import failed', String(err))
		} finally {
			setImporting(false)
			setLoadingModel(false)
			setImportStatus(null)
			await refreshDisk()
		}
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
			const uri = await downloadGgufModel(url, p => setProgress(p))
			const name = uri.split('/').pop() || 'buddy-local.gguf'
			await updateSettings({
				localModelUri: uri,
				localModelName: name,
				modelMode: 'local',
				selectedProvider: 'local',
				selectedModel: name,
			})
			await refreshDisk()
			if (isLocalLlmAvailable()) {
				const ok = await loadLocalModel(uri)
				setModelLoaded(ok)
			}
			Alert.alert('Download complete', uri)
		} catch (err) {
			Alert.alert('Download failed', String(err))
		} finally {
			setDownloading(false)
		}
	}

	const runLoad = async () => {
		setLoadingModel(true)
		try {
			const ok = await loadLocalModel(settings.localModelUri || undefined)
			setModelLoaded(ok)
			Alert.alert(
				ok ? 'Loaded' : 'Load failed',
				ok
					? settings.localModelName || settings.localModelUri
					: 'Is the GGUF imported and llama.rn linked?',
			)
		} finally {
			setLoadingModel(false)
		}
	}

	const runUnload = async () => {
		await unloadLocalModel()
		setModelLoaded(false)
	}

	const localAvailable = isLocalLlmAvailable()
	const busy = downloading || importing || loadingModel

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

			{PROVIDERS.map(pid => {
				const block = providers.find(p => p.provider === pid)
				const models = block?.models ?? []
				return (
					<View
						key={pid}
						style={{marginTop: spacing.md}}
					>
						<Text style={[bodyStyle, {color: colors.cyan, fontWeight: '700'}]}>
							{pid}
						</Text>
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
										variant={selected ? 'active' : 'muted'}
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
					borderTopWidth: 2,
					borderColor: colors.borderBright,
					paddingTop: spacing.md,
					gap: spacing.sm,
				}}
			>
				<DiamondLabel accent="yellow">Local LLM (on-device)</DiamondLabel>
				<Text style={[bodyStyle, {fontSize: 11, color: colors.textMuted}]}>
					llama.rn:{' '}
					{localAvailable
						? 'linked'
						: 'not linked — rebuild Android after adding llama.rn'}
				</Text>
				<View
					style={{
						borderWidth: 1,
						borderColor: modelOnDisk ? colors.primary : colors.border,
						backgroundColor: modelOnDisk ? colors.activeFill : colors.dimFill,
						padding: spacing.sm,
						gap: 4,
					}}
				>
					<Text
						style={[
							bodyStyle,
							{
								color: modelOnDisk ? colors.primary : colors.yellow,
								fontSize: 11,
								fontWeight: '700',
							},
						]}
					>
						{modelOnDisk ? '◆ GGUF ON DEVICE' : '◆ NO LOCAL MODEL'}
						{modelLoaded ? ' · LOADED' : ''}
					</Text>
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 11}]}>
						{settings.localModelName || '(none)'} · {formatBytes(modelSize)}
					</Text>
					<Text
						style={[bodyStyle, {color: colors.textMuted, fontSize: 10}]}
						numberOfLines={2}
					>
						{settings.localModelUri || 'Pick a .gguf from Downloads / Files'}
					</Text>
				</View>

				<TerminalButton
					label={
						settings.modelMode === 'local'
							? '◆ LOCAL MODE (active)'
							: 'USE LOCAL MODE'
					}
					variant={settings.modelMode === 'local' ? 'active' : 'primary'}
					disabled={!modelOnDisk}
					onPress={() => void selectLocal()}
				/>

				<TerminalButton
					label={importing ? 'IMPORTING…' : 'PICK GGUF FROM PHONE'}
					variant="active"
					disabled={busy}
					onPress={() => void runPickImport()}
				/>
				{importStatus ? (
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 11}]}>
						{importStatus}
					</Text>
				) : null}

				<View style={{flexDirection: 'row', gap: spacing.sm}}>
					<TerminalButton
						label={loadingModel ? 'LOADING…' : 'LOAD'}
						disabled={busy || !modelOnDisk || !localAvailable}
						onPress={() => void runLoad()}
						style={{flex: 1}}
					/>
					<TerminalButton
						label="UNLOAD"
						variant="muted"
						disabled={!modelLoaded}
						onPress={() => void runUnload()}
						style={{flex: 1}}
					/>
				</View>

				<Text
					style={[
						bodyStyle,
						{color: colors.textMuted, fontSize: 11, marginTop: spacing.sm},
					]}
				>
					Or download a small GGUF (uses app storage; large files prefer PICK):
				</Text>
				<TerminalInput
					value={ggufUrl}
					onChangeText={setGgufUrl}
					placeholder="https://...gguf"
					autoCapitalize="none"
				/>
				{progress ? (
					<Text style={[bodyStyle, {color: colors.cyan}]}>
						{progress.percent}% ({formatBytes(progress.writtenBytes)})
					</Text>
				) : null}
				<TerminalButton
					label={downloading ? 'DOWNLOADING…' : 'DOWNLOAD GGUF'}
					variant={downloading ? 'muted' : 'primary'}
					disabled={busy}
					onPress={() => void runDownload()}
				/>
			</View>
		</ScrollView>
	)
}

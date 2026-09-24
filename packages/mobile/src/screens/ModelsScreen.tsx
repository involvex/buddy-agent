import React, {useCallback, useEffect, useMemo, useState} from 'react'
import {Alert, Pressable, ScrollView, Text, View} from 'react-native'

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
import {
	bodyStyle,
	colors,
	panelStyle,
	radius,
	screenStyle,
	spacing,
} from '../theme'
import type {FavoriteModel, ProviderId} from '../types'
import {isFavorite, type DiscoveredModels} from '../types'

const PROVIDERS: ProviderId[] = [
	'gemini',
	'kilo',
	'copilot',
	'opencode',
	'nvidia',
]

export function ModelsScreen(): React.JSX.Element {
	const {api, settings, updateSettings, wire} = useApp()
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

	const favorites = settings.favoriteModels ?? []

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
			setError(
				!settings.workerUrl
					? 'Set Worker URL in Settings'
					: !settings.cliSecret
						? 'Set CLI_SECRET in Settings (must match the worker)'
						: 'API client not ready',
			)
			return
		}
		setError(null)
		try {
			const res = await api.getModels()
			setProviders(res.providers)
		} catch (err) {
			if (err instanceof ApiError) {
				setError(
					`${err.message}${err.url ? `\n${err.url}` : ''}${
						settings.workerUrl ? `\nurl: ${settings.workerUrl}` : ''
					}`,
				)
			} else {
				setError(String(err))
			}
		}
	}, [api, settings.cliSecret, settings.workerUrl])

	useEffect(() => {
		void loadModels()
	}, [loadModels])

	const toggleFavorite = async (
		provider: ProviderId | 'local',
		model: string,
	) => {
		const next: FavoriteModel[] = isFavorite(favorites, provider, model)
			? favorites.filter(f => !(f.provider === provider && f.model === model))
			: [...favorites, {provider, model}]
		await updateSettings({favoriteModels: next})
	}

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

	const pinnedCloud = useMemo(() => {
		return favorites.filter(
			(f): f is FavoriteModel & {provider: ProviderId} =>
				f.provider !== 'local',
		)
	}, [favorites])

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
			Alert.alert(
				'Imported',
				`${imported.name} (${formatBytes(imported.sizeBytes)})\n\nTap Load with an Instruct GGUF (not mmproj). Uncensored chat GGUFs are supported.`,
			)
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
			Alert.alert('Download complete', 'Tap Load to initialize the model.')
		} catch (err) {
			Alert.alert('Download failed', String(err))
		} finally {
			setDownloading(false)
		}
	}

	const runLoad = () => {
		Alert.alert(
			'Load on-device model?',
			'llama.rn can crash the whole app if the GGUF is too large or unsupported. Prefer a small Instruct Q4 (≤~800 MB). Continue?',
			[
				{text: 'Cancel', style: 'cancel'},
				{
					text: 'Load',
					style: 'destructive',
					onPress: () => {
						void (async () => {
							setLoadingModel(true)
							setImportStatus('Loading model…')
							try {
								const result = await loadLocalModel(
									settings.localModelUri || undefined,
									{
										onProgress: p => setImportStatus(`Loading… ${p}%`),
									},
								)
								setModelLoaded(result.ok)
								if (result.ok) {
									Alert.alert('Loaded', settings.localModelName || result.path)
								} else {
									Alert.alert('Load failed', result.error)
								}
							} finally {
								setLoadingModel(false)
								setImportStatus(null)
								await refreshDisk()
							}
						})()
					},
				},
			],
		)
	}

	const runUnload = async () => {
		await unloadLocalModel()
		setModelLoaded(false)
	}

	const localAvailable = isLocalLlmAvailable()
	const busy = downloading || importing || loadingModel
	const localName = settings.localModelName || 'local-gguf'
	const localFav = isFavorite(favorites, 'local', localName)

	const renderModelRow = (
		provider: ProviderId,
		item: string,
		opts?: {compact?: boolean},
	) => {
		const selected =
			settings.modelMode === 'cloud' &&
			settings.selectedProvider === provider &&
			settings.selectedModel === item
		const fav = isFavorite(favorites, provider, item)
		return (
			<View
				key={`${provider}:${item}`}
				style={{
					flexDirection: 'row',
					alignItems: 'center',
					gap: spacing.xs,
					marginTop: spacing.xs,
				}}
			>
				<TerminalButton
					label={selected ? `✓ ${item}` : item}
					variant={selected ? 'active' : 'muted'}
					style={{flex: 1}}
					onPress={() => void selectCloud(provider, item)}
				/>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={fav ? 'Unpin favorite' : 'Pin favorite'}
					onPress={() => void toggleFavorite(provider, item)}
					style={{
						width: opts?.compact ? 40 : 44,
						height: 40,
						borderRadius: radius,
						borderWidth: 1,
						borderColor: fav ? colors.yellow : colors.border,
						backgroundColor: fav ? colors.activeYellowFill : colors.dimFill,
						alignItems: 'center',
						justifyContent: 'center',
					}}
				>
					<Text
						style={{
							color: fav ? colors.yellow : colors.textMuted,
							fontSize: 16,
						}}
					>
						{fav ? '★' : '☆'}
					</Text>
				</Pressable>
			</View>
		)
	}

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel>Favorites</DiamondLabel>
			{pinnedCloud.length === 0 && !localFav ? (
				<Text
					style={[
						bodyStyle,
						{color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm},
					]}
				>
					Tap ★ next to a model to pin it here.
				</Text>
			) : (
				<View style={{marginBottom: spacing.md, gap: spacing.xs}}>
					{localFav ? (
						<View style={{flexDirection: 'row', gap: spacing.xs}}>
							<TerminalButton
								label={
									settings.modelMode === 'local'
										? `✓ Local · ${localName}`
										: `Local · ${localName}`
								}
								variant={settings.modelMode === 'local' ? 'active' : 'muted'}
								style={{flex: 1}}
								disabled={!modelOnDisk}
								onPress={() => void selectLocal()}
							/>
							<Pressable
								onPress={() => void toggleFavorite('local', localName)}
								style={{
									width: 44,
									height: 40,
									borderRadius: radius,
									borderWidth: 1,
									borderColor: colors.yellow,
									backgroundColor: colors.activeYellowFill,
									alignItems: 'center',
									justifyContent: 'center',
								}}
							>
								<Text style={{color: colors.yellow, fontSize: 16}}>★</Text>
							</Pressable>
						</View>
					) : null}
					{pinnedCloud.map(f => renderModelRow(f.provider, f.model))}
				</View>
			)}

			<DiamondLabel>Cloud models</DiamondLabel>
			{wire ? (
				<Text
					style={[
						bodyStyle,
						{
							fontSize: 12,
							color: wire.apiOk ? colors.success : colors.textMuted,
							marginBottom: spacing.xs,
						},
					]}
				>
					{wire.detail}
				</Text>
			) : null}
			<TerminalButton
				label="Refresh models"
				onPress={() => void loadModels()}
				style={{marginVertical: spacing.sm}}
			/>
			{error ? (
				<Text style={[bodyStyle, {color: colors.red, fontSize: 13}]}>
					{error}
				</Text>
			) : null}

			{PROVIDERS.map(pid => {
				const block = providers.find(p => p.provider === pid)
				const models = block?.models ?? []
				return (
					<View
						key={pid}
						style={{marginTop: spacing.md}}
					>
						<Text
							style={[
								bodyStyle,
								{color: colors.cyan, fontWeight: '700', fontSize: 13},
							]}
						>
							{pid}
						</Text>
						{models.length === 0 ? (
							<Text style={[bodyStyle, {color: colors.textMuted}]}>—</Text>
						) : (
							models
								.slice(0, 40)
								.map(item => renderModelRow(pid, item, {compact: true}))
						)}
						{models.length > 40 ? (
							<Text
								style={[
									bodyStyle,
									{color: colors.textMuted, fontSize: 11, marginTop: 4},
								]}
							>
								Showing 40 of {models.length} — pin favorites to keep them
								handy.
							</Text>
						) : null}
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
				<DiamondLabel>Local LLM</DiamondLabel>
				<Text style={[bodyStyle, {fontSize: 12, color: colors.textMuted}]}>
					Chat GGUFs work (including uncensored Instruct). mmproj-* files are
					vision adapters for multimodal models — they are not standalone LLMs,
					so they cannot be loaded alone.
					{localAvailable ? '' : ' Rebuild Android after adding llama.rn.'}
				</Text>
				<View
					style={[
						panelStyle,
						{
							borderColor: modelOnDisk ? colors.primary : colors.border,
							backgroundColor: modelOnDisk ? colors.activeFill : colors.dimFill,
							borderRadius: radius,
							gap: 4,
						},
					]}
				>
					<Text
						style={[
							bodyStyle,
							{
								color: modelOnDisk ? colors.primary : colors.yellow,
								fontSize: 13,
								fontWeight: '700',
							},
						]}
					>
						{modelOnDisk ? 'GGUF on device' : 'No local model'}
						{modelLoaded ? ' · in memory' : modelOnDisk ? ' · not loaded' : ''}
					</Text>
					{modelOnDisk && !modelLoaded ? (
						<Text style={[bodyStyle, {color: colors.yellow, fontSize: 12}]}>
							Imported only — tap Load before chat. Status updates when you
							return to Chat.
						</Text>
					) : null}
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
						{settings.localModelName || '(none)'} · {formatBytes(modelSize)}
					</Text>
					<Text
						style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}
						numberOfLines={2}
					>
						{settings.localModelUri || 'Pick a .gguf from Files'}
					</Text>
				</View>

				<View style={{flexDirection: 'row', gap: spacing.sm}}>
					<TerminalButton
						label={
							settings.modelMode === 'local'
								? 'Local mode (active)'
								: 'Use local mode'
						}
						variant={settings.modelMode === 'local' ? 'active' : 'primary'}
						disabled={!modelOnDisk}
						onPress={() => void selectLocal()}
						style={{flex: 1}}
					/>
					<Pressable
						disabled={!modelOnDisk}
						onPress={() => void toggleFavorite('local', localName)}
						style={{
							width: 48,
							borderRadius: radius,
							borderWidth: 1,
							borderColor: localFav ? colors.yellow : colors.border,
							backgroundColor: localFav
								? colors.activeYellowFill
								: colors.dimFill,
							alignItems: 'center',
							justifyContent: 'center',
							opacity: modelOnDisk ? 1 : 0.4,
						}}
					>
						<Text
							style={{
								color: localFav ? colors.yellow : colors.textMuted,
								fontSize: 18,
							}}
						>
							{localFav ? '★' : '☆'}
						</Text>
					</Pressable>
				</View>

				<TerminalButton
					label={
						settings.localUncensored
							? 'Uncensored local prompt (on)'
							: 'Uncensored local prompt (off)'
					}
					variant={settings.localUncensored ? 'active' : 'muted'}
					onPress={() =>
						void updateSettings({localUncensored: !settings.localUncensored})
					}
				/>
				<Text style={[bodyStyle, {fontSize: 11, color: colors.textMuted}]}>
					On = softer Buddy system prompt for uncensored GGUFs. Off = standard
					Buddy brain. No cloud safety filter is applied on-device either way.
				</Text>

				<TerminalButton
					label={importing ? 'Importing…' : 'Pick GGUF from phone'}
					variant="active"
					disabled={busy}
					onPress={() => void runPickImport()}
				/>
				{importStatus ? (
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
						{importStatus}
					</Text>
				) : null}

				<View style={{flexDirection: 'row', gap: spacing.sm}}>
					<TerminalButton
						label={loadingModel ? 'Loading…' : 'Load'}
						disabled={busy || !modelOnDisk || !localAvailable}
						onPress={runLoad}
						style={{flex: 1}}
					/>
					<TerminalButton
						label="Unload"
						variant="muted"
						disabled={!modelLoaded}
						onPress={() => void runUnload()}
						style={{flex: 1}}
					/>
				</View>

				<Text
					style={[
						bodyStyle,
						{color: colors.textMuted, fontSize: 12, marginTop: spacing.sm},
					]}
				>
					Or download a small Instruct GGUF:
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
					label={downloading ? 'Downloading…' : 'Download GGUF'}
					variant={downloading ? 'muted' : 'primary'}
					disabled={busy}
					onPress={() => void runDownload()}
				/>
			</View>
		</ScrollView>
	)
}

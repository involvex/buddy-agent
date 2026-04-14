import {
	createProgressBar,
	getSystemMetrics,
	type SystemMetrics,
} from '../metrics.js'
import {useEffect, useState} from 'react'
import type {Theme} from '../themes.js'
import type {ReactElement} from 'react'
import {Box, Text} from 'ink'

interface HudProps {
	theme: Theme
}

function getMetricColor(
	percent: number | null,
	theme: Theme,
): keyof typeof theme {
	if (percent === null) return 'hudText'
	if (percent >= 85) return 'hudDanger'
	if (percent >= 60) return 'hudWarning'
	return 'hudGood'
}

function MetricsSection({
	label,
	value,
	bar,
	theme,
	showBar = true,
}: {
	label: string
	value: string
	bar: string | null
	theme: Theme
	showBar?: boolean
}): ReactElement {
	const percent =
		bar !== null ? parseFloat(bar.replace('%', '').replace(/[░█]/g, '')) : null
	const colorKey = getMetricColor(percent, theme)
	const color = theme[colorKey]

	return (
		<Box
			flexDirection="column"
			marginRight={2}
		>
			<Text
				color={theme.hudText}
				dimColor
			>
				{label}
			</Text>
			<Box>
				<Text
					color={color}
					bold
				>
					{value}
				</Text>
			</Box>
			{showBar && bar !== null && (
				<Text
					color={color}
					dimColor
				>
					[{bar}]
				</Text>
			)}
		</Box>
	)
}

export function Hud({theme}: HudProps): ReactElement {
	const [metrics, setMetrics] = useState<SystemMetrics | null>(null)

	useEffect(() => {
		const updateMetrics = () => {
			const newMetrics = getSystemMetrics()
			setMetrics(newMetrics)
		}

		updateMetrics()
		const interval = setInterval(updateMetrics, 1500)

		return () => clearInterval(interval)
	}, [])

	const memPercent = metrics?.memory?.usedPercent ?? null
	const memBar =
		memPercent !== null ? createProgressBar(memPercent, 12, '█', '░') : null

	const cpuPercent = metrics?.cpu?.usage ?? null
	const cpuBar =
		cpuPercent !== null ? createProgressBar(cpuPercent, 12, '█', '░') : null

	const memValue = metrics?.memory
		? `${metrics.memory.usedPercent.toFixed(1)}%`
		: 'N/A'

	const ramValue = metrics?.memory
		? `${(metrics.memory.used / 1024 / 1024 / 1024).toFixed(1)}G / ${(metrics.memory.total / 1024 / 1024 / 1024).toFixed(1)}G`
		: 'N/A'

	const cpuValue = metrics?.cpu ? `${metrics.cpu.usage.toFixed(1)}%` : 'N/A'

	const timeValue = metrics?.timestamp ?? '--:--:--'

	return (
		<Box
			borderStyle="round"
			borderColor={
				theme.hudBorder as
					| 'gray'
					| 'white'
					| 'green'
					| 'magenta'
					| 'yellow'
					| 'cyan'
					| 'blue'
					| 'red'
					| 'black'
			}
			paddingX={1}
			paddingY={0}
			flexDirection="row"
			width="100%"
		>
			<MetricsSection
				label="MEM"
				value={memValue}
				bar={memBar}
				theme={theme}
			/>
			<MetricsSection
				label="RAM"
				value={ramValue}
				bar={null}
				theme={theme}
				showBar={false}
			/>
			<MetricsSection
				label="CPU"
				value={cpuValue}
				bar={cpuBar}
				theme={theme}
			/>
			<Box
				flexDirection="column"
				marginLeft={Infinity}
			>
				<Text
					color={theme.hudText}
					dimColor
				>
					TIME
				</Text>
				<Text
					color={theme.accent}
					bold
				>
					{timeValue}
				</Text>
			</Box>
		</Box>
	)
}

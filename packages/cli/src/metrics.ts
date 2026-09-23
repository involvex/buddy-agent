import {cpus, freemem, totalmem} from 'os'

export interface MemoryInfo {
	used: number
	usedPercent: number
	total: number
	free: number
}

export interface CpuInfoResult {
	usage: number
	cores: number
}

export interface SystemMetrics {
	memory: MemoryInfo | null
	cpu: CpuInfoResult | null
	timestamp: string
}

function formatBytes(bytes: number): string {
	const units = ['B', 'KB', 'MB', 'GB', 'TB']
	let unitIndex = 0
	let value = bytes

	while (value >= 1024 && unitIndex < units.length - 1) {
		value /= 1024
		unitIndex++
	}

	return `${value.toFixed(1)} ${units[unitIndex]}`
}

function getCpuUsage(): number | null {
	try {
		const cpusList = cpus()
		if (cpusList.length === 0) return null

		let totalIdle = 0
		let totalTick = 0

		for (const cpu of cpusList) {
			const times = cpu.times
			const idle = times.idle
			const total = times.user + times.nice + times.sys + times.irq + times.idle
			totalIdle += idle
			totalTick += total
		}

		if (totalTick === 0) return 0

		const idle = totalIdle / cpusList.length
		const total = totalTick / cpusList.length
		const usage = ((total - idle) / total) * 100

		return Math.round(usage * 10) / 10
	} catch {
		return null
	}
}

function getMemoryInfo(): MemoryInfo | null {
	try {
		const total = totalmem()
		const free = freemem()
		const used = total - free
		const usedPercent = (used / total) * 100

		return {
			used,
			usedPercent: Math.round(usedPercent * 10) / 10,
			total,
			free,
		}
	} catch {
		return null
	}
}

export function getSystemMetrics(): SystemMetrics {
	const now = new Date()
	const timestamp = now.toLocaleTimeString('en-US', {hour12: false})

	const cpuUsage = getCpuUsage()
	const cpusList = cpus()

	return {
		memory: getMemoryInfo(),
		cpu: cpuUsage !== null ? {usage: cpuUsage, cores: cpusList.length} : null,
		timestamp,
	}
}

export function formatMemoryInfo(info: MemoryInfo | null): string {
	if (!info) return 'N/A'
	const usedStr = formatBytes(info.used)
	const totalStr = formatBytes(info.total)
	const freeStr = formatBytes(info.free)
	return `${usedStr} / ${totalStr} (free: ${freeStr})`
}

export function formatCpuInfo(info: CpuInfoResult | null): string {
	if (!info) return 'N/A'
	return `${info.usage.toFixed(1)}% (${info.cores} cores)`
}

export function formatMemoryPercent(percent: number | null): string {
	if (percent === null) return 'N/A'
	return `${percent.toFixed(1)}%`
}

function createProgressBar(
	percent: number,
	width = 20,
	filledChar = '█',
	emptyChar = '░',
): string {
	const clamped = Math.min(100, Math.max(0, percent))
	const filledCount = Math.floor((clamped / 100) * width)
	const emptyCount = width - filledCount
	return filledChar.repeat(filledCount) + emptyChar.repeat(emptyCount)
}

export function getProgressBarColor(
	percent: number | null,
	_theme: 'good' | 'warning' | 'danger',
): 'green' | 'yellow' | 'red' {
	if (percent === null) return 'green'
	if (percent >= 85) return 'red'
	if (percent >= 60) return 'yellow'
	return 'green'
}

export {createProgressBar, formatBytes}

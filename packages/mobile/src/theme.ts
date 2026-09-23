import {Platform, type TextStyle, type ViewStyle} from 'react-native'

export const colors = {
	bg: '#000000',
	primary: '#00FF00',
	cyan: '#00FFFF',
	yellow: '#FFD700',
	red: '#FF4444',
	text: '#00FF00',
	textMuted: '#007A00',
	border: '#00AA22',
	borderBright: '#00FF33',
	surface: '#0A0A0A',
	/** Selected / focused control fill */
	activeFill: '#003B00',
	/** Pressed control fill */
	pressFill: '#005500',
	/** Inactive tab / muted chip fill */
	dimFill: '#0A120A',
	/** Soft yellow wash for active tab */
	activeYellowFill: '#2A2200',
} as const

export const radius = 0

export const fontMono = Platform.select({
	android: 'monospace',
	default: 'monospace',
})

export const spacing = {
	xs: 4,
	sm: 8,
	md: 12,
	lg: 16,
	xl: 24,
} as const

export const theme = {
	colors,
	radius,
	fontMono,
	spacing,
} as const

export const screenStyle: ViewStyle = {
	flex: 1,
	backgroundColor: colors.bg,
}

export const panelStyle: ViewStyle = {
	backgroundColor: colors.surface,
	borderWidth: 1,
	borderColor: colors.border,
	borderRadius: radius,
	padding: spacing.md,
}

export const panelActiveStyle: ViewStyle = {
	backgroundColor: colors.activeFill,
	borderWidth: 2,
	borderColor: colors.yellow,
	borderRadius: radius,
	padding: spacing.md,
}

export const labelStyle: TextStyle = {
	fontFamily: fontMono,
	fontSize: 12,
	color: colors.cyan,
	letterSpacing: 0.5,
}

export const bodyStyle: TextStyle = {
	fontFamily: fontMono,
	fontSize: 14,
	color: colors.text,
	lineHeight: 20,
}

export const titleStyle: TextStyle = {
	fontFamily: fontMono,
	fontSize: 16,
	color: colors.yellow,
	fontWeight: '700',
	letterSpacing: 1,
}

export const inputStyle: TextStyle = {
	fontFamily: fontMono,
	fontSize: 14,
	color: colors.primary,
	borderWidth: 1,
	borderColor: colors.border,
	borderRadius: radius,
	paddingHorizontal: spacing.sm,
	paddingVertical: spacing.sm,
	backgroundColor: colors.bg,
}

export const diamond = '◆'

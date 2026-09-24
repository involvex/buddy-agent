import {Platform, type TextStyle, type ViewStyle} from 'react-native'

/** Traditional Material-style dark palette (not terminal green). */
export const colors = {
	bg: '#0F1419',
	primary: '#4DA3FF',
	cyan: '#7EB8FF',
	yellow: '#E8B84A',
	red: '#F07178',
	text: '#E7ECF3',
	textMuted: '#8B9BB4',
	border: '#2C3A4F',
	borderBright: '#3D5270',
	surface: '#1A2332',
	activeFill: '#1E3A5F',
	pressFill: '#254A75',
	dimFill: '#151C27',
	activeYellowFill: '#3A3218',
	success: '#3DD68C',
} as const

export const radius = 10

export const fontSans = Platform.select({
	android: 'sans-serif',
	ios: 'System',
	default: 'System',
})

/** Kept for older imports; UI uses system sans. */
export const fontMono = fontSans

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
	fontSans,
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
	borderWidth: 1,
	borderColor: colors.primary,
	borderRadius: radius,
	padding: spacing.md,
}

export const labelStyle: TextStyle = {
	fontFamily: fontSans,
	fontSize: 13,
	color: colors.cyan,
	fontWeight: '600',
}

export const bodyStyle: TextStyle = {
	fontFamily: fontSans,
	fontSize: 15,
	color: colors.text,
	lineHeight: 22,
}

export const titleStyle: TextStyle = {
	fontFamily: fontSans,
	fontSize: 17,
	color: colors.text,
	fontWeight: '700',
}

export const inputStyle: TextStyle = {
	fontFamily: fontSans,
	fontSize: 15,
	color: colors.text,
	borderWidth: 1,
	borderColor: colors.border,
	borderRadius: radius,
	paddingHorizontal: spacing.md,
	paddingVertical: spacing.sm + 2,
	backgroundColor: colors.dimFill,
}

export const diamond = ''

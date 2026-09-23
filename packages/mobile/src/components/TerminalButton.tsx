import React from 'react'
import {
	Pressable,
	Text,
	type PressableProps,
	type StyleProp,
	type ViewStyle,
} from 'react-native'

import {bodyStyle, colors, radius, spacing} from '../theme'

interface TerminalButtonProps extends Omit<PressableProps, 'style'> {
	label: string
	variant?: 'primary' | 'danger' | 'muted' | 'active'
	style?: StyleProp<ViewStyle>
}

export function TerminalButton({
	label,
	variant = 'primary',
	disabled,
	style,
	...rest
}: TerminalButtonProps): React.JSX.Element {
	const palette =
		variant === 'danger'
			? {
					border: colors.red,
					text: colors.red,
					fill: '#2A0000',
					press: '#4A0000',
				}
			: variant === 'muted'
				? {
						border: colors.border,
						text: colors.textMuted,
						fill: colors.dimFill,
						press: colors.activeFill,
					}
				: variant === 'active'
					? {
							border: colors.yellow,
							text: colors.yellow,
							fill: colors.activeYellowFill,
							press: '#3D3200',
						}
					: {
							border: colors.borderBright,
							text: colors.primary,
							fill: colors.activeFill,
							press: colors.pressFill,
						}

	return (
		<Pressable
			disabled={disabled}
			accessibilityRole="button"
			style={({pressed}) => [
				{
					borderWidth: variant === 'active' ? 2 : 1,
					borderColor: palette.border,
					borderRadius: radius,
					paddingVertical: spacing.sm + 2,
					paddingHorizontal: spacing.md,
					opacity: disabled ? 0.35 : 1,
					backgroundColor: pressed ? palette.press : palette.fill,
				},
				style,
			]}
			{...rest}
		>
			<Text
				style={[
					bodyStyle,
					{
						color: palette.text,
						textAlign: 'center',
						fontWeight: variant === 'active' ? '700' : '500',
						letterSpacing: 0.6,
					},
				]}
			>
				{label}
			</Text>
		</Pressable>
	)
}

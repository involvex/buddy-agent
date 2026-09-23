import React from 'react'
import {
	Pressable,
	Text,
	type PressableProps,
	type StyleProp,
	type ViewStyle,
} from 'react-native'

import {bodyStyle, colors, radius} from '../theme'

interface TerminalButtonProps extends Omit<PressableProps, 'style'> {
	label: string
	variant?: 'primary' | 'danger' | 'muted'
	style?: StyleProp<ViewStyle>
}

export function TerminalButton({
	label,
	variant = 'primary',
	disabled,
	style,
	...rest
}: TerminalButtonProps): React.JSX.Element {
	const borderColor =
		variant === 'danger'
			? colors.red
			: variant === 'muted'
				? colors.textMuted
				: colors.primary
	const textColor =
		variant === 'danger'
			? colors.red
			: variant === 'muted'
				? colors.textMuted
				: colors.primary

	return (
		<Pressable
			disabled={disabled}
			style={({pressed}) => [
				{
					borderWidth: 1,
					borderColor,
					borderRadius: radius,
					paddingVertical: 10,
					paddingHorizontal: 14,
					opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
					backgroundColor: colors.bg,
				},
				style,
			]}
			{...rest}
		>
			<Text style={[bodyStyle, {color: textColor, textAlign: 'center'}]}>
				{label}
			</Text>
		</Pressable>
	)
}

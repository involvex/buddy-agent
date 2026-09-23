import React, {useState} from 'react'
import {
	TextInput,
	type StyleProp,
	type TextInputProps,
	type TextStyle,
} from 'react-native'

import {bodyStyle, colors, radius, spacing} from '../theme'

interface TerminalInputProps extends TextInputProps {
	style?: StyleProp<TextStyle>
}

export function TerminalInput({
	style,
	onFocus,
	onBlur,
	editable = true,
	...rest
}: TerminalInputProps): React.JSX.Element {
	const [focused, setFocused] = useState(false)

	return (
		<TextInput
			editable={editable}
			placeholderTextColor={colors.textMuted}
			selectionColor={colors.cyan}
			cursorColor={colors.primary}
			onFocus={e => {
				setFocused(true)
				onFocus?.(e)
			}}
			onBlur={e => {
				setFocused(false)
				onBlur?.(e)
			}}
			style={[
				bodyStyle,
				{
					borderWidth: focused ? 2 : 1,
					borderColor: focused ? colors.cyan : colors.border,
					borderRadius: radius,
					paddingHorizontal: spacing.sm,
					paddingVertical: spacing.sm,
					color: colors.primary,
					backgroundColor: focused ? colors.activeFill : colors.bg,
					opacity: editable ? 1 : 0.45,
				},
				style,
			]}
			{...rest}
		/>
	)
}

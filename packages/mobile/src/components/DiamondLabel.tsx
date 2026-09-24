import React, {type ReactNode} from 'react'
import {Text, type TextProps} from 'react-native'

import {colors, titleStyle} from '../theme'

type AccentColor = 'primary' | 'cyan' | 'yellow' | 'red' | 'textMuted' | 'text'

interface DiamondLabelProps extends TextProps {
	children: ReactNode
	accent?: AccentColor
}

/** Section heading (name kept for call-site compatibility). */
export function DiamondLabel({
	children,
	accent = 'text',
	style,
	...rest
}: DiamondLabelProps): React.JSX.Element {
	const color = colors[accent]

	return (
		<Text
			style={[titleStyle, {color, marginBottom: 4}, style]}
			{...rest}
		>
			{children}
		</Text>
	)
}

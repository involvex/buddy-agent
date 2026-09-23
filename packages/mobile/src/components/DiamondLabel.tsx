import React, {type ReactNode} from 'react'
import {Text, type TextProps} from 'react-native'

import {bodyStyle, colors, diamond} from '../theme'

type AccentColor = 'primary' | 'cyan' | 'yellow' | 'red' | 'textMuted'

interface DiamondLabelProps extends TextProps {
	children: ReactNode
	accent?: AccentColor
}

export function DiamondLabel({
	children,
	accent = 'cyan',
	style,
	...rest
}: DiamondLabelProps): React.JSX.Element {
	return (
		<Text
			style={[bodyStyle, {color: colors[accent]}, style]}
			{...rest}
		>
			{diamond} {children}
		</Text>
	)
}

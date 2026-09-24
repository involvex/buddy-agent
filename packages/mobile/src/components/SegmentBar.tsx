import React from 'react'
import {Pressable, ScrollView, Text, View} from 'react-native'

import {bodyStyle, colors, spacing} from '../theme'

export interface SegmentOption<T extends string> {
	id: T
	label: string
}

interface SegmentBarProps<T extends string> {
	options: readonly SegmentOption<T>[]
	value: T
	onChange: (id: T) => void
}

export function SegmentBar<T extends string>({
	options,
	value,
	onChange,
}: SegmentBarProps<T>): React.JSX.Element {
	return (
		<View
			style={{
				borderBottomWidth: 2,
				borderColor: colors.borderBright,
				backgroundColor: colors.dimFill,
			}}
		>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{
					paddingHorizontal: spacing.sm,
					paddingVertical: spacing.sm,
					gap: spacing.xs,
					flexDirection: 'row',
				}}
			>
				{options.map(opt => {
					const active = opt.id === value
					return (
						<Pressable
							key={opt.id}
							onPress={() => onChange(opt.id)}
							accessibilityRole="button"
							accessibilityState={{selected: active}}
							style={{
								borderWidth: active ? 2 : 1,
								borderColor: active ? colors.yellow : colors.border,
								backgroundColor: active ? colors.activeYellowFill : colors.bg,
								paddingVertical: spacing.xs + 2,
								paddingHorizontal: spacing.sm,
							}}
						>
							<Text
								style={[
									bodyStyle,
									{
										fontSize: 11,
										fontWeight: active ? '700' : '500',
										color: active ? colors.yellow : colors.textMuted,
										letterSpacing: 0.5,
									},
								]}
							>
								◆{opt.label}
							</Text>
						</Pressable>
					)
				})}
			</ScrollView>
		</View>
	)
}

import React from 'react'
import {Pressable, ScrollView, Text, View} from 'react-native'

import {bodyStyle, colors, radius, spacing} from '../theme'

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
				borderBottomWidth: 1,
				borderColor: colors.border,
				backgroundColor: colors.surface,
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
								borderWidth: 1,
								borderColor: active ? colors.primary : colors.border,
								backgroundColor: active ? colors.activeFill : colors.dimFill,
								borderRadius: radius,
								paddingVertical: spacing.xs + 2,
								paddingHorizontal: spacing.md,
							}}
						>
							<Text
								style={[
									bodyStyle,
									{
										fontSize: 13,
										fontWeight: active ? '700' : '500',
										color: active ? colors.primary : colors.textMuted,
									},
								]}
							>
								{opt.label}
							</Text>
						</Pressable>
					)
				})}
			</ScrollView>
		</View>
	)
}

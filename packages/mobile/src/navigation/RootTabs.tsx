import {createBottomTabNavigator} from '@react-navigation/bottom-tabs'
import React from 'react'
import {Pressable, Text, View} from 'react-native'

import {AgentsHubScreen} from '../screens/AgentsHubScreen'
import {ChatScreen} from '../screens/ChatScreen'
import {SettingsHubScreen} from '../screens/SettingsHubScreen'
import {colors, fontSans, radius, spacing} from '../theme'
import type {RootTabParamList} from './types'

const Tab = createBottomTabNavigator<RootTabParamList>()

function TabGlyph({
	label,
	focused,
}: {
	label: string
	focused: boolean
}): React.ReactElement {
	return (
		<View
			style={{
				minWidth: 72,
				alignItems: 'center',
				justifyContent: 'center',
				paddingVertical: spacing.xs + 2,
				paddingHorizontal: spacing.sm,
				borderRadius: radius,
				borderWidth: 1,
				borderColor: focused ? colors.primary : 'transparent',
				backgroundColor: focused ? colors.activeFill : 'transparent',
			}}
		>
			<Text
				style={{
					fontFamily: fontSans,
					fontSize: 12,
					fontWeight: focused ? '700' : '500',
					color: focused ? colors.primary : colors.textMuted,
				}}
				numberOfLines={1}
			>
				{label}
			</Text>
		</View>
	)
}

export function RootTabs(): React.ReactElement {
	return (
		<Tab.Navigator
			screenOptions={{
				headerStyle: {
					backgroundColor: colors.surface,
					borderBottomWidth: 1,
					borderBottomColor: colors.border,
					elevation: 0,
					shadowOpacity: 0,
				},
				headerTintColor: colors.text,
				headerTitleStyle: {
					fontFamily: fontSans,
					fontSize: 17,
					fontWeight: '700',
				},
				tabBarShowLabel: false,
				tabBarStyle: {
					backgroundColor: colors.surface,
					borderTopWidth: 1,
					borderTopColor: colors.border,
					height: 64,
					paddingTop: spacing.sm,
					paddingBottom: spacing.sm,
					paddingHorizontal: spacing.sm,
				},
				tabBarItemStyle: {padding: 0},
				tabBarButton: ({
					children,
					onPress,
					onLongPress,
					accessibilityRole,
					accessibilityState,
					accessibilityLabel,
					testID,
					style,
				}) => (
					<Pressable
						accessibilityRole={accessibilityRole}
						accessibilityState={accessibilityState}
						accessibilityLabel={accessibilityLabel}
						testID={testID}
						onPress={onPress}
						onLongPress={onLongPress}
						style={[
							style,
							{flex: 1, alignItems: 'center', justifyContent: 'center'},
						]}
					>
						{children}
					</Pressable>
				),
			}}
		>
			<Tab.Screen
				name="Chat"
				component={ChatScreen}
				options={{
					title: 'Chat',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="Chat"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Agents"
				component={AgentsHubScreen}
				options={{
					title: 'Agents',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="Agents"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Settings"
				component={SettingsHubScreen}
				options={{
					title: 'Settings',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="Settings"
							focused={focused}
						/>
					),
				}}
			/>
		</Tab.Navigator>
	)
}

import {createBottomTabNavigator} from '@react-navigation/bottom-tabs'
import React from 'react'
import {Pressable, Text, View} from 'react-native'

import {AgentsHubScreen} from '../screens/AgentsHubScreen'
import {ChatScreen} from '../screens/ChatScreen'
import {SettingsHubScreen} from '../screens/SettingsHubScreen'
import {colors, diamond, fontMono, spacing} from '../theme'

const Tab = createBottomTabNavigator()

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
				paddingVertical: spacing.xs,
				paddingHorizontal: spacing.sm,
				borderWidth: focused ? 2 : 1,
				borderColor: focused ? colors.yellow : colors.border,
				backgroundColor: focused ? colors.activeYellowFill : colors.dimFill,
			}}
		>
			<Text
				style={{
					fontFamily: fontMono,
					fontSize: 11,
					fontWeight: focused ? '700' : '500',
					letterSpacing: 0.6,
					color: focused ? colors.yellow : colors.textMuted,
				}}
				numberOfLines={1}
			>
				{diamond}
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
					backgroundColor: colors.bg,
					borderBottomWidth: 2,
					borderBottomColor: colors.borderBright,
					elevation: 0,
					shadowOpacity: 0,
				},
				headerTintColor: colors.yellow,
				headerTitleStyle: {
					fontFamily: fontMono,
					fontSize: 15,
					fontWeight: '700',
					letterSpacing: 1.2,
				},
				tabBarShowLabel: false,
				tabBarStyle: {
					backgroundColor: colors.bg,
					borderTopWidth: 2,
					borderTopColor: colors.borderBright,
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
					title: '◆ CHAT',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="CHAT"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Agents"
				component={AgentsHubScreen}
				options={{
					title: '◆ AGENTS',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="AGENTS"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Settings"
				component={SettingsHubScreen}
				options={{
					title: '◆ SETTINGS',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="SETTINGS"
							focused={focused}
						/>
					),
				}}
			/>
		</Tab.Navigator>
	)
}

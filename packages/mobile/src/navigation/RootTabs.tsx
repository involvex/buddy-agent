import {createBottomTabNavigator} from '@react-navigation/bottom-tabs'
import React from 'react'
import {Pressable, Text, View} from 'react-native'

import {AgentsScreen} from '../screens/AgentsScreen'
import {ChatScreen} from '../screens/ChatScreen'
import {MemoriesScreen} from '../screens/MemoriesScreen'
import {ModelsScreen} from '../screens/ModelsScreen'
import {SettingsScreen} from '../screens/SettingsScreen'
import {UsageScreen} from '../screens/UsageScreen'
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
				minWidth: 52,
				alignItems: 'center',
				justifyContent: 'center',
				paddingVertical: spacing.xs,
				paddingHorizontal: spacing.xs,
				borderWidth: focused ? 2 : 1,
				borderColor: focused ? colors.yellow : colors.border,
				backgroundColor: focused ? colors.activeYellowFill : colors.dimFill,
			}}
		>
			<Text
				style={{
					fontFamily: fontMono,
					fontSize: 9,
					fontWeight: focused ? '700' : '500',
					letterSpacing: 0.4,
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

const screenOptions = {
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
		fontWeight: '700' as const,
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
		paddingHorizontal: spacing.xs,
	},
	tabBarItemStyle: {
		padding: 0,
	},
}

export function RootTabs(): React.ReactElement {
	return (
		<Tab.Navigator
			screenOptions={{
				...screenOptions,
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
							{
								flex: 1,
								alignItems: 'center',
								justifyContent: 'center',
							},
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
				component={AgentsScreen}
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
				name="Memories"
				component={MemoriesScreen}
				options={{
					title: '◆ MEMORIES',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="MEM"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Models"
				component={ModelsScreen}
				options={{
					title: '◆ MODELS',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="MODELS"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Usage"
				component={UsageScreen}
				options={{
					title: '◆ USAGE',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="USAGE"
							focused={focused}
						/>
					),
				}}
			/>
			<Tab.Screen
				name="Settings"
				component={SettingsScreen}
				options={{
					title: '◆ SETTINGS',
					tabBarIcon: ({focused}) => (
						<TabGlyph
							label="SET"
							focused={focused}
						/>
					),
				}}
			/>
		</Tab.Navigator>
	)
}

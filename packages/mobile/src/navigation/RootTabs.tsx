// @ts-nocheck — Expo React 18 + monorepo React 19 @types conflict
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs'
import {Text} from 'react-native'

import {AgentsScreen} from '../screens/AgentsScreen'
import {ChatScreen} from '../screens/ChatScreen'
import {MemoriesScreen} from '../screens/MemoriesScreen'
import {ModelsScreen} from '../screens/ModelsScreen'
import {SettingsScreen} from '../screens/SettingsScreen'
import {UsageScreen} from '../screens/UsageScreen'
import {colors, fontMono} from '../theme'

const Tab = createBottomTabNavigator()

function TabIcon({label}: {label: string}) {
	return (
		<Text style={{fontFamily: fontMono, fontSize: 10, color: colors.cyan}}>
			◆{label}
		</Text>
	)
}

export function RootTabs() {
	return (
		<Tab.Navigator
			screenOptions={{
				headerStyle: {
					backgroundColor: colors.bg,
					borderBottomColor: colors.border,
				},
				headerTintColor: colors.yellow,
				headerTitleStyle: {fontFamily: fontMono, fontSize: 14},
				tabBarStyle: {
					backgroundColor: colors.bg,
					borderTopColor: colors.border,
					borderTopWidth: 1,
				},
				tabBarActiveTintColor: colors.primary,
				tabBarInactiveTintColor: colors.textMuted,
				tabBarLabelStyle: {fontFamily: fontMono, fontSize: 10},
			}}
		>
			<Tab.Screen
				name="Chat"
				component={ChatScreen}
				options={{
					tabBarIcon: () => <TabIcon label="CHT" />,
					title: '◆ CHAT',
				}}
			/>
			<Tab.Screen
				name="Agents"
				component={AgentsScreen}
				options={{
					tabBarIcon: () => <TabIcon label="AGT" />,
					title: '◆ AGENTS',
				}}
			/>
			<Tab.Screen
				name="Memories"
				component={MemoriesScreen}
				options={{
					tabBarIcon: () => <TabIcon label="MEM" />,
					title: '◆ MEMORIES',
				}}
			/>
			<Tab.Screen
				name="Models"
				component={ModelsScreen}
				options={{
					tabBarIcon: () => <TabIcon label="MDL" />,
					title: '◆ MODELS',
				}}
			/>
			<Tab.Screen
				name="Usage"
				component={UsageScreen}
				options={{
					tabBarIcon: () => <TabIcon label="USG" />,
					title: '◆ USAGE',
				}}
			/>
			<Tab.Screen
				name="Settings"
				component={SettingsScreen}
				options={{
					tabBarIcon: () => <TabIcon label="SET" />,
					title: '◆ SETTINGS',
				}}
			/>
		</Tab.Navigator>
	)
}

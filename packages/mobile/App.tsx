// @ts-nocheck — Expo React 18 + monorepo React 19 @types conflict
import {DarkTheme, NavigationContainer} from '@react-navigation/native'
import {StatusBar} from 'expo-status-bar'

import {AppProvider} from './src/context/AppContext'
import {RootTabs} from './src/navigation/RootTabs'
import {colors} from './src/theme'

const navTheme = {
	...DarkTheme,
	colors: {
		...DarkTheme.colors,
		background: colors.bg,
		card: colors.bg,
		text: colors.primary,
		border: colors.border,
		primary: colors.cyan,
	},
}

export default function App() {
	return (
		<AppProvider>
			<NavigationContainer theme={navTheme}>
				<StatusBar style="light" />
				<RootTabs />
			</NavigationContainer>
		</AppProvider>
	)
}

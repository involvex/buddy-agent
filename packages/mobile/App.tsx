import {DarkTheme, NavigationContainer} from '@react-navigation/native'
import {StatusBar} from 'expo-status-bar'
import React from 'react'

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

export default function App(): React.ReactElement {
	return (
		<AppProvider>
			<NavigationContainer theme={navTheme}>
				<StatusBar style="light" />
				<RootTabs />
			</NavigationContainer>
		</AppProvider>
	)
}

import {
	createNavigationContainerRef,
	DarkTheme,
	NavigationContainer,
} from '@react-navigation/native'
import {StatusBar} from 'expo-status-bar'
import React, {useEffect} from 'react'

import {AppProvider} from './src/context/AppContext'
import {RootTabs} from './src/navigation/RootTabs'
import type {RootTabParamList} from './src/navigation/types'
import {subscribeNotificationOpens} from './src/push'
import {colors} from './src/theme'

const navTheme = {
	...DarkTheme,
	colors: {
		...DarkTheme.colors,
		background: colors.bg,
		card: colors.surface,
		text: colors.text,
		border: colors.border,
		primary: colors.primary,
	},
}

const navigationRef = createNavigationContainerRef<RootTabParamList>()

function openChatTab(): void {
	if (navigationRef.isReady()) {
		navigationRef.navigate('Chat', undefined)
	}
}

export default function App(): React.ReactElement {
	useEffect(() => subscribeNotificationOpens(openChatTab), [])

	return (
		<AppProvider>
			<NavigationContainer
				ref={navigationRef}
				theme={navTheme}
			>
				<StatusBar style="light" />
				<RootTabs />
			</NavigationContainer>
		</AppProvider>
	)
}

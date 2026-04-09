#!/usr/bin/env bun
import {loadConfig} from './config.js'
import {App} from './tui.js'
import {render} from 'ink'
import React from 'react'

const config = loadConfig(process.argv.slice(2))

render(React.createElement(App, {config}))
